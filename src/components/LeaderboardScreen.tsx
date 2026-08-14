import { useCallback, useEffect, useState } from 'react';
import type { BoardDifficulty, Difficulty, Mode } from '../lib/types';
import { boardLabel } from '../lib/types';
import { fetchBoard, fetchDailyBoard, getPlayerName } from '../lib/api';
import type { Board } from '../lib/api';
import { formatDayLabel, todayKey } from '../lib/daily';
import { sfx } from '../lib/sfx';
import BackButton from './BackButton';

const MODES: { id: Mode; name: string }[] = [
  { id: 'classic', name: 'Classic' },
  { id: 'race', name: 'Night Drive' },
  { id: 'boss', name: 'Boss Fight' },
  { id: 'disappear', name: 'Ghost Text' },
  { id: 'code', name: 'Code' },
];
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
/** Classic also has a board per timed duration; every other mode is word-tier only. */
const CLASSIC_AXES: BoardDifficulty[] = ['t15', 't30', 't60', ...DIFFICULTIES];

interface LeaderboardScreenProps {
  initialMode: Mode;
  initialDifficulty: BoardDifficulty;
  initialTab?: 'global' | 'daily';
  onBack: () => void;
}

export default function LeaderboardScreen({
  initialMode,
  initialDifficulty,
  initialTab = 'global',
  onBack,
}: LeaderboardScreenProps) {
  const [tab, setTab] = useState<'global' | 'daily'>(initialTab);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [difficulty, setDifficulty] = useState<BoardDifficulty>(initialDifficulty);
  const [status, setStatus] = useState<'loading' | 'error' | 'ok'>('loading');
  const [data, setData] = useState<Board | null>(null);
  const [reload, setReload] = useState(0);
  const day = todayKey();
  const dayLabel = formatDayLabel(day);

  const load = useCallback(() => {
    let alive = true;
    setStatus('loading');
    const req = tab === 'daily' ? fetchDailyBoard(day) : fetchBoard(mode, difficulty);
    req
      .then((d) => {
        if (!alive) return;
        setData(d);
        setStatus('ok');
      })
      .catch(() => alive && setStatus('error'));
    return () => {
      alive = false;
    };
  }, [tab, mode, difficulty, day]);

  useEffect(() => {
    return load();
  }, [load, reload]);

  const myName = getPlayerName();
  const inTop = !!myName && !!data?.board.some((r) => r.name === myName);

  return (
    <div className="mx-auto flex min-h-full max-w-4xl flex-col px-5 py-6 md:px-10 md:py-7">
      {/* ── Top bar ─────────────────────────────────────────── */}
      <header className="animate-rise-in flex items-center justify-between gap-4 border-b hairline pb-5 font-mono text-[10px] uppercase tracking-[0.25em] text-mute md:text-[11px]">
        <BackButton onClick={onBack} />
        <span>{tab === 'daily' ? `Daily · ${dayLabel}` : 'global leaderboard'}</span>
      </header>

      {/* ── Global / daily tabs ─────────────────────────────── */}
      <div className="flex gap-5 border-b hairline py-4">
        {(['global', 'daily'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`font-mono text-[11px] uppercase tracking-[0.2em] transition-colors ${
              tab === t ? 'text-volt underline decoration-2 underline-offset-8' : 'text-mute hover:text-ink'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* ── Mode / difficulty tabs (global only) ────────────── */}
      {tab === 'global' && (
        <div className="flex flex-col gap-3 border-b hairline py-4 md:flex-row md:items-center md:justify-between">
          <div className="-mx-1 flex gap-x-4 overflow-x-auto px-1 pb-1 md:flex-wrap md:gap-x-5 md:overflow-visible md:pb-0">
            {MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setMode(m.id);
                  // Only Classic has timed boards — carry over a word tier instead.
                  if (m.id !== 'classic' && !DIFFICULTIES.includes(difficulty as Difficulty)) {
                    setDifficulty('medium');
                  }
                }}
                className={`shrink-0 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.2em] transition-colors ${
                  mode === m.id ? 'text-volt underline decoration-2 underline-offset-8' : 'text-mute hover:text-ink'
                }`}
              >
                {m.name}
              </button>
            ))}
          </div>
          <div className="-mx-1 flex shrink-0 gap-4 overflow-x-auto px-1 pb-1 md:gap-5 md:overflow-visible md:pb-0">
            {(mode === 'classic' ? CLASSIC_AXES : DIFFICULTIES).map((d) => (
              <button
                key={d}
                onClick={() => setDifficulty(d)}
                className={`shrink-0 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.2em] transition-colors ${
                  difficulty === d ? 'text-volt underline decoration-2 underline-offset-8' : 'text-mute hover:text-ink'
                }`}
              >
                {boardLabel(d)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Board ───────────────────────────────────────────── */}
      <div className="flex-1 py-4">
        {status === 'loading' && (
          <p className="animate-rise-in py-10 text-center font-mono text-[11px] uppercase tracking-[0.3em] text-mute">
            loading…
          </p>
        )}
        {status === 'error' && (
          <div className="animate-rise-in flex flex-col items-center gap-4 py-10">
            <p className="text-center font-mono text-[11px] uppercase tracking-[0.3em] text-mute">
              leaderboard unavailable
            </p>
            <button
              onClick={() => {
                sfx.select();
                setReload((n) => n + 1);
              }}
              className="border hairline px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink transition-colors hover:border-volt hover:text-volt"
            >
              Retry
            </button>
          </div>
        )}
        {status === 'ok' && data && data.board.length === 0 && (
          <p className="animate-rise-in py-10 text-center font-mono text-[11px] uppercase tracking-[0.3em] text-mute">
            {tab === 'daily' ? 'no entries yet — be first today' : 'no entries yet — set the first record'}
          </p>
        )}
        {status === 'ok' && data && data.board.length > 0 && (
          <table className="w-full font-mono text-sm">
            <thead>
              <tr className="border-b hairline text-left text-[10px] uppercase tracking-[0.25em] text-mute">
                <th className="w-12 py-2 font-normal">#</th>
                <th className="py-2 font-normal">name</th>
                <th className="py-2 text-right font-normal">score</th>
                <th className="hidden py-2 text-right font-normal sm:table-cell">wpm</th>
                <th className="hidden py-2 text-right font-normal sm:table-cell">acc</th>
              </tr>
            </thead>
            <tbody>
              {data.board.map((r) => {
                const me = r.name === myName;
                return (
                  <tr key={`${r.rank}-${r.name}`} className={`border-b hairline ${me ? 'text-volt' : 'text-ink'}`}>
                    <td className="tabular py-2.5 text-mute">{r.rank}</td>
                    <td className="max-w-40 truncate py-2.5" title={r.name}>
                      {r.name}
                      {me && <span className="ml-2 text-[10px] uppercase tracking-[0.2em] text-mute">you</span>}
                    </td>
                    <td className="tabular py-2.5 text-right font-bold">{r.value.toLocaleString()}</td>
                    <td className="tabular hidden py-2.5 text-right sm:table-cell">{r.wpm}</td>
                    <td className="tabular hidden py-2.5 text-right sm:table-cell">{r.accuracy}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {/* own rank when outside the visible top */}
        {status === 'ok' && data?.me && !inTop && (
          <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.25em] text-mute">
            you — rank <span className="text-volt">#{data.me.rank}</span> ·{' '}
            <span className="tabular">{data.me.value.toLocaleString()}</span>
          </p>
        )}
      </div>

      <footer className="border-t hairline pt-4 font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-700">
        {tab === 'daily'
          ? `best today · Classic · medium · ${dayLabel}`
          : `best score per player · ${mode} · ${difficulty}`}
      </footer>
    </div>
  );
}
