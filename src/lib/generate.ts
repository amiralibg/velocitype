import type { Difficulty } from './types';
import { WORDLIST } from '../data/wordlist';

/**
 * Seeded text generator. Same seed ⇒ byte-identical text on any machine, which
 * is what the daily challenge and (future) server-issued anti-cheat runs need.
 * Replaces the old fixed sentence/word pools — they repeated too fast and could
 * never produce a fair deterministic daily seed.
 */

// easy = the 1k most common words, medium = 5k, hard = the whole list.
const TIER_SIZE: Record<Difficulty, number> = { easy: 1000, medium: 5000, hard: WORDLIST.length };

/** xfnv1a — turns a string seed (e.g. a date) into a 32-bit number. */
export function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 PRNG — a few lines, no dep; deterministic stream from one seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedToNum(seed?: number | string): number {
  if (typeof seed === 'string') return hashSeed(seed);
  if (typeof seed === 'number') return seed >>> 0;
  return (Math.random() * 2 ** 32) >>> 0; // omitted = random run
}

export interface GenOptions {
  difficulty: Difficulty;
  /** Number of words to draw. */
  count: number;
  /** Omit for a random run; pass a number or string (e.g. a date) to reproduce text. */
  seed?: number | string;
}

/** Draw `count` words from the difficulty's frequency slice. Deterministic per seed. */
export function generate({ difficulty, count, seed }: GenOptions): string {
  const rng = mulberry32(seedToNum(seed));
  const size = TIER_SIZE[difficulty];
  const out: string[] = [];
  let last = -1;
  for (let i = 0; i < count; i++) {
    let idx = Math.floor(rng() * size);
    if (idx === last) idx = (idx + 1) % size; // no immediate repeats
    last = idx;
    out.push(WORDLIST[idx]);
  }
  return out.join(' ');
}

// Length buckets for Boss mode, computed once from the full corpus.
// ponytail: short ≤4, medium 5–7, long ≥8 — same feel as the old hand-tiered pools.
const BUCKETS = {
  short: WORDLIST.filter((w) => w.length <= 4),
  medium: WORDLIST.filter((w) => w.length >= 5 && w.length <= 7),
  long: WORDLIST.filter((w) => w.length >= 8),
};

/**
 * Boss mode word, scaled by remaining HP (1 = full, 0 = dead) and difficulty.
 * Words get longer as the boss weakens. Random each call — a live fight isn't
 * a fixed-seed run, so daily-seed determinism doesn't apply here.
 */
export function bossWord(hpFraction: number, difficulty: Difficulty): string {
  let tier = hpFraction > 0.66 ? 0 : hpFraction > 0.33 ? 1 : 2;
  if (difficulty === 'easy') tier = Math.max(0, tier - 1);
  if (difficulty === 'hard') tier = Math.min(2, tier + 1);
  const pool = tier === 0 ? BUCKETS.short : tier === 1 ? BUCKETS.medium : BUCKETS.long;
  return pool[Math.floor(Math.random() * pool.length)];
}
