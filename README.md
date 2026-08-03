<div align="center">

<img src="public/favicon.svg" width="88" height="88" alt="Velocitype logo" />

# Velocitype

**Type at the speed of light.**

A typing arcade with five distinct game modes. Five games. One keyboard.
How fast are you *really*?

</div>

---

## Overview

Velocitype turns the classic typing test into an arcade. Every mode measures the
same two things — **speed (WPM)** and **accuracy** — but wraps them in a different
challenge, from a calm 3D night drive to a rage-fueled boss fight. Personal bests
and XP live in the browser; a **global leaderboard** and **daily challenge** board
live on the API when it's reachable.

## Modes

| # | Mode | What it is |
|---|------|-----------|
| 01 | **Classic** | The timeless test — pure speed, pure accuracy. |
| 02 | **Night Drive** | Your typing is the throttle. Stop typing and the engine dies. A 3D drive through the dark. |
| 03 | **Boss Fight** | A yeti in the woods — out-type its rising rage before it overwhelms you. |
| 04 | **Ghost Text** | The sentence turns to dust as you go — finish it from memory. |
| 05 | **Code** | Real snippets with real syntax. Choose from **JavaScript**, **Python**, **Go**, or **CSS**. |

Each mode runs at one of three difficulties — **easy**, **medium**, or **hard**.
The **daily challenge** is Classic @ medium with a shared UTC date seed so everyone
types the same text and competes on one daily board.

## Tech stack

- **[React 19](https://react.dev/)** + **[TypeScript](https://www.typescriptlang.org/)**
- **[Vite 6](https://vite.dev/)** for dev server and bundling
- **[Tailwind CSS 4](https://tailwindcss.com/)** for styling
- **[Three.js](https://threejs.org/)** via **[@react-three/fiber](https://github.com/pmndrs/react-three-fiber)** and **[@react-three/drei](https://github.com/pmndrs/drei)** for the 3D modes (Night Drive, Boss Fight)
- **localStorage** for personal bests, XP, streaks, and achievements — the game is fully playable offline
- **Express 5 + PostgreSQL** (`server/`) for the global + daily leaderboards, analytics, and admin panel

On devices where WebGL is unavailable or keeps dying (iOS Safari), the 3D modes
drop to a 2D **lite mode** instead of a black screen — same physics, same HUD,
reduced scenery. iOS also runs a lower scene LOD (fewer buildings/trees/particles)
before the Canvas mounts.

## Live service

- **Global leaderboard** per `mode:difficulty` — best score per player, with WPM
  and accuracy. Names are honor-system with **claim-on-first-use**: the first
  device to post under a name owns it (no accounts, no sign-up).
- **Daily leaderboard** — one board per UTC day for the daily Classic challenge.
- A run only reaches the board if it **beats** your previous best, includes a
  **keystroke timeline**, and passes server-side recompute / plausibility gates
  (WPM ≤ 280, stats must match the timeline, inhumanly regular timings rejected).
- **Anonymous analytics** pings (`run_start` / `run_end`) — no names, no ids.
- **Admin panel** at `/admin` on the API (Bearer `ADMIN_TOKEN`): totals, average
  WPM, runs per day, runs by mode/difficulty, board browser, and moderation
  (delete entries, free claimed names).

## Getting started

Requires [Node.js](https://nodejs.org/) 18+.

```bash
# install dependencies
npm install

# start the dev server (http://localhost:5173)
npm run dev

# type-check and build for production into dist/
npm run build

# preview the production build locally
npm run preview
```

### Leaderboard API (optional in dev)

The game works without it; the leaderboard UI just shows "offline". To run it:

```bash
# one-time: local postgres role + db
psql -d postgres -c "CREATE ROLE velocitype LOGIN PASSWORD 'velocitype'"
psql -d postgres -c "CREATE DATABASE velocitype OWNER velocitype"

cd server
npm install
ADMIN_TOKEN=devtoken npm run dev   # api on :3000; vite proxies /api to it
```

## Project structure

```
.
├── index.html               # entry HTML + SEO/social meta
├── public/
│   ├── favicon.svg          # app icon + generated PNG variants
│   ├── og.png               # social share image
│   ├── site.webmanifest     # PWA manifest
│   └── models/              # .glb assets (car, pines, yeti)
├── server/                  # leaderboard API (Express 5 + pg, own Dockerfile)
│   ├── index.js             # bootstrap; behavior lives in routes/
│   ├── db.js                # pool + idempotent schema init
│   ├── routes/              # scores, events, admin
│   └── admin.html           # one-file admin panel, served at /admin
└── src/
    ├── App.tsx              # screen routing: menu → playing → results → board
    ├── components/
    │   ├── MainMenu.tsx     # mode index + daily CTA + difficulty/sound/leaderboard
    │   ├── Game.tsx         # active-mode host + browser-back trap
    │   ├── ResultsScreen.tsx    # stats + name claim + global/daily rank + juice
    │   ├── LeaderboardScreen.tsx # global + daily tabs
    │   ├── BackButton.tsx   # 44px tap target on mobile
    │   ├── modes/           # one component per game mode
    │   ├── three/           # 3D scenes (RaceTrack, BossScene) + lite fallbacks
    │   └── typing/          # shared typing engine + text display
    └── lib/
        ├── words.ts         # word lists
        ├── code.ts          # code snippets per language
        ├── generate.ts      # seeded text generator
        ├── daily.ts         # UTC date keys for the daily challenge
        ├── achievements.ts  # achievement defs + evaluate
        ├── scoring.ts       # WPM / accuracy / canonical score math
        ├── storage.ts       # bests + XP + streaks + achievements (localStorage)
        ├── api.ts           # leaderboard client (degrades silently offline)
        ├── webgl.tsx        # GLGuard: WebGL probe, iOS LOD, lite mode
        ├── sfx.ts           # sound effects
        └── types.ts         # shared types
```

## Scoring

- **WPM** is net words per minute from correctly typed characters (the standard
  5 characters = 1 word).
- **Accuracy** is correct keystrokes over total keystrokes.
- A single per-mode **score** drives the global leaderboard; a result only overwrites
  the stored best when it beats it, keyed by `mode:difficulty`.
- The **daily** board stores Classic-style `round(wpm × accuracy/100)` recomputed
  on the server from the keystroke timeline.

## Deployment (Dokploy, separate services — no compose)

Three services, so the database stays reachable from DBeaver:

1. **Database** — Dokploy *Database* → PostgreSQL, user/db `velocitype`. Enable the
   **external port** (e.g. 5433) to connect DBeaver to `vps-ip:5433`.
2. **API** — Dokploy *Application* → this repo, build path `server/`. Env:
   `DATABASE_URL=postgres://velocitype:PASSWORD@<internal-db-host>:5432/velocitype`,
   `ADMIN_TOKEN=<long random>`, `CORS_ORIGIN=https://velocitype.xyz`.
   Domain: `api.velocitype.xyz` → port 3000. Admin at `/admin`.
3. **Web** — Dokploy *Application* → repo root Dockerfile (nginx static).
   Domain: `velocitype.xyz` → port 80. The build bakes the API URL from
   `.env.production` — change it there if the API domain differs.

Ship `public/models/*.glb` (car, yeti, pines) with the web build — without them
the 3D modes fall back to lite via `GLGuard`.

## Notes

- Works with a physical keyboard or a mobile soft keyboard (tap to type).
- Personal bests, XP, streaks, and achievements live in local storage; the API
  keeps claimed names and best runs for global + daily boards.
- Live at **[velocitype.xyz](https://velocitype.xyz/)**.

## License

This project is private. All rights reserved.
