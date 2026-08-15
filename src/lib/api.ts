import type { BoardDifficulty, Difficulty, Mode } from './types';
import type { Keystroke } from '../components/typing/TypingEngine';

/**
 * Leaderboard client. Same-origin `/api` (nginx proxies to the api container
 * in prod, vite proxies in dev). Everything degrades silently offline — the
 * game never depends on the network; local bests in storage.ts still work.
 */

const NAME_KEY = 'velocitype-player-name';
const KEY_KEY = 'velocitype-device-key';

// prod: absolute URL of the api app (.env.production); dev: vite proxies /api
const BASE = import.meta.env.VITE_API_URL ?? '/api';

export function getPlayerName(): string | null {
  try {
    return localStorage.getItem(NAME_KEY);
  } catch {
    return null;
  }
}

export function setPlayerName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name.trim().slice(0, 16));
  } catch {
    /* ignore */
  }
}

/** The device key claims the name server-side on first submit (see server/routes/scores.js). */
function deviceKey(): string {
  try {
    let k = localStorage.getItem(KEY_KEY);
    if (!k) {
      k = crypto.randomUUID();
      localStorage.setItem(KEY_KEY, k);
    }
    return k;
  } catch {
    return 'anon';
  }
}

export interface BoardRow {
  rank: number;
  name: string;
  value: number;
  wpm: number;
  accuracy: number;
}

export interface Board {
  board: BoardRow[];
  me: { rank: number; value: number } | null;
}

export async function fetchBoard(mode: Mode, difficulty: BoardDifficulty): Promise<Board> {
  const q = new URLSearchParams({ mode, difficulty });
  const name = getPlayerName();
  if (name) q.set('name', name);
  const res = await fetch(`${BASE}/scores?${q}`);
  if (!res.ok) throw new Error('board unavailable');
  return res.json();
}

export async function fetchDailyBoard(day: string): Promise<Board> {
  const q = new URLSearchParams({ day });
  const name = getPlayerName();
  if (name) q.set('name', name);
  const res = await fetch(`${BASE}/scores/daily?${q}`);
  if (!res.ok) throw new Error('board unavailable');
  return res.json();
}

export type SubmitResult =
  | { rank: number; best: number }
  | { error: 'name-taken' | 'bad-word' }
  | null;

export interface SubmitPayload {
  mode: Mode;
  difficulty: BoardDifficulty;
  value: number;
  wpm: number;
  accuracy: number;
  timeline?: Keystroke[];
  seed?: string;
}

/** Post a run under the stored name. Resolves null when offline/no name — never throws. */
export async function submitRun(payload: SubmitPayload): Promise<SubmitResult> {
  const name = getPlayerName();
  const { mode, difficulty, value, wpm, accuracy, timeline, seed } = payload;
  if (!name || value <= 0 || wpm <= 0) return null;
  try {
    const res = await fetch(`${BASE}/scores`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name,
        key: deviceKey(),
        mode,
        difficulty,
        value,
        wpm,
        accuracy,
        timeline: timeline?.slice(0, 8000),
        seed,
      }),
    });
    if (res.status === 409) return { error: 'name-taken' };
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      if (body?.error === 'bad word') return { error: 'bad-word' };
      return null;
    }
    return res.json();
  } catch {
    return null;
  }
}

/** Post a daily-challenge run. Same claim rules as the global board. */
export async function submitDailyRun(
  day: string,
  value: number,
  wpm: number,
  accuracy: number,
  timeline?: Keystroke[],
): Promise<SubmitResult> {
  const name = getPlayerName();
  if (!name || value <= 0 || wpm <= 0) return null;
  try {
    const res = await fetch(`${BASE}/scores/daily`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name,
        key: deviceKey(),
        day,
        value,
        wpm,
        accuracy,
        timeline: timeline?.slice(0, 8000),
      }),
    });
    if (res.status === 409) return { error: 'name-taken' };
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      if (body?.error === 'bad word') return { error: 'bad-word' };
      return null;
    }
    return res.json();
  } catch {
    return null;
  }
}

/** Fire-and-forget anonymous analytics ping. */
export function ping(kind: 'run_start' | 'run_end', mode: Mode, difficulty: BoardDifficulty, value?: number) {
  try {
    void fetch(`${BASE}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind, mode, difficulty, value }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}
