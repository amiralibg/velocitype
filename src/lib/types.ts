import type { Keystroke } from '../components/typing/TypingEngine';

export type Mode = 'classic' | 'race' | 'boss' | 'disappear' | 'code';
export type Screen = 'menu' | 'playing' | 'results' | 'board';
export type Difficulty = 'easy' | 'medium' | 'hard';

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
}
