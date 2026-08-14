import type { Keystroke } from '../components/typing/TypingEngine';

export type Mode = 'classic' | 'race' | 'boss' | 'disappear' | 'code';
export type Screen = 'menu' | 'playing' | 'results' | 'board' | 'stats';
export type Difficulty = 'easy' | 'medium' | 'hard';

/** Classic runs either to a word count or against a clock. */
export type TimedDuration = 15 | 30 | 60;
export type ClassicFormat = 'words' | TimedDuration;

/**
 * The leaderboard axis. Word-count runs are keyed by word tier, as they always
 * were. Timed runs collapse to one board per duration — their word tier is
 * fixed at medium, so a 30s board is one fair comparison for everybody rather
 * than three thin ones.
 */
export type BoardDifficulty = Difficulty | 't15' | 't30' | 't60';

export function boardKey(difficulty: Difficulty, format: ClassicFormat): BoardDifficulty {
  return format === 'words' ? difficulty : (`t${format}` as BoardDifficulty);
}

/** Human label for a board axis, e.g. "medium" or "30s". */
export function boardLabel(key: BoardDifficulty): string {
  return /^t\d+$/.test(key) ? `${key.slice(1)}s` : key;
}

export interface GameResult {
  mode: Mode;
  won: boolean;
  wpm: number;
  accuracy: number;
  errors: number;
  timeSeconds: number;
  /** Mode-specific stat, e.g. "Laps completed" / "2 of 3" */
  statLabel: string;
  statValue: string;
  /** Single number used for the per-mode high score */
  score: number;
  /**
   * Board/best-score axis for this run. Only Classic sets it (to separate timed
   * runs from word-count ones); every other mode falls back to the difficulty.
   */
  boardDifficulty?: BoardDifficulty;
  /** Raw keystroke timeline — captured for server-side recompute / anti-cheat. */
  timeline?: Keystroke[];
  /** True when this run was the dated daily challenge (Classic, fixed seed). */
  daily?: boolean;
  /** Seed used to generate the text (daily date key, or omitted for random). */
  seed?: string;
}

export interface ModeProps {
  difficulty: Difficulty;
  onFinish: (result: GameResult) => void;
  onQuit: () => void;
  /** When set, Classic (and other seeded modes) reproduce this text. */
  seed?: string;
  /** Classic only: run to a word count, or against a 15/30/60s clock. */
  format?: ClassicFormat;
}
