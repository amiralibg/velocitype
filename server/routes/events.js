import { Router } from 'express';
import { pool } from '../db.js';
import { rateLimit } from '../middleware.js';
import { DIFFICULTIES, MODES } from './scores.js';

/**
 * Analytics pings — fire-and-forget from the client (run started / finished).
 * Deliberately anonymous: no names, no ids, just what was played. `value`
 * carries the run's WPM on run_end. The admin stats aggregate these.
 */
const KINDS = ['run_start', 'run_end'];

export const events = Router();

events.post('/', rateLimit(60), async (req, res) => {
  const { kind, mode, difficulty } = req.body ?? {};
  const value = req.body?.value == null ? null : Math.round(Number(req.body.value));
  if (!KINDS.includes(kind)) return res.status(400).json({ error: 'bad kind' });
  try {
    await pool.query('INSERT INTO events (kind, mode, difficulty, value) VALUES ($1,$2,$3,$4)', [
      kind,
      MODES.includes(mode) ? mode : '',
      DIFFICULTIES.includes(difficulty) ? difficulty : '',
      Number.isFinite(value) ? value : null,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[api] event insert failed', err);
    res.status(500).json({ error: 'db' });
  }
});
