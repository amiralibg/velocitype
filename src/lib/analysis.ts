import type { Keystroke } from '../components/typing/TypingEngine';
import { calcWpm } from './scoring';

/**
 * Derived views over a run's keystroke timeline.
 *
 * The timeline was already being captured for the server's anti-cheat recompute
 * and then thrown away. Everything here reads it a second time on the client to
 * answer the two questions a typing test should answer but never did: how did
 * my speed move during the run, and which keys am I actually bad at?
 */

export interface WpmPoint {
  /** Whole seconds since the first keystroke. */
  t: number;
  /** Running WPM at this second — cumulative, so the last point is the headline WPM. */
  wpm: number;
  /** Incorrect keystrokes made during this second. */
  errors: number;
}

/**
 * Per-second running WPM plus an error count per second.
 *
 * `windowMs` (timed runs) extends the series to the full duration even if the
 * player stopped early, matching how the run is scored.
 */
export function wpmSeries(timeline: Keystroke[] | undefined, windowMs?: number): WpmPoint[] {
  if (!timeline || timeline.length === 0) return [];
  const endMs = Math.max(windowMs ?? 0, timeline[timeline.length - 1].t);
  const seconds = Math.max(1, Math.min(600, Math.ceil(endMs / 1000)));

  const out: WpmPoint[] = [];
  let correct = 0;
  let i = 0;
  for (let s = 1; s <= seconds; s++) {
    let errors = 0;
    while (i < timeline.length && timeline[i].t < s * 1000) {
      const k = timeline[i];
      if (k.ch !== '\b') {
        if (k.ok) correct++;
        else errors++;
      }
      i++;
    }
    out.push({ t: s, wpm: calcWpm(correct, s * 1000), errors });
  }
  return out;
}

export interface KeyStat {
  ok: number;
  miss: number;
}

/**
 * Tally hits and misses per *expected* character. Keyed on `exp`, not `ch`:
 * hitting 'n' when 'b' was wanted is a miss on 'b'. Deletes are skipped, as are
 * keystrokes from before `exp` was recorded (older stored runs).
 */
export function keyStats(timeline: Keystroke[] | undefined): Record<string, KeyStat> {
  const out: Record<string, KeyStat> = {};
  if (!timeline) return out;
  for (const k of timeline) {
    if (k.ch === '\b' || !k.exp) continue;
    const entry = (out[k.exp] ??= { ok: 0, miss: 0 });
    if (k.ok) entry.ok++;
    else entry.miss++;
  }
  return out;
}

export function mergeKeyStats(
  base: Record<string, KeyStat>,
  delta: Record<string, KeyStat>,
): Record<string, KeyStat> {
  const out: Record<string, KeyStat> = { ...base };
  for (const [key, d] of Object.entries(delta)) {
    const b = out[key];
    out[key] = { ok: (b?.ok ?? 0) + d.ok, miss: (b?.miss ?? 0) + d.miss };
  }
  return out;
}

export interface WeakKey {
  key: string;
  miss: number;
  total: number;
  /** Miss rate as a percentage. */
  rate: number;
}

/**
 * The keys most worth practising. `minSamples` keeps a single unlucky typo on a
 * rare character from outranking a key you genuinely fumble.
 */
export function weakestKeys(
  stats: Record<string, KeyStat>,
  limit = 5,
  minSamples = 5,
): WeakKey[] {
  return Object.entries(stats)
    .map(([key, s]) => ({ key, miss: s.miss, total: s.ok + s.miss }))
    .filter((k) => k.total >= minSamples && k.miss > 0)
    .map((k) => ({ ...k, rate: (k.miss / k.total) * 100 }))
    .sort((a, b) => b.rate - a.rate || b.miss - a.miss)
    .slice(0, limit);
}

/** Printable form of a character key — space and newline need to be visible. */
export function keyLabel(key: string): string {
  if (key === ' ') return '␣';
  if (key === '\n') return '⏎';
  return key;
}
