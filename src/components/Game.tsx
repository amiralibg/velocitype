import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { BoardDifficulty, ClassicFormat, Difficulty, GameResult, Mode, Screen } from '../lib/types';
import { boardKey } from '../lib/types';
import { addKeyStats, addXp, getBest, getStreak, recordDailyClear, recordRun, saveBest } from '../lib/storage';
import { keyStats } from '../lib/analysis';
import type { XpAward } from '../lib/storage';
import type { AchievementId } from '../lib/storage';
import { canonicalScore, consistencyFactor } from '../lib/scoring';
import { ping } from '../lib/api';
import { dailySeed, todayKey, yesterdayKey } from '../lib/daily';
import { evaluateAchievements } from '../lib/achievements';
import { sfx } from '../lib/sfx';
import MainMenu from './MainMenu';
import ResultsScreen from './ResultsScreen';
import LeaderboardScreen from './LeaderboardScreen';
import StatsScreen from './StatsScreen';
import ClassicMode from './modes/ClassicMode';
import RaceMode from './modes/RaceMode';
import BossMode from './modes/BossMode';
import DisappearMode from './modes/DisappearMode';
import CodeMode from './modes/CodeMode';

/** Daily challenge always runs Classic at medium, word-count, so the board is fair. */
const DAILY_DIFFICULTY: Difficulty = 'medium';

const FORMAT_KEY = 'velocitype-classic-format-v1';

function loadFormat(): ClassicFormat {
  try {
    const raw = localStorage.getItem(FORMAT_KEY);
    if (raw === 'words') return 'words';
    const n = Number(raw);
    if (n === 15 || n === 30 || n === 60) return n;
  } catch {
    /* ignore */
  }
  return 30;
}

/**
 * Tracks the *visible* viewport height. On mobile the soft keyboard shrinks
 * `visualViewport` (or overlays it on iOS); sizing the playing screen to this
 * keeps the typing deck above the keyboard instead of hidden behind it.
 */
function useVisualViewportHeight(): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setHeight(vv.height);
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return height;
}

export default function Game() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [mode, setMode] = useState<Mode>('classic');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [format, setFormat] = useState<ClassicFormat>(loadFormat);
  const [result, setResult] = useState<GameResult | null>(null);
  const [isNewBest, setIsNewBest] = useState(false);
  const [nearMissWpm, setNearMissWpm] = useState<number | null>(null);
  const [xpAward, setXpAward] = useState<XpAward | null>(null);
  const [unlocked, setUnlocked] = useState<AchievementId[]>([]);
  const [streakCount, setStreakCount] = useState(0);
  const [runSeed, setRunSeed] = useState<string | undefined>(undefined);
  const [isDaily, setIsDaily] = useState(false);
  const [boardTab, setBoardTab] = useState<'global' | 'daily'>('global');
  const [boardDifficulty, setBoardDifficulty] = useState<BoardDifficulty>('medium');
  const [session, setSession] = useState(0); // bumped to remount a mode for "play again"

  const startGame = useCallback(
    (m: Mode) => {
      setMode(m);
      setIsDaily(false);
      setRunSeed(undefined);
      setSession((s) => s + 1);
      setScreen('playing');
      ping('run_start', m, m === 'classic' ? boardKey(difficulty, format) : difficulty);
    },
    [difficulty, format],
  );

  const changeFormat = useCallback((f: ClassicFormat) => {
    setFormat(f);
    try {
      localStorage.setItem(FORMAT_KEY, String(f));
    } catch {
      /* ignore */
    }
  }, []);

  const startDaily = useCallback(() => {
    setMode('classic');
    setDifficulty(DAILY_DIFFICULTY);
    setIsDaily(true);
    setRunSeed(dailySeed());
    setSession((s) => s + 1);
    setScreen('playing');
    ping('run_start', 'classic', DAILY_DIFFICULTY);
  }, []);

  const finishGame = useCallback(
    (r: GameResult) => {
      // `diff` is the word tier (drives scoring); `board` is the leaderboard /
      // personal-best axis, which for timed Classic is the duration instead.
      const diff = r.daily ? DAILY_DIFFICULTY : difficulty;
      const board = r.boardDifficulty ?? diff;
      setBoardDifficulty(board);
      const prev = getBest(r.mode, board);
      const newBest = saveBest(r.mode, board, r.score, r.wpm);
      setIsNewBest(newBest);

      // Near-miss: within 2 WPM of best but not a new record
      let miss: number | null = null;
      if (!newBest && prev && r.won && prev.wpm - r.wpm > 0 && prev.wpm - r.wpm <= 2) {
        miss = prev.wpm - r.wpm;
      }
      setNearMissWpm(miss);

      if (newBest) sfx.pb();

      const cf = consistencyFactor(r.timeline);
      const xp = r.won ? canonicalScore(r.mode, diff, r.wpm, r.accuracy, cf) : 0;
      setXpAward(addXp(xp));

      let streak = getStreak().count;
      if (r.daily && r.won) {
        streak = recordDailyClear(todayKey(), yesterdayKey());
      }
      setStreakCount(streak);

      // Keep the run and fold its per-key tallies into the lifetime totals, so
      // "your weakest keys" is built from a history rather than one run.
      recordRun({
        ts: Date.now(),
        mode: r.mode,
        difficulty: board,
        wpm: r.wpm,
        accuracy: r.accuracy,
        durationMs: Math.round(r.timeSeconds * 1000),
      });
      addKeyStats(keyStats(r.timeline));

      const fresh = evaluateAchievements(r, diff, streak);
      setUnlocked(fresh);
      if (fresh.length) sfx.achieve();

      setResult(r);
      setScreen('results');
      ping('run_end', r.mode, board, r.wpm);
    },
    [difficulty],
  );

  const viewportHeight = useVisualViewportHeight();

  const backToMenu = useCallback(() => {
    setIsDaily(false);
    setRunSeed(undefined);
    setScreen('menu');
  }, []);

  // Trap the browser/phone back gesture: mobile users who can't find the
  // in-game back button reach for it and would otherwise leave the site.
  // Off-menu screens push a history entry, so "back" returns to the menu.
  useEffect(() => {
    if (screen === 'menu') return;
    history.pushState({ velocitype: screen }, '');
    const onPop = () => setScreen('menu');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [screen]);

  const playAgain = useCallback(() => {
    if (isDaily) {
      setRunSeed(dailySeed());
    }
    setSession((s) => s + 1);
    setScreen('playing');
  }, [isDaily]);

  // Tab restarts, Escape backs out — on both the run and the results screen.
  // Practice is repetition, and having to finish a botched run and click through
  // results before retrying is the loop's worst friction.
  //
  // The listener sits on window rather than in the modes: TypingEngine already
  // preventDefaults Tab (so it never moves focus) but doesn't stop propagation,
  // so this still fires with the hidden input focused.
  useEffect(() => {
    if (screen !== 'playing' && screen !== 'results') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Results has a real text field (the leaderboard name) that binds Enter —
      // leave every key alone while it holds focus. The playing screen's own
      // hidden capture field is an <input> too, hence the screen check.
      if (screen === 'results' && document.activeElement instanceof HTMLInputElement) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        backToMenu();
        return;
      }
      if (e.key === 'Tab' || (screen === 'results' && e.key === 'Enter')) {
        e.preventDefault();
        sfx.select();
        playAgain();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, backToMenu, playAgain]);

  const ModeComponent = {
    classic: ClassicMode,
    race: RaceMode,
    boss: BossMode,
    disappear: DisappearMode,
    code: CodeMode,
  }[mode];

  const activeDifficulty = isDaily ? DAILY_DIFFICULTY : difficulty;

  return (
    <div className="h-full w-full overflow-hidden">
      {screen === 'menu' && (
        <div key={`menu-${session}`} className="h-full animate-fade-in overflow-y-auto">
          <MainMenu
            difficulty={difficulty}
            format={format}
            onDifficultyChange={setDifficulty}
            onFormatChange={changeFormat}
            onSelectMode={startGame}
            onStartDaily={startDaily}
            onShowBoard={(tab = 'global') => {
              setBoardTab(tab);
              setBoardDifficulty(boardKey(difficulty, format));
              setScreen('board');
            }}
            onShowStats={() => setScreen('stats')}
          />
        </div>
      )}
      {screen === 'board' && (
        <div className="h-full animate-fade-in overflow-y-auto">
          <LeaderboardScreen
            initialMode={mode}
            initialDifficulty={boardDifficulty}
            initialTab={boardTab}
            onBack={backToMenu}
          />
        </div>
      )}
      {screen === 'stats' && (
        <div className="h-full animate-fade-in overflow-y-auto">
          <StatsScreen onBack={backToMenu} onPlay={startGame} />
        </div>
      )}
      {screen === 'playing' && (
        <div
          key={`play-${session}`}
          className="animate-fade-in"
          style={{ height: viewportHeight ? `${viewportHeight}px` : '100%' } as CSSProperties}
        >
          <ModeComponent
            difficulty={activeDifficulty}
            format={format}
            onFinish={finishGame}
            onQuit={backToMenu}
            seed={runSeed}
          />
        </div>
      )}
      {screen === 'results' && result && (
        <div key={`results-${session}`} className="h-full animate-fade-in overflow-y-auto">
          <ResultsScreen
            result={result}
            difficulty={boardDifficulty}
            isNewBest={isNewBest}
            nearMissWpm={nearMissWpm}
            xpAward={xpAward}
            unlocked={unlocked}
            streakCount={streakCount}
            onPlayAgain={playAgain}
            onChangeMode={backToMenu}
            onViewBoard={() => {
              setBoardTab(result.daily ? 'daily' : 'global');
              setScreen('board');
            }}
          />
        </div>
      )}
    </div>
  );
}
