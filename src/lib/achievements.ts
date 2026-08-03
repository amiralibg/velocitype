import type { Difficulty, GameResult, Mode } from './types';
import { getAchievements, unlockAchievement, type AchievementId } from './storage';

export interface AchievementDef {
  id: AchievementId;
  name: string;
  description: string;
}

/** Fixed v1 set — discoverable goals stored as earned IDs in localStorage. */
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'classic_100', name: 'Century', description: 'Hit 100 WPM in Classic' },
  { id: 'boss_hard', name: 'Yeti Slayer', description: 'Beat Boss Fight on hard' },
  { id: 'code_99', name: 'Clean Compile', description: '99%+ accuracy in Code' },
  { id: 'streak_7', name: 'Week Warrior', description: '7-day daily streak' },
  { id: 'daily_clear', name: 'Day One', description: 'Clear a daily challenge' },
];

export function achievementMeta(id: AchievementId): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

/**
 * Evaluate a finished run (and optional streak) against the achievement set.
 * Returns newly unlocked IDs (empty if none).
 */
export function evaluateAchievements(
  result: GameResult,
  difficulty: Difficulty,
  streak: number,
): AchievementId[] {
  const earned = new Set(getAchievements());
  const fresh: AchievementId[] = [];

  const tryUnlock = (id: AchievementId, ok: boolean) => {
    if (!ok || earned.has(id)) return;
    unlockAchievement(id);
    earned.add(id);
    fresh.push(id);
  };

  tryUnlock('classic_100', result.mode === 'classic' && !result.daily && result.wpm >= 100);
  tryUnlock('boss_hard', result.mode === 'boss' && difficulty === 'hard' && result.won);
  tryUnlock('code_99', result.mode === 'code' && result.won && result.accuracy >= 99);
  tryUnlock('streak_7', streak >= 7);
  tryUnlock('daily_clear', !!result.daily && result.won);

  return fresh;
}

export function modeLabel(mode: Mode): string {
  return (
    {
      classic: 'Classic',
      race: 'Night Drive',
      boss: 'Boss Fight',
      disappear: 'Ghost Text',
      code: 'Code',
    } as const
  )[mode];
}
