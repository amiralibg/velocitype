import type { BoardDifficulty, Mode } from './types';
import type { KeyStat } from './analysis';
import { mergeKeyStats } from './analysis';

const KEY = 'velocitype-best-scores-v1';

export interface BestScore {
  score: number;
  wpm: number;
  date: string;
}

type Store = Record<string, BestScore>;

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    return {};
  }
}

function slot(mode: Mode, difficulty: BoardDifficulty): string {
  return `${mode}:${difficulty}`;
}

export function getBest(mode: Mode, difficulty: BoardDifficulty): BestScore | null {
  return load()[slot(mode, difficulty)] ?? null;
}

/** Saves the score if it beats the stored best. Returns true when it is a new best. */
export function saveBest(mode: Mode, difficulty: BoardDifficulty, score: number, wpm: number): boolean {
  const store = load();
  const key = slot(mode, difficulty);
  const prev = store[key];
  if (prev && prev.score >= score) return false;
  store[key] = { score, wpm, date: new Date().toISOString() };
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage full or unavailable — ignore */
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Progression — lifetime XP and level                                 */
/* ------------------------------------------------------------------ */

const PROFILE_KEY = 'velocitype-profile-v1';

export interface Profile {
  totalXp: number;
  runs: number;
}

function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as Profile;
  } catch {
    /* ignore */
  }
  return { totalXp: 0, runs: 0 };
}

export function getProfile(): Profile {
  return loadProfile();
}

// Level curve: cumulative XP to *reach* level L is 50·(L−1)². Level 1 at 0 XP.
// ponytail: a plain quadratic — easy to reason about, retune the 50 freely.
export function levelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
}

/** XP into the current level and how much that level spans — for a progress bar. */
export function levelProgress(xp: number): { level: number; into: number; needed: number } {
  const level = levelFromXp(xp);
  const base = 50 * (level - 1) ** 2;
  const next = 50 * level ** 2;
  return { level, into: xp - base, needed: next - base };
}

export interface XpAward {
  totalXp: number;
  level: number;
  leveledUp: boolean;
  gained: number;
}

/** Add XP from a completed run; returns the new total/level and whether it leveled up. */
export function addXp(amount: number): XpAward {
  const p = loadProfile();
  const before = levelFromXp(p.totalXp);
  p.totalXp += amount;
  p.runs += 1;
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
  const level = levelFromXp(p.totalXp);
  return { totalXp: p.totalXp, level, leveledUp: level > before, gained: amount };
}

/* ------------------------------------------------------------------ */
/* Daily streak                                                        */
/* ------------------------------------------------------------------ */

const STREAK_KEY = 'velocitype-streak-v1';

export interface StreakState {
  /** Consecutive days the daily challenge was cleared. */
  count: number;
  /** Last day (YYYY-MM-DD UTC) a daily was cleared. */
  lastDay: string | null;
}

function loadStreak(): StreakState {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (raw) return JSON.parse(raw) as StreakState;
  } catch {
    /* ignore */
  }
  return { count: 0, lastDay: null };
}

export function getStreak(): StreakState {
  return loadStreak();
}

/**
 * Record a cleared daily for `day`. Continues the streak if `day` is today and
 * the previous clear was yesterday (or today already). Returns the new count.
 */
export function recordDailyClear(day: string, yesterday: string): number {
  const s = loadStreak();
  if (s.lastDay === day) return s.count; // already counted today
  if (s.lastDay === yesterday) s.count += 1;
  else s.count = 1;
  s.lastDay = day;
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
  return s.count;
}

/* ------------------------------------------------------------------ */
/* Run history + per-key accuracy                                      */
/* ------------------------------------------------------------------ */

const RUNS_KEY = 'velocitype-runs-v1';
const KEYSTATS_KEY = 'velocitype-keystats-v1';
const MAX_RUNS = 100;

export interface RunRecord {
  /** Epoch ms. */
  ts: number;
  mode: Mode;
  difficulty: BoardDifficulty;
  wpm: number;
  accuracy: number;
  durationMs: number;
}

/** Most recent last. Aggregates only — raw timelines are far too big to keep. */
export function getRuns(): RunRecord[] {
  try {
    const raw = localStorage.getItem(RUNS_KEY);
    if (raw) return JSON.parse(raw) as RunRecord[];
  } catch {
    /* ignore */
  }
  return [];
}

export function recordRun(run: RunRecord): void {
  const runs = getRuns();
  runs.push(run);
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(runs.slice(-MAX_RUNS)));
  } catch {
    /* ignore */
  }
}

/** Lifetime hits/misses per expected character — the weak-key list reads this. */
export function getKeyStats(): Record<string, KeyStat> {
  try {
    const raw = localStorage.getItem(KEYSTATS_KEY);
    if (raw) return JSON.parse(raw) as Record<string, KeyStat>;
  } catch {
    /* ignore */
  }
  return {};
}

export function addKeyStats(delta: Record<string, KeyStat>): Record<string, KeyStat> {
  const merged = mergeKeyStats(getKeyStats(), delta);
  try {
    localStorage.setItem(KEYSTATS_KEY, JSON.stringify(merged));
  } catch {
    /* ignore */
  }
  return merged;
}

/* ------------------------------------------------------------------ */
/* Achievements                                                        */
/* ------------------------------------------------------------------ */

const ACHIEVE_KEY = 'velocitype-achievements-v1';

export type AchievementId =
  | 'classic_100'
  | 'boss_hard'
  | 'code_99'
  | 'streak_7'
  | 'daily_clear';

export function getAchievements(): AchievementId[] {
  try {
    const raw = localStorage.getItem(ACHIEVE_KEY);
    if (raw) return JSON.parse(raw) as AchievementId[];
  } catch {
    /* ignore */
  }
  return [];
}

export function unlockAchievement(id: AchievementId): boolean {
  const list = getAchievements();
  if (list.includes(id)) return false;
  list.push(id);
  try {
    localStorage.setItem(ACHIEVE_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  return true;
}
