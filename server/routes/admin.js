import { Router } from 'express';
import { pool } from '../db.js';
import { adminAuth } from '../middleware.js';
import { DIFFICULTIES, MODES, cleanName } from './scores.js';

/**
 * Admin surface (Bearer ADMIN_TOKEN): analytics rollups and board
 * moderation. The panel at /admin consumes exactly these.
 */
export const admin = Router();
admin.use(adminAuth);

admin.get('/stats', async (_req, res) => {
  try {
    const one = async (sql, params = []) => (await pool.query(sql, params)).rows;
    const [totals] = await one(`
      SELECT
        (SELECT COUNT(*) FROM scores)                                            AS entries,
        (SELECT COUNT(DISTINCT name) FROM scores)                                AS players,
        (SELECT COALESCE(ROUND(AVG(wpm)), 0) FROM scores)                        AS avg_wpm,
        (SELECT COUNT(*) FROM events WHERE kind='run_start')                     AS runs_all,
        (SELECT COUNT(*) FROM events WHERE kind='run_start'
           AND created_at > now() - interval '1 day')                            AS runs_24h,
        (SELECT COUNT(*) FROM events WHERE kind='run_start'
           AND created_at > now() - interval '7 days')                           AS runs_7d`);
    const byMode = await one(
      `SELECT mode, COUNT(*) AS runs FROM events WHERE kind='run_start' AND mode<>'' GROUP BY mode ORDER BY runs DESC`,
    );
    const byDifficulty = await one(
      `SELECT difficulty, COUNT(*) AS runs FROM events WHERE kind='run_start' AND difficulty<>'' GROUP BY difficulty ORDER BY runs DESC`,
    );
    const recent = await one(
      `SELECT name, mode, difficulty, value, wpm, accuracy, created_at FROM scores ORDER BY created_at DESC LIMIT 20`,
    );
    const daily = await one(
      `SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*) AS runs
       FROM events WHERE kind='run_start' AND created_at > now() - interval '14 days'
       GROUP BY 1 ORDER BY 1`,
    );
    res.json({ totals, byMode, byDifficulty, recent, daily });
  } catch (err) {
    console.error('[api] stats failed', err);
    res.status(500).json({ error: 'db' });
  }
});

/** Board browser with filters (mode/difficulty whitelisted, name = substring). */
admin.get('/scores', async (req, res) => {
  const { mode, difficulty, name } = req.query;
  const conds = [];
  const params = [];
  if (mode && MODES.includes(mode)) {
    params.push(mode);
    conds.push(`mode=$${params.length}`);
  }
  if (difficulty && DIFFICULTIES.includes(difficulty)) {
    params.push(difficulty);
    conds.push(`difficulty=$${params.length}`);
  }
  if (typeof name === 'string' && name.trim()) {
    params.push(`%${name.trim().slice(0, 16)}%`);
    conds.push(`name ILIKE $${params.length}`);
  }
  params.push(Math.min(200, Math.max(1, Number(req.query.limit) || 50)));
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT id, name, mode, difficulty, value, wpm, accuracy, created_at FROM scores ${where}
     ORDER BY created_at DESC LIMIT $${params.length}`,
    params,
  );
  res.json(rows);
});

/** Surgical moderation: drop one board entry by id. */
admin.delete('/scores/id/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'bad id' });
  const { rowCount } = await pool.query('DELETE FROM scores WHERE id=$1', [id]);
  res.json({ deleted: rowCount });
});

/** Moderation: drop a player's board entries (optionally one mode/difficulty). */
admin.delete('/scores/:name', async (req, res) => {
  const name = cleanName(req.params.name);
  if (!name) return res.status(400).json({ error: 'bad name' });
  const { mode, difficulty } = req.query;
  const conds = ['name=$1'];
  const params = [name];
  if (mode) {
    params.push(mode);
    conds.push(`mode=$${params.length}`);
  }
  if (difficulty) {
    params.push(difficulty);
    conds.push(`difficulty=$${params.length}`);
  }
  const { rowCount } = await pool.query(`DELETE FROM scores WHERE ${conds.join(' AND ')}`, params);
  // full delete (no mode/difficulty filter) also frees the claimed name
  if (!mode && !difficulty) await pool.query('DELETE FROM names WHERE name=$1', [name]);
  res.json({ deleted: rowCount });
});
