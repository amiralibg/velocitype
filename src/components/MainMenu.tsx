import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { ClassicFormat, Difficulty, Mode } from '../lib/types';
import { boardKey } from '../lib/types';
import { getAchievements, getBest, getProfile, getStreak, levelProgress } from '../lib/storage';
import { ACHIEVEMENTS } from '../lib/achievements';
import { todayKey } from '../lib/daily';
import { sfx } from '../lib/sfx';

interface MainMenuProps {
  difficulty: Difficulty;
  format: ClassicFormat;
  onDifficultyChange: (d: Difficulty) => void;
  onFormatChange: (f: ClassicFormat) => void;
  onSelectMode: (m: Mode) => void;
  onStartDaily: () => void;
  onShowBoard: (tab?: 'global' | 'daily') => void;
  onShowStats: () => void;
}

const MODES: { id: Mode; index: string; name: string; description: string }[] = [
  {
    id: 'classic',
    index: '01',
    name: 'Classic',
    description: 'The timeless test — pure speed, pure accuracy',
  },
  {
    id: 'race',
    index: '02',
    name: 'Night Drive',
    description: 'Your typing is the throttle. Stop, and the engine dies',
  },
  {
    id: 'boss',
    index: '03',
    name: 'Boss Fight',
    description: 'A yeti in the woods — out-type its rising rage',
  },
  {
    id: 'disappear',
    index: '04',
    name: 'Ghost Text',
    description: 'The sentence turns to dust — finish it from memory',
  },
  {
    id: 'code',
    index: '05',
    name: 'Code',
    description: 'Real snippets, real syntax — pick your language',
  },
];

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
const FORMATS: ClassicFormat[] = [15, 30, 60, 'words'];
const TITLE = 'VELOCITYPE';

const formatLabel = (f: ClassicFormat) => (f === 'words' ? 'words' : `${f}s`);

export default function MainMenu({
  difficulty,
  format,
  onDifficultyChange,
  onFormatChange,
  onSelectMode,
  onStartDaily,
  onShowBoard,
  onShowStats,
}: MainMenuProps) {
  const [muted, setMuted] = useState(sfx.muted);
  const { level, into, needed } = levelProgress(getProfile().totalXp);
  const streak = getStreak();
  const today = todayKey();
  const playedToday = streak.lastDay === today;
  const earned = new Set(getAchievements());

  return (
    <div className="mx-auto flex min-h-full max-w-6xl flex-col px-5 py-6 md:px-10 md:py-7">
      {/* ── Top bar ─────────────────────────────────────────── */}
      <header
        className="animate-rise-in flex flex-col gap-3 font-mono text-[10px] uppercase tracking-[0.25em] text-mute md:flex-row md:items-center md:justify-between md:text-[11px]"
        style={{ '--d': '0.05s' } as CSSProperties}
      >
        <span>Velocitype&reg; — a typing arcade</span>
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 md:justify-end md:gap-7">
          {/* Classic format — duration, or the old fixed word count. */}
          <div className="flex items-center gap-4 md:gap-5">
            {FORMATS.map((f) => (
              <button
                key={String(f)}
                onClick={() => {
                  sfx.select();
                  onFormatChange(f);
                }}
                className={`tracking-[0.25em] transition-colors ${format === f
                    ? 'text-volt underline decoration-2 underline-offset-8'
                    : 'text-mute hover:text-ink'
                  }`}
              >
                {formatLabel(f)}
              </button>
            ))}
          </div>
          <span className="hidden h-3 w-px bg-zinc-800 md:block" aria-hidden />
          <div className="flex items-center gap-4 md:gap-5">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                onClick={() => {
                  sfx.select();
                  onDifficultyChange(d);
                }}
                className={`uppercase tracking-[0.25em] transition-colors ${difficulty === d
                    ? 'text-volt underline decoration-2 underline-offset-8'
                    : 'text-mute hover:text-ink'
                  }`}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                sfx.select();
                onShowBoard('global');
              }}
              className="border hairline px-3 py-1 transition-colors hover:border-volt hover:text-volt"
            >
              leaderboard
            </button>
            <button
              onClick={() => {
                sfx.select();
                onShowStats();
              }}
              className="border hairline px-3 py-1 transition-colors hover:border-volt hover:text-volt"
            >
              stats
            </button>
            <button
              onClick={() => {
                const next = !muted;
                sfx.setMuted(next);
                setMuted(next);
                if (!next) sfx.select();
              }}
              className="border hairline px-3 py-1 transition-colors hover:border-ink hover:text-ink"
              aria-label="Toggle sound"
            >
              {muted ? 'sound: off' : 'sound: on'}
            </button>
          </div>
        </div>
      </header>

      {/* ── Hero ────────────────────────────────────────────── */}
      <div className="flex flex-1 flex-col justify-center py-10 md:py-0">
        <h1 className="select-none whitespace-nowrap font-display text-[clamp(2.75rem,13vw,9rem)] font-bold leading-[0.95] tracking-[-0.04em]">
          {TITLE.split('').map((ch, i) => (
            <span key={i} className="animate-letter-in" style={{ '--d': `${0.1 + i * 0.04}s` } as CSSProperties}>
              {ch}
            </span>
          ))}
        </h1>
        <div
          className="animate-rise-in mt-4 flex flex-col gap-1 md:flex-row md:items-baseline md:justify-between"
          style={{ '--d': '0.6s' } as CSSProperties}
        >
          <p className="text-base text-mute md:text-lg">
            Five games. One keyboard. <span className="text-ink">How fast are you really?</span>
          </p>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] uppercase tracking-[0.25em] text-mute">
            <span>
              level&nbsp;·&nbsp;<span className="text-volt">{level}</span>
            </span>
            <span className="block h-1 w-24 overflow-hidden bg-zinc-800" aria-hidden>
              <span className="block h-full bg-volt" style={{ width: `${(into / needed) * 100}%` }} />
            </span>
            <span className="tabular text-zinc-700">
              {into}/{needed}
            </span>
            <span>
              streak&nbsp;·&nbsp;<span className="text-volt">{streak.count}</span>
            </span>
          </div>
        </div>

        {/* ── Daily challenge CTA ───────────────────────────── */}
        <div
          className="animate-rise-in mt-6 flex flex-col gap-3 border-y hairline py-3 md:mt-8 md:flex-row md:items-center md:justify-between md:py-5"
          style={{ '--d': '0.65s' } as CSSProperties}
        >
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-mute">daily</p>
            <p className="mt-1 text-sm text-ink md:text-base">
              Same Classic text for everyone today — climb the daily board.
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <button
              onClick={() => {
                sfx.select();
                onStartDaily();
              }}
              className="w-full bg-volt px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.2em] text-coal transition-transform duration-150 hover:-translate-y-0.5 sm:w-auto"
            >
              {playedToday ? 'Play again' : 'Play daily'}
            </button>
            <button
              onClick={() => {
                sfx.select();
                onShowBoard('daily');
              }}
              className="w-full border hairline px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink transition-colors hover:border-volt hover:text-volt sm:w-auto"
            >
              Daily board
            </button>
          </div>
        </div>
      </div>

      {/* ── Achievements (above modes) ──────────────────────── */}
      {earned.size > 0 && (
        <div
          className="animate-rise-in border-t hairline py-4"
          style={{ '--d': '0.68s' } as CSSProperties}
        >
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.3em] text-mute">achievements</p>
          <div className="flex flex-wrap gap-2">
            {ACHIEVEMENTS.filter((a) => earned.has(a.id)).map((a) => (
              <span
                key={a.id}
                title={a.description}
                className="border hairline px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-volt"
              >
                {a.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Mode index ──────────────────────────────────────── */}
      <nav className="border-t hairline">
        {MODES.map((m, i) => {
          // Classic keeps a separate best per format — a 30s run and a 45-word
          // run aren't the same test and shouldn't overwrite each other.
          const best = getBest(m.id, m.id === 'classic' ? boardKey(difficulty, format) : difficulty);
          return (
            <button
              key={m.id}
              onClick={() => {
                sfx.select();
                onSelectMode(m.id);
              }}
              className="mode-row animate-rise-in group flex w-full items-center gap-4 border-b hairline py-4 text-left md:gap-8 md:py-5"
              style={{ '--d': `${0.7 + i * 0.08}s` } as CSSProperties}
            >
              <span className="font-mono text-xs text-mute md:text-sm">{m.index}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-8">
                <span className="text-2xl font-bold tracking-tight text-ink md:w-56 md:shrink-0 md:text-3xl">
                  {m.name}
                </span>
                <span className="text-xs text-mute md:flex-1 md:text-sm">{m.description}</span>
                <span className="tabular font-mono text-[10px] uppercase tracking-[0.2em] text-mute md:w-44 md:text-right md:text-[11px]">
                  {best ? `best ${best.score} · ${best.wpm} wpm` : 'no record'}
                </span>
              </div>
              <span className="font-mono text-lg text-mute transition-transform duration-200 group-hover:translate-x-1.5 md:text-xl">
                →
              </span>
            </button>
          );
        })}
      </nav>

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer
        className="animate-rise-in flex flex-wrap items-center justify-center gap-x-1.5 gap-y-2 pt-5 text-sm text-mute"
        style={{ '--d': '1.1s' } as CSSProperties}
      >
        <span>Built by</span>
        <a
          href="https://x.com/_amiralibgi"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 font-medium text-ink underline decoration-zinc-700 underline-offset-2 transition hover:text-volt hover:decoration-volt/60"
        >
          <img
            src="/amirali.jpg"
            alt=""
            loading="lazy"
            className="size-5 rounded-full object-cover"
          />
          amiralibgi
        </a>
      </footer>
    </div>
  );
}
