import pg from 'pg';

/**
 * Database layer — one pool, schema init (idempotent, retried while the db
 * container starts), shared by the routes.
 *
 * Tables:
 *   scores        one row per (name, mode, difficulty); the board.
 *   daily_scores  one row per (name, day); the dated daily-challenge board.
 *   names         claim-on-first-use name ownership (see routes/scores.js).
 *   events        lightweight analytics pings (run_start / run_end).
 */
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://velocitype:velocitype@localhost:5432/velocitype';

export const pool = new pg.Pool({ connectionString: DATABASE_URL });

// an idle client dropping (db restart, failover) must not crash the process —
// the pool replaces it on the next query
pool.on('error', (err) => console.error('[api] idle pg client error:', err.message));

export async function initDb() {
  for (let i = 0; ; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS scores (
          id BIGSERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          mode TEXT NOT NULL,
          difficulty TEXT NOT NULL,
          value BIGINT NOT NULL,
          wpm INT NOT NULL DEFAULT 0,
          accuracy INT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (name, mode, difficulty)
        )`);
      await pool.query('CREATE INDEX IF NOT EXISTS scores_board ON scores (mode, difficulty, value)');
      await pool.query(`
        CREATE TABLE IF NOT EXISTS names (
          name TEXT PRIMARY KEY,
          owner_key TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS events (
          id BIGSERIAL PRIMARY KEY,
          kind TEXT NOT NULL,
          mode TEXT NOT NULL DEFAULT '',
          difficulty TEXT NOT NULL DEFAULT '',
          value BIGINT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      await pool.query('CREATE INDEX IF NOT EXISTS events_time ON events (created_at)');
      await pool.query(`
        CREATE TABLE IF NOT EXISTS daily_scores (
          id BIGSERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          day TEXT NOT NULL,
          value BIGINT NOT NULL,
          wpm INT NOT NULL DEFAULT 0,
          accuracy INT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (name, day)
        )`);
      await pool.query('CREATE INDEX IF NOT EXISTS daily_scores_board ON daily_scores (day, value)');
      return;
    } catch (err) {
      // auth/missing-db errors never heal on retry — fail loud with a hint
      if (err.code === '28000' || err.code === '28P01' || err.code === '3D000') {
        console.error(
          `[api] postgres refused the login: ${err.message}\n` +
            `      url: ${DATABASE_URL.replace(/:[^:@/]+@/, ':…@')}\n` +
            `      local postgres? create the role + db once:\n` +
            `        psql -d postgres -c "CREATE ROLE velocitype LOGIN PASSWORD 'velocitype'"\n` +
            `        psql -d postgres -c "CREATE DATABASE velocitype OWNER velocitype"\n` +
            `      or point DATABASE_URL at an existing db.`,
        );
        throw err;
      }
      if (i >= 30) throw err;
      console.log(`[api] waiting for postgres… (${err.message})`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}
