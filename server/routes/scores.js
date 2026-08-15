import { Router } from 'express';
import { pool } from '../db.js';
import { rateLimit } from '../middleware.js';
import { claimsMatch, MAX_WPM, recomputeFromTimeline } from '../scoring.js';
import { containsBadWord } from '../badwords.js';

/**
 * The leaderboard. One row per (name, mode, difficulty) — a submit only
 * sticks if it BEATS the player's existing score (higher is better in every
 * mode). Names are honor-system (no accounts): claim-on-first-use, the first
 * device key to post under a name owns it.
 *
 * Submissions must include a keystroke timeline. The server recomputes WPM and
 * accuracy from it and rejects runs that don't pass plausibility gates.
 * Mode-specific `value` (meters, damage, …) is still client-supplied for the
 * per-mode boards; the daily board uses the recomputed Classic score.
 */

// keep in sync with src/lib/types.ts (Mode / BoardDifficulty)
export const MODES = ['classic', 'race', 'boss', 'disappear', 'code'];
// Word tiers, plus one board per timed-Classic duration. Timed runs always use
// the medium word tier, so each duration is a single fair board.
export const DIFFICULTIES = ['easy', 'medium', 'hard', 't15', 't30', 't60'];

/** Scoring window for the timed boards — see validateRun. */
const TIMED_MS = { t15: 15_000, t30: 30_000, t60: 60_000 };

const MAX_VALUE = 1_000_000; // generous cap across all per-mode scores
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/[^\p{L}\p{N} _\-.]/gu, '').trim().slice(0, 16);
  return name.length >= 2 ? name : null;
}

async function claimName(name, key) {
  await pool.query('INSERT INTO names (name, owner_key) VALUES ($1,$2) ON CONFLICT (name) DO NOTHING', [name, key]);
  const { rows: owner } = await pool.query('SELECT owner_key FROM names WHERE name=$1', [name]);
  return owner[0].owner_key === key;
}

async function rankOf(mode, difficulty, name) {
  const { rows } = await pool.query(
    `SELECT value, (SELECT COUNT(*)+1 FROM scores b WHERE b.mode=$1 AND b.difficulty=$2 AND b.value > a.value) AS rank
     FROM scores a WHERE a.mode=$1 AND a.difficulty=$2 AND a.name=$3`,
    [mode, difficulty, name],
  );
  return rows[0] ? { rank: Number(rows[0].rank), value: Number(rows[0].value) } : null;
}

async function dailyRankOf(day, name) {
  const { rows } = await pool.query(
    `SELECT value, (SELECT COUNT(*)+1 FROM daily_scores b WHERE b.day=$1 AND b.value > a.value) AS rank
     FROM daily_scores a WHERE a.day=$1 AND a.name=$2`,
    [day, name],
  );
  return rows[0] ? { rank: Number(rows[0].rank), value: Number(rows[0].value) } : null;
}

/**
 * Validate timeline + claimed stats. Returns recomputed fields or an error string.
 *
 * `windowMs` (timed boards only) scores the run over its full duration rather
 * than up to the last keystroke — otherwise typing a handful of words very fast
 * and then stopping would post a huge WPM to a 30s board.
 */
function validateRun(timeline, claimedWpm, claimedAcc, windowMs) {
  const computed = recomputeFromTimeline(timeline, windowMs);
  if (!computed) return { error: 'bad timeline' };
  if (!claimsMatch(computed, claimedWpm, claimedAcc)) return { error: 'stats mismatch' };
  return { computed };
}

export const scores = Router();

scores.get('/daily', async (req, res) => {
  const day = typeof req.query.day === 'string' ? req.query.day : '';
  if (!DAY_RE.test(day)) return res.status(400).json({ error: 'bad day' });
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  try {
    const { rows } = await pool.query(
      `SELECT name, value, wpm, accuracy FROM daily_scores
       WHERE day=$1 ORDER BY value DESC, created_at ASC LIMIT $2`,
      [day, limit],
    );
    const board = rows.map((r, i) => ({
      rank: i + 1,
      name: r.name,
      value: Number(r.value),
      wpm: r.wpm,
      accuracy: r.accuracy,
    }));
    const who = cleanName(req.query.name);
    const mine = who ? await dailyRankOf(day, who) : null;
    res.json({ board, me: mine && { rank: mine.rank, value: mine.value } });
  } catch (err) {
    console.error('[api] daily board query failed', err);
    res.status(500).json({ error: 'db' });
  }
});

scores.post('/daily', rateLimit(10), async (req, res) => {
  const rawName = req.body?.name;
  const name = cleanName(rawName);
  const key = typeof req.body?.key === 'string' ? req.body.key.slice(0, 64) : '';
  const day = typeof req.body?.day === 'string' ? req.body.day : '';
  const claimedWpm = Math.round(Number(req.body?.wpm));
  const claimedAcc = Math.round(Number(req.body?.accuracy));
  if (containsBadWord(rawName)) return res.status(400).json({ error: 'bad word' });
  if (!name) return res.status(400).json({ error: 'bad name' });
  if (!key) return res.status(400).json({ error: 'bad key' });
  if (!DAY_RE.test(day)) return res.status(400).json({ error: 'bad day' });

  const check = validateRun(req.body?.timeline, claimedWpm, claimedAcc);
  if (check.error) return res.status(400).json({ error: check.error });
  const { wpm, accuracy } = check.computed;
  // daily board stores Classic-style score from server recompute
  const value = Math.round(wpm * (accuracy / 100));
  if (value <= 0 || value > MAX_VALUE) return res.status(400).json({ error: 'bad value' });

  try {
    if (!(await claimName(name, key))) return res.status(409).json({ error: 'name taken' });
    await pool.query(
      `INSERT INTO daily_scores (name, day, value, wpm, accuracy) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (name, day) DO UPDATE
         SET value = EXCLUDED.value, wpm = EXCLUDED.wpm, accuracy = EXCLUDED.accuracy, created_at = now()
       WHERE EXCLUDED.value > daily_scores.value`,
      [name, day, value, wpm, accuracy],
    );
    const mine = await dailyRankOf(day, name);
    res.json({ rank: mine.rank, best: mine.value });
  } catch (err) {
    console.error('[api] daily submit failed', err);
    res.status(500).json({ error: 'db' });
  }
});

scores.get('/', async (req, res) => {
  const { mode, difficulty, name } = req.query;
  if (!MODES.includes(mode) || !DIFFICULTIES.includes(difficulty))
    return res.status(400).json({ error: 'bad mode/difficulty' });
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  try {
    const { rows } = await pool.query(
      `SELECT name, value, wpm, accuracy FROM scores
       WHERE mode=$1 AND difficulty=$2 ORDER BY value DESC, created_at ASC LIMIT $3`,
      [mode, difficulty, limit],
    );
    const board = rows.map((r, i) => ({
      rank: i + 1,
      name: r.name,
      value: Number(r.value),
      wpm: r.wpm,
      accuracy: r.accuracy,
    }));
    const who = cleanName(name);
    const mine = who ? await rankOf(mode, difficulty, who) : null;
    res.json({ board, me: mine && { rank: mine.rank, value: mine.value } });
  } catch (err) {
    console.error('[api] board query failed', err);
    res.status(500).json({ error: 'db' });
  }
});

scores.post('/', rateLimit(10), async (req, res) => {
  const { mode, difficulty } = req.body ?? {};
  const rawName = req.body?.name;
  const name = cleanName(rawName);
  const key = typeof req.body?.key === 'string' ? req.body.key.slice(0, 64) : '';
  const value = Math.round(Number(req.body?.value));
  const claimedWpm = Math.round(Number(req.body?.wpm));
  const claimedAcc = Math.round(Number(req.body?.accuracy));
  if (containsBadWord(rawName)) return res.status(400).json({ error: 'bad word' });
  if (!name) return res.status(400).json({ error: 'bad name' });
  if (!key) return res.status(400).json({ error: 'bad key' });
  if (!MODES.includes(mode) || !DIFFICULTIES.includes(difficulty))
    return res.status(400).json({ error: 'bad mode/difficulty' });
  if (!Number.isFinite(value) || value <= 0 || value > MAX_VALUE) return res.status(400).json({ error: 'bad value' });
  if (!Number.isFinite(claimedWpm) || claimedWpm <= 0 || claimedWpm > MAX_WPM)
    return res.status(400).json({ error: 'bad wpm' });
  if (!Number.isFinite(claimedAcc) || claimedAcc < 1 || claimedAcc > 100)
    return res.status(400).json({ error: 'bad accuracy' });

  const check = validateRun(req.body?.timeline, claimedWpm, claimedAcc, TIMED_MS[difficulty]);
  if (check.error) return res.status(400).json({ error: check.error });
  const { wpm, accuracy } = check.computed;

  try {
    if (!(await claimName(name, key))) return res.status(409).json({ error: 'name taken' });
    // only overwrite the player's row if this run BEATS it; store server wpm/acc
    await pool.query(
      `INSERT INTO scores (name, mode, difficulty, value, wpm, accuracy) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (name, mode, difficulty) DO UPDATE
         SET value = EXCLUDED.value, wpm = EXCLUDED.wpm, accuracy = EXCLUDED.accuracy, created_at = now()
       WHERE EXCLUDED.value > scores.value`,
      [name, mode, difficulty, value, wpm, accuracy],
    );
    const mine = await rankOf(mode, difficulty, name);
    res.json({ rank: mine.rank, best: mine.value });
  } catch (err) {
    console.error('[api] submit failed', err);
    res.status(500).json({ error: 'db' });
  }
});
