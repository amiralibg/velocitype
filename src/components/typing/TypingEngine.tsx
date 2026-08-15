import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CompositionEvent as ReactCompositionEvent,
  FormEvent as ReactFormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  RefObject,
} from 'react';
import { calcAccuracy, calcWpm } from '../../lib/scoring';

/** The hidden capture field is an <input> on touch (raw keys) or <textarea> for code mode. */
type FieldElement = HTMLInputElement | HTMLTextAreaElement;

export interface TypingStats {
  wpm: number;
  accuracy: number;
  errors: number;
  elapsedMs: number;
  correctChars: number;
  totalKeystrokes: number;
}

/**
 * One recorded keystroke. Captured from the very first run — the server
 * recomputes WPM/accuracy/consistency from this and ignores mismatched
 * client-claimed stats (anti-cheat). `t` is ms since the run's first keystroke;
 * `ch` is the character ('\n' for Enter, '\b' for a delete); `ok` is whether it
 * matched the expected character (always true for deletes).
 *
 * `exp` is the character that *should* have been typed. Per-key weakness analysis
 * needs it: hitting 'n' when 'b' was wanted is a miss on 'b', not on 'n', and `ch`
 * alone can't tell those apart. Absent on deletes.
 */
export interface Keystroke {
  t: number;
  ch: string;
  ok: boolean;
  exp?: string;
}

const ZERO_STATS: TypingStats = {
  wpm: 0,
  accuracy: 100,
  errors: 0,
  elapsedMs: 0,
  correctChars: 0,
  totalKeystrokes: 0,
};

export interface TypingEngineOptions {
  /** Default true. Boss mode sets this to false. */
  allowBackspace?: boolean;
  /** Default true. When false, wrong keys are rejected instead of written (boss mode). */
  appendIncorrect?: boolean;
  /** Code mode: after a correct newline, leading indentation is typed for you. */
  autoIndent?: boolean;
  /** Fired when the typed text reaches the full length of the target text. */
  onComplete?: () => void;
  /** Fired on every incorrect keystroke. */
  onError?: (key: string, index: number) => void;
  /** Fired on every correct keystroke. */
  onCorrectChar?: (index: number) => void;
  /** Fired when a full word has been typed with every character correct. */
  onWordComplete?: (word: string) => void;
}

export interface TypingEngine {
  text: string;
  typed: string;
  stats: TypingStats;
  isStarted: boolean;
  isComplete: boolean;
  handleKeyDown: (e: ReactKeyboardEvent<FieldElement>) => void;
  /**
   * Touch path: commit one typed character ('\n' for Enter). Driven directly by
   * `InputEvent.data`, because some mobile browsers report a corrupted field
   * value (the caret pins to index 0 and characters get prepended, so the value
   * comes out reversed) — but `data`/`inputType` are always reliable.
   */
  commitChar: (key: string) => void;
  /** Touch path: delete the last typed character (respects allowBackspace). */
  commitBackspace: () => void;
  /**
   * The canonical typed string, read synchronously from the engine's ref. Unlike
   * `typed` (React state, a render behind), this is always current — so the field
   * can be re-anchored without truncating keystrokes the state hasn't caught up to.
   */
  getTyped: () => string;
  /**
   * Soft-keyboard path: reconcile the engine against the raw value of a text
   * field after an `input` event. Returns the canonical typed string so the
   * field can be mirrored back (rejected keys / disallowed deletes are undone).
   */
  syncFromValue: (value: string) => string;
  /**
   * Mobile IME path: reflect the field's in-progress composing value in the
   * display *without* counting keystrokes/errors. A predictive keyboard
   * rewrites its composing buffer on every keypress; counting those churning
   * intermediate values double-counts errors and misaligns the buffer. Stats
   * are committed once, when the word lands (`syncFromValue` on compositionend).
   */
  previewValue: (value: string) => void;
  /** Full reset with a new target text. The clock starts on the first keystroke. */
  start: (text: string) => void;
  /** Swap in the next text chunk while keeping cumulative WPM/accuracy stats. */
  loadText: (text: string) => void;
  /** The run's keystroke timeline, for a future server-side recompute. */
  getTimeline: () => Keystroke[];
}

function countCorrect(typed: string, text: string): number {
  let n = 0;
  for (let i = 0; i < typed.length; i++) if (typed[i] === text[i]) n++;
  return n;
}

export function useTypingEngine(options: TypingEngineOptions = {}): TypingEngine {
  const [text, setText] = useState('');
  const [typed, setTyped] = useState('');
  const [stats, setStats] = useState<TypingStats>(ZERO_STATS);
  const [isStarted, setIsStarted] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const textRef = useRef('');
  const typedRef = useRef('');
  const startTimeRef = useRef<number | null>(null);
  const committedCorrectRef = useRef(0); // correct chars from previously completed chunks
  const errorsRef = useRef(0);
  const correctKeysRef = useRef(0);
  const keystrokesRef = useRef(0);
  const completeRef = useRef(false);
  const timelineRef = useRef<Keystroke[]>([]);

  const refreshStats = useCallback(() => {
    const elapsedMs = startTimeRef.current === null ? 0 : performance.now() - startTimeRef.current;
    const correctChars = committedCorrectRef.current + countCorrect(typedRef.current, textRef.current);
    setStats({
      wpm: calcWpm(correctChars, elapsedMs),
      accuracy: calcAccuracy(correctKeysRef.current, keystrokesRef.current),
      errors: errorsRef.current,
      elapsedMs,
      correctChars,
      totalKeystrokes: keystrokesRef.current,
    });
  }, []);

  // Recompute WPM every second while the clock is running.
  useEffect(() => {
    if (!isStarted || isComplete) return;
    const id = setInterval(refreshStats, 1000);
    return () => clearInterval(id);
  }, [isStarted, isComplete, refreshStats]);

  const start = useCallback((newText: string) => {
    textRef.current = newText;
    typedRef.current = '';
    startTimeRef.current = null;
    committedCorrectRef.current = 0;
    errorsRef.current = 0;
    correctKeysRef.current = 0;
    keystrokesRef.current = 0;
    completeRef.current = false;
    timelineRef.current = [];
    setText(newText);
    setTyped('');
    setStats(ZERO_STATS);
    setIsStarted(false);
    setIsComplete(false);
  }, []);

  const loadText = useCallback((newText: string) => {
    committedCorrectRef.current += countCorrect(typedRef.current, textRef.current);
    textRef.current = newText;
    typedRef.current = '';
    completeRef.current = false;
    setText(newText);
    setTyped('');
    setIsComplete(false);
  }, []);

  /** Apply one character ('\n' for Enter). Shared by the keyboard and touch paths. */
  const commitChar = useCallback(
    (key: string) => {
      const opts = optionsRef.current;
      if (key.length !== 1) return;
      if (completeRef.current) return;

      const index = typedRef.current.length;
      if (index >= textRef.current.length) return;

      if (startTimeRef.current === null) {
        startTimeRef.current = performance.now();
        setIsStarted(true);
      }

      const expected = textRef.current[index];
      const correct = key === expected;
      keystrokesRef.current++;
      timelineRef.current.push({
        t: performance.now() - startTimeRef.current,
        ch: key,
        ok: correct,
        exp: expected,
      });

      if (correct) {
        correctKeysRef.current++;
        typedRef.current += key;
        opts.onCorrectChar?.(index);

        // Code mode: indentation after a newline is typed for you.
        if (opts.autoIndent && expected === '\n') {
          while (textRef.current[typedRef.current.length] === ' ') {
            typedRef.current += ' ';
          }
        }

        // Word boundary: the char just typed is a space, or we hit the end of text.
        const atEnd = typedRef.current.length === textRef.current.length;
        if (expected === ' ' || atEnd) {
          const upto = typedRef.current;
          const wordStart = upto.lastIndexOf(' ', upto.length - 2) + 1;
          const wordEnd = expected === ' ' ? upto.length - 1 : upto.length;
          const word = textRef.current.slice(wordStart, wordEnd);
          let wordCorrect = true;
          for (let i = wordStart; i < wordEnd; i++) {
            if (typedRef.current[i] !== textRef.current[i]) wordCorrect = false;
          }
          if (wordCorrect && word.length > 0) opts.onWordComplete?.(word);
        }
      } else {
        errorsRef.current++;
        opts.onError?.(key, index);
        // A stray Enter is never written — it would wreck the line layout.
        if (opts.appendIncorrect !== false && key !== '\n') typedRef.current += key;
      }

      setTyped(typedRef.current);
      refreshStats();

      if (typedRef.current.length === textRef.current.length && textRef.current.length > 0) {
        completeRef.current = true;
        setIsComplete(true);
        opts.onComplete?.();
      }
    },
    [refreshStats],
  );

  const commitBackspace = useCallback(() => {
    const opts = optionsRef.current;
    if (opts.allowBackspace === false || completeRef.current) return;
    if (typedRef.current.length > 0) {
      if (startTimeRef.current !== null) {
        timelineRef.current.push({ t: performance.now() - startTimeRef.current, ch: '\b', ok: true });
      }
      typedRef.current = typedRef.current.slice(0, -1);
      setTyped(typedRef.current);
      refreshStats();
    }
  }, [refreshStats]);

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<FieldElement>) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        commitBackspace();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        return;
      }
      const key = e.key === 'Enter' ? '\n' : e.key;
      // Non-character keys (Shift, Arrow…) and unidentified soft-keyboard keys
      // fall through to the touch `syncFromValue` path.
      if (key.length !== 1) return;
      e.preventDefault();
      commitChar(key);
    },
    [commitChar, commitBackspace],
  );

  const syncFromValue = useCallback(
    (value: string): string => {
      const prev = typedRef.current;
      // Longest common prefix — everything past it is an edit (delete + insert).
      let p = 0;
      const min = Math.min(prev.length, value.length);
      while (p < min && prev[p] === value[p]) p++;
      for (let i = prev.length; i > p; i--) commitBackspace();
      for (let i = p; i < value.length; i++) commitChar(value[i]);
      return typedRef.current;
    },
    [commitChar, commitBackspace],
  );

  const getTyped = useCallback(() => typedRef.current, []);
  const getTimeline = useCallback(() => timelineRef.current, []);

  const previewValue = useCallback((value: string) => {
    // Display-only: mirror the IME's composing buffer so the user sees live
    // colouring, but leave typedRef/stats untouched until the word commits.
    if (completeRef.current) return;
    // Still start the clock on the first keypress, even though this word's
    // keystrokes aren't counted until it commits — otherwise timing/WPM would
    // skip the first word and the "tap to type" hint would linger.
    if (value.length > 0 && startTimeRef.current === null) {
      startTimeRef.current = performance.now();
      setIsStarted(true);
    }
    setTyped(value);
  }, []);

  return {
    text,
    typed,
    stats,
    isStarted,
    isComplete,
    handleKeyDown,
    commitChar,
    commitBackspace,
    getTyped,
    syncFromValue,
    previewValue,
    start,
    loadText,
    getTimeline,
  };
}

/**
 * Off-screen field that captures all typing. On desktop it reads physical
 * `keydown`; on touch devices it reads `input` events and drives the engine
 * from each event's `inputType` + `data` — never from the field's value.
 *
 * Reading the value is a trap on mobile: some browsers pin the hidden field's
 * caret at index 0, so every keystroke is *prepended* and the value comes out
 * reversed ("The" → "ehT"). Any value-diff then misreads that as all-wrong and
 * the error count explodes. `InputEvent.data` is always the correct character(s)
 * for the keystroke regardless, so the touch path commits straight from it.
 *
 * The capture field is an `<input type="password">`: that suppresses the
 * suggestion strip, autocorrect, glide typing, and IME composition, so `data`
 * stays one literal character per keystroke. The field is invisible, so the
 * masking is never seen. Code mode needs real newlines, so it opts into a plain
 * `<textarea>` via `multiline`; that path can still compose (predictive text),
 * which is handled display-only via a preview until compositionend.
 *
 * Stays focused for the whole game. A tap anywhere re-focuses it — and because
 * that runs inside a user gesture, it also opens the mobile keyboard.
 */
export function HiddenTypingInput({
  engine,
  disabled = false,
  multiline = false,
}: {
  engine: TypingEngine;
  disabled?: boolean;
  /** Code mode: use a <textarea> so the soft keyboard's Enter inserts a newline. */
  multiline?: boolean;
}) {
  const ref = useRef<FieldElement>(null);
  const engineRef = useRef(engine);
  engineRef.current = engine;

  // True while a mobile IME is composing a word (predictive text). Only the
  // <textarea> path (code mode) can hit this — password inputs never compose.
  // The composing segment is shown as a display-only preview and isn't committed
  // until the word lands. We track the segment from the event *data* (compStrRef)
  // rather than the field value, because the value is corrupted on the affected
  // browser (caret pinned at 0 → reversed) just like the non-composing path.
  const composingRef = useRef(false);
  const compStrRef = useRef('');

  // Diagnostic overlay (only when the URL has ?debug): logs the raw keyboard
  // events as the device fires them, so we can see exactly how a given mobile
  // keyboard delivers keystrokes. Passive — it never changes typing behaviour.
  const DEBUG = typeof window !== 'undefined' && /[?&]debug\b/.test(window.location.search);
  const logRef = useRef<string[]>([]);
  const [, forceLog] = useState(0);
  const dbg = (tag: string, e: { nativeEvent?: Event } | Event) => {
    if (!DEBUG) return;
    const ne = ('nativeEvent' in e ? e.nativeEvent : e) as InputEvent & KeyboardEvent;
    const parts = [tag];
    if (ne.inputType) parts.push(ne.inputType);
    if (ne.key) parts.push(`k=${ne.key}`);
    if (ne.data != null) parts.push(`d=${JSON.stringify(ne.data)}`);
    parts.push(ne.isComposing ? 'comp' : '·');
    parts.push(`v=${JSON.stringify((ref.current?.value ?? '').slice(-28))}`);
    logRef.current = [...logRef.current.slice(-18), parts.join(' ')];
    forceLog((n) => n + 1);
  };

  // Keep focus, and refocus on any pointer-down so the soft keyboard reopens.
  useEffect(() => {
    const focus = () => ref.current?.focus();
    focus();
    const id = setInterval(() => {
      if (document.activeElement !== ref.current) focus();
    }, 250);
    window.addEventListener('pointerdown', focus);
    return () => {
      clearInterval(id);
      window.removeEventListener('pointerdown', focus);
    };
  }, []);

  // Clear the field whenever the engine resets (new run or next text chunk:
  // canonical typed goes empty). We deliberately do NOT mirror typed back into
  // the field mid-typing: the touch path is driven by InputEvent.data, not the
  // field value, so writing to .value would only fight the keyboard's caret.
  // Letting the field accumulate raw (even reversed) keystrokes is harmless
  // since nothing reads it; clearing on reset just stops unbounded growth.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (engineRef.current.getTyped() === '' && el.value !== '') el.value = '';
  }, [engine.typed]);

  const onKeyDown = (e: ReactKeyboardEvent<FieldElement>) => {
    dbg('keydn', e);
    if (disabled) {
      e.preventDefault();
      return;
    }
    // Mid-composition keydowns (keyCode 229) belong to the IME — let the
    // input/compositionend path handle them.
    if (e.nativeEvent.isComposing) return;
    engineRef.current.handleKeyDown(e);
  };

  // Show the composing segment as a display-only preview: committed text (from
  // the engine) plus the in-flight composition string, which comes from event
  // data — never the (reversed) field value.
  const previewComposition = () => {
    engineRef.current.previewValue(engineRef.current.getTyped() + compStrRef.current);
  };

  const onCompositionStart = (e: ReactCompositionEvent<FieldElement>) => {
    dbg('comp↓', e);
    composingRef.current = true;
    compStrRef.current = '';
  };

  const onCompositionUpdate = (e: ReactCompositionEvent<FieldElement>) => {
    dbg('comp~', e);
    if (disabled) return;
    compStrRef.current = e.data ?? '';
    previewComposition();
  };

  const onBeforeInput = (e: ReactFormEvent<FieldElement>) => {
    dbg('before', e);
  };

  const onCompositionEnd = (e: ReactCompositionEvent<FieldElement>) => {
    dbg('comp↑', e);
    composingRef.current = false;
    if (disabled) {
      compStrRef.current = '';
      return;
    }
    // The IME finalized the word: commit the composed segment one char at a time.
    // We use the tracked data (compStrRef), not compositionend's own data — this
    // keyboard reports an empty string there — and not el.value, which is reversed.
    const composed = compStrRef.current;
    compStrRef.current = '';
    for (const ch of composed) engineRef.current.commitChar(ch);
  };

  const onInput = (e: ReactFormEvent<FieldElement>) => {
    dbg('input', e);
    const el = e.currentTarget;
    const ie = e.nativeEvent as InputEvent;
    if (disabled) {
      el.value = '';
      return;
    }
    if (composingRef.current || ie.isComposing || ie.inputType === 'insertCompositionText') {
      // Mid-composition: the IME rewrites its buffer on every keypress. Don't
      // commit yet — just mirror the composing segment (from data) into the
      // preview. compositionend commits it. (compositionupdate usually fires
      // first, but track here too in case a keyboard skips it.)
      if (ie.data != null) compStrRef.current = ie.data;
      previewComposition();
      return;
    }
    // Data-driven touch path. We do NOT read el.value: some mobile browsers pin
    // the hidden field's caret at index 0, so characters get prepended and the
    // value comes out reversed ("The" → "ehT"), which any value-diff misreads as
    // all-wrong. InputEvent.data + inputType are reliable, so drive the engine
    // straight from them — one char (or several, for paste/replace) per event.
    const type = ie.inputType ?? '';
    if (type.startsWith('delete')) {
      engineRef.current.commitBackspace();
    } else if (type === 'insertLineBreak' || type === 'insertParagraph') {
      engineRef.current.commitChar('\n');
    } else if (type.startsWith('insert')) {
      for (const ch of ie.data ?? '') engineRef.current.commitChar(ch);
    }
  };

  const onBlur = () => setTimeout(() => ref.current?.focus(), 10);

  // text-base (16px) keeps iOS from zooming the page on focus.
  const className = 'absolute -z-10 h-0 w-0 resize-none border-0 bg-transparent p-0 text-base opacity-0';

  const handlers = {
    autoFocus: true,
    autoCapitalize: 'none' as const,
    autoCorrect: 'off',
    autoComplete: 'off',
    spellCheck: false,
    inputMode: (disabled ? 'none' : 'text') as 'none' | 'text',
    'aria-label': 'Typing input',
    onKeyDown,
    onCompositionStart,
    onCompositionUpdate,
    onCompositionEnd,
    onBeforeInput,
    onInput,
    onBlur,
  };

  const overlay = DEBUG ? (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        maxHeight: '38vh',
        overflow: 'auto',
        background: 'rgba(0,0,0,0.9)',
        color: '#9ae600',
        font: '10px/1.4 monospace',
        padding: '4px 6px',
        whiteSpace: 'pre-wrap',
        pointerEvents: 'none',
      }}
    >
      <div style={{ color: '#888' }}>
        text.len={engine.text.length} typed.len={engine.getTyped().length} composing={String(composingRef.current)}
      </div>
      {logRef.current.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  ) : null;

  const field = multiline ? (
    <textarea ref={ref as RefObject<HTMLTextAreaElement>} className={className} {...handlers} />
  ) : (
    <input ref={ref as RefObject<HTMLInputElement>} type="password" className={className} {...handlers} />
  );

  return (
    <>
      {overlay}
      {field}
    </>
  );
}
