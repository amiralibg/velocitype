import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModeProps } from '../../lib/types';
import { boardKey } from '../../lib/types';
import { classicParagraph, timedParagraph } from '../../lib/words';
import { calcWpm, formatTime } from '../../lib/scoring';
import { sfx } from '../../lib/sfx';
import { HiddenTypingInput, useTypingEngine } from '../typing/TypingEngine';
import TextDisplay from '../typing/TextDisplay';
import BackButton from '../BackButton';

/**
 * Characters kept on screen at once, timed runs only. TextDisplay renders one
 * <span> per character and re-renders on every keystroke, so handing it a whole
 * 60s paragraph (~320 words, ~1900 spans) stutters badly at speed — we show a
 * window around the cursor and scroll it forward instead.
 *
 * Word-count runs keep showing their whole paragraph, as they always have: they
 * top out around 45 words, and seeing the end of the test is the point.
 */
const WINDOW_CHARS = 150;

export default function ClassicMode({ difficulty, format = 30, onFinish, onQuit, seed }: ModeProps) {
  const isDaily = !!seed;
  // The daily is always the word-count paragraph: one shared seed, one text.
  const timed = !isDaily && format !== 'words' ? format : null;

  const [paragraph] = useState(() => (timed ? timedParagraph(timed) : classicParagraph(difficulty, seed)));
  const [remaining, setRemaining] = useState(timed ?? 0);
  const [over, setOver] = useState(false);
  const [winStart, setWinStart] = useState(0);
  const finishedRef = useRef(false);

  const engine = useTypingEngine({
    onError: () => sfx.error(),
    onComplete: () => finish(),
  });

  const engineRef = useRef(engine);
  engineRef.current = engine;

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setOver(true); // stops the capture field so nothing lands after the bell
    sfx.win();
    // Read final stats on the next tick so the last keystroke is included.
    setTimeout(() => {
      const { accuracy, errors, elapsedMs, correctChars } = engineRef.current.stats;
      // A timed run is always scored over its full window, even if the player
      // stopped early — otherwise typing eight fast words and quitting would
      // post a huge WPM. The server applies the same rule (server/scoring.js).
      const seconds = timed ?? elapsedMs / 1000;
      const wpm = timed ? calcWpm(correctChars, timed * 1000) : engineRef.current.stats.wpm;
      onFinish({
        mode: 'classic',
        won: true,
        wpm,
        accuracy,
        errors,
        timeSeconds: seconds,
        statLabel: isDaily ? 'Challenge' : timed ? 'Duration' : 'Characters',
        statValue: isDaily ? 'Today' : timed ? `${timed}s` : `${paragraph.length}`,
        score: Math.round(wpm * (accuracy / 100)),
        boardDifficulty: boardKey(difficulty, isDaily ? 'words' : format),
        timeline: engineRef.current.getTimeline(),
        daily: isDaily,
        seed,
      });
    }, 450);
  }, [difficulty, format, isDaily, onFinish, paragraph.length, seed, timed]);

  useEffect(() => {
    engineRef.current.start(paragraph);
  }, [paragraph]);

  // Countdown — starts on the first keystroke, like the WPM clock.
  useEffect(() => {
    if (!timed || !engine.isStarted) return;
    const endAt = performance.now() + timed * 1000;
    const id = setInterval(() => {
      const left = endAt - performance.now();
      setRemaining(Math.max(0, Math.ceil(left / 1000)));
      if (left <= 0) {
        clearInterval(id);
        finish();
      }
    }, 100);
    return () => clearInterval(id);
  }, [timed, engine.isStarted, finish]);

  // Scroll the visible window forward a chunk at a time once the cursor nears
  // its end, so the text moves in steps rather than sliding under the caret.
  const cursor = engine.typed.length;
  useEffect(() => {
    if (!timed) return;
    if (cursor - winStart < WINDOW_CHARS * 0.6) return;
    const next = paragraph.indexOf(' ', winStart + WINDOW_CHARS * 0.35);
    if (next > 0) setWinStart(next + 1);
  }, [timed, cursor, winStart, paragraph]);

  const { stats } = engine;
  const progress = timed
    ? ((timed - remaining) / timed) * 100
    : paragraph.length
      ? (cursor / paragraph.length) * 100
      : 0;

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col justify-center px-5 md:px-10">
      <HiddenTypingInput engine={engine} disabled={over} />

      {/* ── Header strip ────────────────────────────────────── */}
      <div className="flex items-center justify-between border-b hairline pb-4 font-mono text-[11px] uppercase tracking-[0.25em] text-mute">
        <BackButton onClick={onQuit} />
        <div className="flex items-center gap-5">
          <span className="hidden text-zinc-700 md:inline">tab · restart</span>
          <span>{isDaily ? `Daily · ${difficulty}` : `01 — classic · ${timed ? `${timed}s` : difficulty}`}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-3 py-6 font-mono md:gap-12 md:py-8">
        <Stat label="wpm" value={`${stats.wpm}`} big accent />
        <Stat label="accuracy" value={`${stats.accuracy}%`} />
        <Stat label="errors" value={`${stats.errors}`} />
        {timed ? (
          <Stat label="left" value={`${remaining}s`} accent={remaining <= 5} />
        ) : (
          <Stat label="time" value={formatTime(stats.elapsedMs / 1000)} />
        )}
        <div className="flex h-10 w-full items-center md:ml-auto md:w-auto">
          <div className="h-px w-full bg-zinc-800 md:w-40">
            <div className="h-full bg-volt transition-all duration-200" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </div>

      {/* ── Text ────────────────────────────────────────────── */}
      <div className="flex min-h-[9.5rem] items-center border-y hairline py-6 md:min-h-[13rem] md:py-12">
        <TextDisplay
          text={timed ? engine.text.slice(winStart, winStart + WINDOW_CHARS) : engine.text}
          typed={timed ? engine.typed.slice(winStart) : engine.typed}
          className="text-xl leading-[1.9] md:text-3xl"
        />
      </div>

      <p
        className={`pt-6 font-mono text-[11px] uppercase tracking-[0.3em] text-zinc-700 transition-opacity duration-500 ${
          engine.isStarted ? 'opacity-0' : 'opacity-100'
        }`}
      >
        Tap to focus, then type — the clock starts on your first key
      </p>
    </div>
  );
}

function Stat({
  label,
  value,
  big = false,
  accent = false,
}: {
  label: string;
  value: string;
  big?: boolean;
  accent?: boolean;
}) {
  return (
    <div>
      <span
        className={`tabular font-bold ${big ? 'text-4xl md:text-5xl' : 'text-xl md:text-2xl'} ${
          accent ? 'text-volt' : 'text-ink'
        }`}
      >
        {value}
      </span>
      <span className="ml-2 text-[10px] uppercase tracking-[0.25em] text-mute">{label}</span>
    </div>
  );
}
