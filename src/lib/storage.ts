import type { Difficulty, Mode } from './types';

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

function slot(mode: Mode, difficulty: Difficulty): string {
  return `${mode}:${difficulty}`;
}

export function getBest(mode: Mode, difficulty: Difficulty): BestScore | null {
  return load()[slot(mode, difficulty)] ?? null;
}

/** Saves the score if it beats the stored best. Returns true when it is a new best. */
export function saveBest(mode: Mode, difficulty: Difficulty, score: number, wpm: number): boolean {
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
