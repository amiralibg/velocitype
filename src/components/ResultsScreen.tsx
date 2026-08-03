import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Difficulty, GameResult } from '../lib/types';
import type { AchievementId, XpAward } from '../lib/storage';
import { formatTime } from '../lib/scoring';
import { sfx } from '../lib/sfx';
import { getPlayerName, setPlayerName, submitDailyRun, submitRun } from '../lib/api';
import { achievementMeta } from '../lib/achievements';
import { todayKey } from '../lib/daily';

interface ResultsScreenProps {
  result: GameResult;
  difficulty: Difficulty;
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
        <div className="animate-rise-in flex w-full gap-3 md:w-auto" style={{ '--d': '0.85s' } as CSSProperties}>
          <button
            onClick={() => {
              sfx.select();
              onPlayAgain();
            }}
            className="flex-1 bg-volt px-6 py-3 font-mono text-sm font-bold uppercase tracking-[0.2em] text-coal transition-transform duration-150 hover:-translate-y-0.5 md:flex-none md:px-9"
          >
            Play again
          </button>
          <button
            onClick={() => {
              sfx.select();
              onChangeMode();
            }}
            className="flex-1 border hairline px-6 py-3 font-mono text-sm font-bold uppercase tracking-[0.2em] text-ink transition-colors duration-150 hover:border-ink md:flex-none md:px-9"
          >
            Change mode
          </button>
        </div>
      </div>
    </div>
  );
}
