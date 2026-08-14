import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { BoardDifficulty, Difficulty, Mode } from '../lib/types';
import { boardLabel } from '../lib/types';
import {
  getAchievements,
  getBest,
  getKeyStats,
  getProfile,
  getRuns,
  getStreak,
  levelProgress,
} from '../lib/storage';
import { weakestKeys, keyLabel } from '../lib/analysis';
import { ACHIEVEMENTS, modeLabel } from '../lib/achievements';
import { formatTime } from '../lib/scoring';
import { sfx } from '../lib/sfx';
import BackButton from './BackButton';
import StatsChart from './StatsChart';
import type { StatsPoint } from './StatsChart';

interface StatsScreenProps {
  onBack: () => void;
  onPlay: (mode: Mode) => void;
}

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
const CLASSIC_AXES: BoardDifficulty[] = ['t15', 't30', 't60', ...DIFFICULTIES];
const MODES: Mode[] = ['classic', 'race', 'boss', 'disappear', 'code'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dayLabel(ts: number): string {
  const d = new Date(ts);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export default function StatsScreen({ onBack, onPlay }: StatsScreenProps) {
  const profile = getProfile();
  const { level, into, needed } = levelProgress(profile.totalXp);
  const streak = getStreak();
  const runs = useMemo(() => getRuns(), []);
  const earned = new Set(getAchievements());

  // ── Per-run trends (recent 30, oldest first for the x-axis) ──
  const trend = useMemo(() => {
    const recent = runs.slice(-30);
    const wpm: StatsPoint[] = [];
    const acc: StatsPoint[] = [];
    recent.forEach((r, i) => {
      const label = `#${runs.length - recent.length + i + 1}`;
      wpm.push({ label, value: r.wpm });
      acc.push({ label, value: r.accuracy });
    });
    return { wpm, acc };
  }, [runs]);

  // ── Personal bests across every board axis ──
  const bests = useMemo(() => {
    const rows: { mode: Mode; axis: BoardDifficulty; score: number; wpm: number; date: string }[] = [];
    for (const mode of MODES) {
      const axes = mode === 'classic' ? CLASSIC_AXES : DIFFICULTIES;
      for (const axis of axes) {
        const best = getBest(mode, axis);
        if (best) rows.push({ mode, axis, score: best.score, wpm: best.wpm, date: best.date });
      }
    }
    return rows.sort((a, b) => b.score - a.score);
  }, []);

  const bestWpm = bests.reduce((m, b) => Math.max(m, b.wpm), 0);
  const avgWpm = runs.length ? Math.round(runs.reduce((s, r) => s + r.wpm, 0) / runs.length) : 0;
  const avgAcc = runs.length ? Math.round(runs.reduce((s, r) => s + r.accuracy, 0) / runs.length) : 0;

  const weak = useMemo(() => weakestKeys(getKeyStats()), []);

  const recentRuns = useMemo(() => [...runs].reverse().slice(0, 12), [runs]);

  if (runs.length === 0) {
    return (
      <div className="mx-auto flex min-h-full max-w-4xl flex-col px-5 py-6 md:px-10 md:py-7">
        <header className="animate-rise-in flex items-center justify-between gap-4 border-b hairline pb-5 font-mono text-[10px] uppercase tracking-[0.25em] text-mute md:text-[11px]">
          <BackButton onClick={onBack} />
          <span>personal stats</span>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 py-16 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-mute">
            no runs recorded yet
          </p>
          <p className="max-w-xs text-sm text-mute">
            Play any mode and your speed, accuracy, bests, and weakest keys start building a history here.
          </p>
          <button
            onClick={() => {
              sfx.select();
              onPlay('classic');
            }}
            className="bg-volt px-6 py-3 font-mono text-sm font-bold uppercase tracking-[0.2em] text-coal transition-transform duration-150 hover:-translate-y-0.5"
          >
            Play Classic
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-full max-w-4xl flex-col px-5 py-6 md:px-10 md:py-7">
      {/* ── Top bar ─────────────────────────────────────────── */}
      <header
        className="animate-rise-in flex items-center justify-between gap-4 border-b hairline pb-5 font-mono text-[10px] uppercase tracking-[0.25em] text-mute md:text-[11px]"
        style={{ '--d': '0.05s' } as CSSProperties}
      >
        <BackButton onClick={onBack} />
        <span>personal stats</span>
      </header>

      {/* ── Headline numbers ────────────────────────────────── */}
      <div
        className="animate-rise-in grid grid-cols-2 border-b hairline md:grid-cols-4"
        style={{ '--d': '0.15s' } as CSSProperties}
      >
        <div className="py-6 pr-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-mute">level</p>
          <p className="tabular mt-2 font-mono text-4xl font-bold text-ink md:text-5xl">{level}</p>
          <div className="mt-3 block h-1 w-24 overflow-hidden bg-zinc-800" aria-hidden>
            <span className="block h-full bg-volt" style={{ width: `${(into / needed) * 100}%` }} />
          </div>
        </div>
        <div className="border-l hairline py-6 pl-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-mute">total xp</p>
          <p className="tabular mt-2 font-mono text-3xl font-bold text-ink md:text-4xl">
            {profile.totalXp.toLocaleString()}
          </p>
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-700">{profile.runs} runs</p>
        </div>
        <div className="border-t hairline py-6 pr-4 md:border-l md:border-t-0 md:pl-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-mute">best wpm</p>
          <p className="tabular mt-2 font-mono text-3xl font-bold text-volt md:text-4xl">{bestWpm}</p>
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-700">avg {avgWpm} wpm</p>
        </div>
        <div className="border-l hairline border-t hairline py-6 pl-4 md:border-t-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-mute">avg accuracy</p>
          <p className="tabular mt-2 font-mono text-3xl font-bold text-ink md:text-4xl">{avgAcc}%</p>
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-700">
            streak · {streak.count}
          </p>
        </div>
      </div>

      {/* ── Trends ──────────────────────────────────────────── */}
      <div
        className="animate-rise-in grid gap-8 border-b hairline py-6 md:grid-cols-2 md:gap-12"
        style={{ '--d': '0.3s' } as CSSProperties}
      >
        <div>
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">speed trend</p>
          <StatsChart points={trend.wpm} unit="wpm" />
        </div>
        <div>
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">accuracy trend</p>
          <StatsChart points={trend.acc} unit="%" />
        </div>
      </div>

      {/* ── Personal bests ──────────────────────────────────── */}
      <div className="animate-rise-in border-b hairline py-6" style={{ '--d': '0.4s' } as CSSProperties}>
        <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">personal bests</p>
        {bests.length === 0 ? (
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-zinc-700">no bests yet</p>
        ) : (
          <table className="w-full font-mono text-sm">
            <thead>
              <tr className="border-b hairline text-left text-[10px] uppercase tracking-[0.25em] text-mute">
                <th className="py-2 font-normal">mode</th>
                <th className="py-2 font-normal">level</th>
                <th className="py-2 text-right font-normal">score</th>
                <th className="hidden py-2 text-right font-normal sm:table-cell">wpm</th>
                <th className="hidden py-2 text-right font-normal md:table-cell">date</th>
              </tr>
            </thead>
            <tbody>
              {bests.map((b) => (
                <tr key={`${b.mode}:${b.axis}`} className="border-b hairline text-ink">
                  <td className="max-w-32 truncate py-2.5 pr-2">{modeLabel(b.mode)}</td>
                  <td className="py-2.5 pr-2 text-mute">{boardLabel(b.axis)}</td>
                  <td className="tabular py-2.5 text-right font-bold">{b.score.toLocaleString()}</td>
                  <td className="tabular hidden py-2.5 text-right sm:table-cell">{b.wpm}</td>
                  <td className="tabular hidden py-2.5 text-right text-mute md:table-cell">{dayLabel(Date.parse(b.date))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Weakest keys ────────────────────────────────────── */}
      {weak.length > 0 && (
        <div className="animate-rise-in border-b hairline py-6" style={{ '--d': '0.5s' } as CSSProperties}>
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">weakest keys</p>
          <ul className="flex flex-col gap-2.5">
            {weak.map((k) => (
              <li key={k.key} className="flex items-center gap-3 font-mono text-[11px] text-mute">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center border hairline text-sm text-ink">
                  {keyLabel(k.key)}
                </span>
                <span className="block h-1 flex-1 bg-red-400/15" aria-hidden>
                  <span className="block h-full bg-red-400" style={{ width: `${Math.min(100, k.rate)}%` }} />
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

      {/* ── Recent runs ─────────────────────────────────────── */}
      <div className="animate-rise-in border-b hairline py-6" style={{ '--d': '0.6s' } as CSSProperties}>
        <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">recent runs</p>
        <table className="w-full font-mono text-sm">
          <thead>
            <tr className="border-b hairline text-left text-[10px] uppercase tracking-[0.25em] text-mute">
              <th className="py-2 font-normal">date</th>
              <th className="py-2 font-normal">mode</th>
              <th className="py-2 text-right font-normal">wpm</th>
              <th className="py-2 text-right font-normal">acc</th>
              <th className="hidden py-2 text-right font-normal sm:table-cell">time</th>
            </tr>
          </thead>
          <tbody>
            {recentRuns.map((r, i) => (
              <tr key={`${r.ts}-${i}`} className="border-b hairline text-ink">
                <td className="py-2.5 pr-2 text-mute">{dayLabel(r.ts)}</td>
                <td className="max-w-28 truncate py-2.5 pr-2">
                  {modeLabel(r.mode)} · {boardLabel(r.difficulty)}
                </td>
                <td className="tabular py-2.5 text-right font-bold">{r.wpm}</td>
                <td className="tabular py-2.5 text-right">{r.accuracy}%</td>
                <td className="tabular hidden py-2.5 text-right text-mute sm:table-cell">
                  {formatTime(r.durationMs / 1000)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── Achievements ────────────────────────────────────── */}
      <div className="animate-rise-in py-6" style={{ '--d': '0.7s' } as CSSProperties}>
        <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">
          achievements · {earned.size} / {ACHIEVEMENTS.length}
        </p>
        <ul className="flex flex-col gap-2">
          {ACHIEVEMENTS.map((a) => {
            const has = earned.has(a.id);
            return (
              <li key={a.id} className="flex items-baseline justify-between gap-4 border-b hairline py-2">
                <span className={`text-sm ${has ? 'text-volt' : 'text-zinc-700'}`}>★ {a.name}</span>
                <span className="text-right font-mono text-[11px] text-mute">{a.description}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
