import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import type { BoardDifficulty, GameResult } from '../lib/types';
import type { AchievementId, XpAward } from '../lib/storage';
import { formatTime } from '../lib/scoring';
import { sfx } from '../lib/sfx';
import { getPlayerName, setPlayerName, submitDailyRun, submitRun } from '../lib/api';
import { achievementMeta } from '../lib/achievements';
import { todayKey } from '../lib/daily';
import { keyLabel, weakestKeys, wpmSeries } from '../lib/analysis';
import { getKeyStats } from '../lib/storage';
import { shareResult } from '../lib/sharecard';
import type { ShareOutcome } from '../lib/sharecard';
// aliased: `boardLabel` below is the global-vs-daily copy, a different thing
import { boardLabel as axisLabel } from '../lib/types';
import ResultsChart from './ResultsChart';

interface ResultsScreenProps {
  result: GameResult;
  /** Board axis this run posts to — the duration for timed Classic. */
  difficulty: BoardDifficulty;
  isNewBest: boolean;
  nearMissWpm: number | null;
  xpAward: XpAward | null;
  unlocked: AchievementId[];
  streakCount: number;
  onPlayAgain: () => void;
  onChangeMode: () => void;
  onViewBoard: () => void;
}

const MODE_NAMES = {
  classic: 'Classic',
  race: 'Night Drive',
  boss: 'Boss Fight',
  disappear: 'Ghost Text',
  code: 'Code',
} as const;

const ACHIEVE_CAP = 2;

/** Eased count-up from 0 to target over ~0.9s. */
function useCountUp(target: number, delayMs = 250): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now() + delayMs;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / 900));
      setValue(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, delayMs]);
  return value;
}

export default function ResultsScreen({
  result,
  difficulty,
  isNewBest,
  nearMissWpm,
  xpAward,
  unlocked,
  streakCount,
  onPlayAgain,
  onChangeMode,
  onViewBoard,
}: ResultsScreenProps) {
  const wpm = useCountUp(result.wpm);
  const score = useCountUp(result.score, 550);
  const xp = useCountUp(xpAward?.gained ?? 0, 700);

  // ── Global / daily leaderboard: submit under the stored name, or ask for one ──
  const [name, setName] = useState<string | null>(getPlayerName());
  const [draft, setDraft] = useState('');
  const [board, setBoard] = useState<'idle' | 'pending' | 'offline' | 'taken' | 'badword' | 'done'>('idle');
  const [rank, setRank] = useState<number | null>(null);

  useEffect(() => {
    if (!name) return;
    let alive = true;
    setBoard('pending');
    const run = result.daily
      ? submitDailyRun(todayKey(), result.score, result.wpm, result.accuracy, result.timeline)
      : submitRun({
          mode: result.mode,
          difficulty,
          value: result.score,
          wpm: result.wpm,
          accuracy: result.accuracy,
          timeline: result.timeline,
          seed: result.seed,
        });
    run.then((r) => {
      if (!alive) return;
      if (!r) setBoard('offline');
      else if ('error' in r) setBoard(r.error === 'bad-word' ? 'badword' : 'taken');
      else {
        setRank(r.rank);
        setBoard('done');
      }
    });
    return () => {
      alive = false;
    };
  }, [name, result, difficulty]);

  const joinBoard = () => {
    const clean = draft.trim().slice(0, 16);
    if (clean.length < 2) return;
    setPlayerName(clean);
    setDraft('');
    setName(clean); // triggers the submit effect
  };

  // Game.finishGame already folded this run into the lifetime tallies before we
  // mounted, so the weak-key list includes it.
  const series = useMemo(
    () => wpmSeries(result.timeline, result.timeSeconds * 1000),
    [result.timeline, result.timeSeconds],
  );
  const weak = useMemo(() => weakestKeys(getKeyStats()), []);

  const [shared, setShared] = useState<ShareOutcome | 'pending' | null>(null);
  const share = async () => {
    sfx.select();
    setShared('pending');
    setShared(
      await shareResult({
        wpm: result.wpm,
        mode: `${result.daily ? 'Daily' : MODE_NAMES[result.mode]} · ${axisLabel(difficulty)}`,
        stats: [
          { label: 'accuracy', value: `${result.accuracy}%` },
          { label: result.statLabel, value: result.statValue },
        ],
      }),
    );
  };
  const SHARE_LABEL: Record<ShareOutcome | 'pending', string> = {
    pending: 'Sharing…',
    shared: 'Shared',
    downloaded: 'Saved',
    failed: 'Try again',
  };

  const stats = [
    { label: 'Accuracy', value: `${result.accuracy}%` },
    { label: 'Errors', value: `${result.errors}` },
    { label: 'Time', value: formatTime(result.timeSeconds) },
    { label: result.statLabel, value: result.statValue },
  ];

  const boardLabel = result.daily ? 'daily' : 'global';
  const shownAchievements = unlocked.slice(0, ACHIEVE_CAP);
  const extraAchievements = unlocked.length - shownAchievements.length;

  type Badge = { key: string; className: string; text: string };
  const badges: Badge[] = [];
  if (isNewBest) {
    badges.push({
      key: 'best',
      className: 'bg-volt text-coal',
      text: '★ new best score',
    });
  } else if (nearMissWpm !== null) {
    badges.push({
      key: 'miss',
      className: 'border hairline text-mute',
      text: nearMissWpm === 1 ? '1 wpm off your best' : `${nearMissWpm} wpm off your best`,
    });
  }
  if (xpAward?.leveledUp) {
    badges.push({
      key: 'level',
      className: 'border border-volt text-volt',
      text: `▲ level ${xpAward.level}`,
    });
  }
  if (result.daily && result.won && streakCount > 0) {
    badges.push({
      key: 'streak',
      className: 'border hairline text-volt',
      text: `streak · ${streakCount}`,
    });
  }
  for (const id of shownAchievements) {
    const meta = achievementMeta(id);
    if (!meta) continue;
    badges.push({
      key: id,
      className: 'border hairline text-mute',
      text: `★ ${meta.name}`,
    });
  }
  if (extraAchievements > 0) {
    badges.push({
      key: 'more',
      className: 'border hairline text-mute',
      text: `+${extraAchievements} more`,
    });
  }

  const nameField = (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && joinBoard()}
        maxLength={16}
        placeholder={board === 'taken' || board === 'badword' ? 'choose another name' : 'your name'}
        aria-label="Leaderboard name"
        className="w-full border hairline bg-transparent px-3 py-2 font-mono text-sm text-ink outline-none placeholder:text-zinc-700 focus:border-volt sm:w-40"
      />
      <button
        onClick={joinBoard}
        disabled={draft.trim().length < 2}
        className="w-full border hairline px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink transition-colors hover:border-volt hover:text-volt disabled:opacity-40 sm:w-auto"
      >
        {board === 'taken' || board === 'badword' ? 'Retry' : 'Join'}
      </button>
    </div>
  );

  return (
    <div className="mx-auto flex min-h-full max-w-6xl flex-col px-5 py-6 md:px-10 md:py-7">
      {/* ── Top bar ─────────────────────────────────────────── */}
      <header
        className="animate-rise-in flex items-center justify-between gap-4 border-b hairline pb-5 font-mono text-[10px] uppercase tracking-[0.25em] text-mute md:text-[11px]"
        style={{ '--d': '0.05s' } as CSSProperties}
      >
        <span>{result.daily ? 'Daily' : MODE_NAMES[result.mode]} — run complete</span>
        <span className={result.won ? 'text-volt' : 'text-red-400'}>
          {result.won ? '● cleared' : '○ failed'}
        </span>
      </header>

      {/* ── Verdict + WPM ───────────────────────────────────── */}
      <div className="flex flex-1 items-center py-8 md:py-0">
        <div className="w-full">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8">
            <h1
              className="animate-rise-in font-display text-[clamp(2.75rem,11vw,7.5rem)] font-bold leading-[0.95] tracking-[-0.04em]"
              style={{ '--d': '0.15s' } as CSSProperties}
            >
              {result.won ? (
                <>
                  Run
                  <br />
                  cleared.
                </>
              ) : (
                <>
                  Not
                  <br />
                  this time.
                </>
              )}
            </h1>
            <div
              className="animate-rise-in text-left md:pb-3 md:text-right"
              style={{ '--d': '0.3s' } as CSSProperties}
            >
              <p
                className={`tabular font-mono text-[clamp(3.5rem,18vw,9rem)] font-bold leading-none ${result.won ? 'text-volt' : 'text-ink'}`}
              >
                {wpm}
              </p>
              <p className="mt-1 font-mono text-xs uppercase tracking-[0.4em] text-mute">words / minute</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {badges.map((b, i) => (
              <p
                key={b.key}
                className={`animate-pop-in inline-block px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-[0.3em] ${b.className}`}
                style={{ animationDelay: `${0.55 + i * 0.08}s` }}
              >
                {b.text}
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* ── Stats strip ─────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 border-t hairline pt-5 md:grid-cols-4 md:gap-0 md:pt-0">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={`animate-rise-in md:py-7 ${i > 0 ? 'md:border-l md:hairline md:pl-8' : ''}`}
            style={{ '--d': `${0.4 + i * 0.07}s` } as CSSProperties}
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-mute">{s.label}</p>
            <p className="tabular mt-2 font-mono text-3xl font-bold text-ink md:text-4xl">{s.value}</p>
          </div>
        ))}
      </div>

      {/* ── Pace + weak keys ────────────────────────────────── */}
      {(series.length > 1 || weak.length > 0) && (
        <div
          className="animate-rise-in grid gap-8 border-t hairline py-6 md:grid-cols-[3fr_2fr] md:gap-12"
          style={{ '--d': '0.6s' } as CSSProperties}
        >
          {series.length > 1 && (
            <div>
              <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">pace</p>
              <ResultsChart series={series} />
            </div>
          )}
          {weak.length > 0 && (
            <div>
              <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">weakest keys</p>
              <ul className="flex flex-col gap-2.5">
                {weak.map((k) => (
                  <li key={k.key} className="flex items-center gap-3 font-mono text-[11px] text-mute">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center border hairline text-sm text-ink">
                      {keyLabel(k.key)}
                    </span>
                    <span className="block h-1 flex-1 bg-red-400/15" aria-hidden>
                      <span
                        className="block h-full bg-red-400"
                        style={{ width: `${Math.min(100, k.rate)}%` }}
                      />
                    </span>
                    <span className="tabular w-20 shrink-0 text-right">{Math.round(k.rate)}% miss</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-700">
                across your recent runs
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── Leaderboard strip ───────────────────────────────── */}
      <div
        className="animate-rise-in flex flex-col gap-3 border-t hairline py-4 md:flex-row md:items-center md:justify-between"
        style={{ '--d': '0.65s' } as CSSProperties}
      >
        {!name ? (
          <>
            <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-mute">
              {boardLabel} leaderboard — claim a name to post this run
            </p>
            {nameField}
          </>
        ) : (
          <>
            <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-mute">
              {board === 'pending' && `posting to the ${boardLabel} board…`}
              {board === 'done' && rank !== null && (
                <>
                  {boardLabel} rank&nbsp;·&nbsp;
                  <span className="tabular text-sm font-bold text-volt">#{rank}</span>
                  &nbsp;&nbsp;as&nbsp;{name}
                </>
              )}
              {board === 'offline' && 'leaderboard offline — score saved locally'}
              {board === 'taken' && <span className="text-red-400">name taken on another device</span>}
              {board === 'badword' && <span className="text-red-400">that name isn't allowed — pick another</span>}
              {board === 'idle' && `posting as ${name}`}
            </p>
            {board === 'taken' || board === 'badword' ? (
              nameField
            ) : (
              <button
                onClick={onViewBoard}
                className="w-fit font-mono text-[11px] uppercase tracking-[0.25em] text-mute underline decoration-zinc-700 underline-offset-4 transition-colors hover:text-volt"
              >
                view leaderboard →
              </button>
            )}
          </>
        )}
      </div>

      {/* ── Actions ─────────────────────────────────────────── */}
      <div className="flex flex-col gap-4 border-t hairline pt-6 pb-1 md:flex-row md:items-center md:justify-between">
        <p
          className="animate-rise-in font-mono text-[11px] uppercase tracking-[0.25em] text-mute"
          style={{ '--d': '0.75s' } as CSSProperties}
        >
          score&nbsp;·&nbsp;<span className="tabular text-lg font-bold text-ink">{score}</span>
          {xpAward && xpAward.gained > 0 && (
            <>
              &nbsp;&nbsp;·&nbsp;&nbsp;+<span className="tabular text-lg font-bold text-volt">{xp}</span>&nbsp;xp
            </>
          )}
        </p>
        {/* Three equal columns are too narrow for "change mode" on a phone, so
            the primary action takes its own row and the other two share one. */}
        <div
          className="animate-rise-in grid w-full grid-cols-2 gap-3 md:flex md:w-auto"
          style={{ '--d': '0.85s' } as CSSProperties}
        >
          <button
            onClick={() => {
              sfx.select();
              onPlayAgain();
            }}
            className="col-span-2 whitespace-nowrap bg-volt px-4 py-3 font-mono text-xs font-bold uppercase tracking-[0.2em] text-coal transition-transform duration-150 hover:-translate-y-0.5 md:col-span-1 md:px-9 md:text-sm"
          >
            Play again
          </button>
          <button
            onClick={() => {
              sfx.select();
              onChangeMode();
            }}
            className="whitespace-nowrap border hairline px-4 py-3 font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink transition-colors duration-150 hover:border-ink md:px-9 md:text-sm"
          >
            Change mode
          </button>
          <button
            onClick={share}
            disabled={shared === 'pending'}
            className="whitespace-nowrap border hairline px-4 py-3 font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink transition-colors duration-150 hover:border-volt hover:text-volt disabled:opacity-40 md:px-9 md:text-sm"
          >
            {shared ? SHARE_LABEL[shared] : 'Share'}
          </button>
        </div>
      </div>
    </div>
  );
}
