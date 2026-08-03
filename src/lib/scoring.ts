import type { Difficulty, Mode } from './types';
import type { Keystroke } from '../components/typing/TypingEngine';

// Per-mode / per-difficulty weights — the only "magic numbers" in the score.
// Kept in one place so they can be retuned without touching the formula.
const DIFFICULTY_MULT: Record<Difficulty, number> = { easy: 1.0, medium: 1.3, hard: 1.6 };
const MODE_MULT: Record<Mode, number> = { classic: 1.0, race: 1.1, disappear: 1.1, boss: 1.15, code: 1.25 };

/**
 * Consistency factor in [0.5, 1.0] — steady typing scores higher than bursty.
 * ponytail: proxied from inter-key interval variance (coefficient of variation),
 * not true per-word WPM stdev. It's the same signal, far less code, and the raw
 * timeline is stored so a server can recompute the stricter version later.
 */
export function consistencyFactor(timeline?: Keystroke[]): number {
  if (!timeline) return 1;
  const times = timeline.filter((k) => k.ok && k.ch !== '\b').map((k) => k.t);
  if (times.length < 4) return 1; // too short to judge — benefit of the doubt
  const gaps: number[] = [];
  for (let i = 1; i < times.length; i++) gaps.push(times[i] - times[i - 1]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  if (mean <= 0) return 1;
  const variance = gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length;
  const cv = Math.sqrt(variance) / mean;
  return 1 - Math.min(0.5, Math.max(0, cv));
}

/**
 * Canonical, cross-mode-comparable score. Unlike each mode's own `score` (meters,
 * damage, …), this puts every run on one scale so XP and leaderboards mean
 * something. Cubic accuracy punishes sloppy speed hard. This is the shape a future
 * leaderboard stores; the server recomputes it and never trusts the client's number.
 */
export function canonicalScore(
  mode: Mode,
  difficulty: Difficulty,
  wpm: number,
  accuracy: number,
  cf: number,
): number {
  const acc = accuracy / 100;
  return Math.round(wpm * acc ** 3 * (0.7 + 0.6 * cf) * DIFFICULTY_MULT[difficulty] * MODE_MULT[mode]);
}

/** Net WPM from correctly typed characters (standard 5 chars = 1 word). */
export function calcWpm(correctChars: number, elapsedMs: number): number {
  if (elapsedMs < 1000) return 0;
  return Math.round(correctChars / 5 / (elapsedMs / 60000));
}

export function calcAccuracy(correctKeystrokes: number, totalKeystrokes: number): number {
  if (totalKeystrokes === 0) return 100;
  return Math.round((correctKeystrokes / totalKeystrokes) * 100);
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return m > 0 ? `${m}:${s.toString().padStart(2, '0')}` : `${s}s`;
}
