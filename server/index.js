import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initDb } from './db.js';
import { cors } from './middleware.js';
import { admin } from './routes/admin.js';
import { events } from './routes/events.js';
import { scores } from './routes/scores.js';

/**
 * VELOCITYPE API — bootstrap only; the actual behavior lives in routes/:
 *
 *   /api/scores        the leaderboard (GET board, POST run)
 *   /api/events        anonymous analytics pings
 *   /api/admin/*       stats + moderation (Bearer ADMIN_TOKEN)
 *   /admin             the one-file admin panel
 *   /api/health        liveness
 */
const PORT = Number(process.env.PORT ?? 3000);
const adminHtml = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'admin.html'), 'utf8');

const app = express();
app.use(express.json({ limit: '512kb' }));
app.use(cors);

// /health is what the Dockerfile HEALTHCHECK and Dokploy probe hit;
// /api/health is the same thing reachable through the public prefix.
app.get(['/health', '/api/health'], (_req, res) => res.json({ ok: true }));
app.use('/api/scores', scores);
app.use('/api/events', events);
app.use('/api/admin', admin);
app.get('/admin', (_req, res) => res.type('html').send(adminHtml));

await initDb();
app.listen(PORT, () => console.log(`[api] velocitype api on :${PORT}`));
