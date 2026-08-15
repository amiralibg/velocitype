import type { Difficulty } from './types';
import { generate } from './generate';

/**
 * Text sources for the word-based modes. These are thin wrappers over the
 * seeded `generate()` so call sites don't change — pass a `seed` to any of them
 * for a reproducible run (daily challenge), or omit it for a random one.
 *
 * The old fixed sentence/word pools lived here; they repeated fast and couldn't
 * back a fair daily seed, so they're gone (git has them if a curated "quotes"
 * flavor is ever wanted). Boss's word-length scaling moved to generate.ts.
 */

export { bossWord } from './generate';

const PARAGRAPH_WORDS: Record<Difficulty, number> = { easy: 25, medium: 35, hard: 45 };

/** A short word run (Disappear mode). */
export function randomSentence(difficulty: Difficulty, seed?: number | string): string {
  return generate({ difficulty, count: 10, seed });
}

/** A longer word run (Classic mode). */
export function classicParagraph(difficulty: Difficulty, seed?: number | string): string {
  return generate({ difficulty, count: PARAGRAPH_WORDS[difficulty], seed });
}

/**
 * A word run for timed Classic, long enough that nobody types past the end
 * (5 words/sec ≈ 300 WPM, comfortably past the human record). The tier is fixed
 * at medium regardless of the menu difficulty — a timed board is one shared
 * comparison, and easier words would just inflate it.
 */
export function timedParagraph(seconds: number, seed?: number | string): string {
  return generate({ difficulty: 'medium', count: seconds * 5 + 20, seed });
}

/** A short word run for one Race lap. */
export function randomRaceSentence(seed?: number | string): string {
  return generate({ difficulty: 'easy', count: 8, seed });
}
