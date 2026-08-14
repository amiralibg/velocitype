# Velocitype — Gamification & Live-Service Plan

> Roadmap for turning Velocitype from a local-only typing arcade into a gamified
> game with accounts and a global leaderboard, backed by **our own backend**.

## Where we are today (updated)

Shipped:

- **Phase 0 foundations** — seeded word generator (`src/lib/generate.ts` + frequency corpus),
  canonical score formula (XP), keystroke timeline capture in `TypingEngine`.
- **Phase 1 (partial)** — local XP/levels, **daily challenge** (Classic @ medium, UTC date seed),
  **streaks**, **achievements v1**, PB / near-miss juice on results.
- **Phase 2 (MVP)** — Express + Postgres API, guest name claim-on-first-use, global per-mode
  boards, **daily board** (`daily_scores`), rank-on-results, admin panel.
  Submissions require a **keystroke timeline**; server recomputes WPM/accuracy and rejects
  empty, mismatched, or machine-regular runs.
- **Safari / WebGL** — `GLGuard` probe → iOS LOD + tuned GL props → context-loss retry /
  restored remount → 2D lite fallback. GLB models live in `public/models/`.

Still open (not built):

- Real accounts (magic-link / OAuth), verified names, cloud-synced XP
- Server-issued challenge tokens (text issued by API)
- Canonical score as the global board metric (today boards still use per-mode scores;
  daily uses Classic WPM×acc from server recompute)
- Redis rate-limit / sorted-set caching
- Friends leaderboard, seasons, cosmetic unlocks

---

## Part A — Gamification

### 0. Dictionary & text generation — DONE

Seeded `generate(seed, opts)` + bundled wordlist. Daily seed = UTC `YYYY-MM-DD`.

### 1. Canonical scoring model — DONE (XP); board migration later

`canonicalScore()` powers XP. Global boards still store each mode's gameplay score so
existing ranks stay valid. A future migration can add `canonical_value` or switch boards.

### 2. Progression (XP + levels) — DONE (local)

### 3. Achievements / badges — DONE (v1, local)

Century, Yeti Slayer, Clean Compile, Week Warrior, Day One.

### 4. Streaks & daily challenge — DONE

Menu CTA → Classic medium with date seed; daily board API; local streak counter.

### 5. Personal stats / history — DONE

Stats screen (menu → stats): level/XP/runs headline, WPM + accuracy trend
charts across recent runs, per-board-axis personal bests, weakest keys, recent
run history, and the full achievement list.

### 6. Juice — DONE (light)

PB fanfare, near-miss copy, achievement ping.

---

## Part B — Live service

### B1. Identity — guest names DONE; real auth NOT BUILT

### B2. Backend — Express + Postgres DONE (not Hono/Fastify; fine for MVP)

### B3. Data model — scores + names + events + daily_scores DONE

### B4. Anti-cheat — timeline POST + server recompute DONE (plausibility);

Server-issued challenges still future work.

### B5. Frontend — board + results rank + daily DONE

---

## Phasing (remaining)

- **Phase 3 — Real accounts.** Magic-link (+ optional OAuth), verified names,
  cross-device sync, verified leaderboard, cloud-synced XP/achievements.
- **Phase 4 — Social.** Friends, share cards, head-to-head, seasons/resets.
- **Optional harden:** server-issued seeds, canonical board column, Redis, stats graphs.

## Open decisions (before Phase 3)

- Auth method priority: magic-link first, or OAuth (Google/GitHub) first?
- Can guests stay on the global board once verified users exist?
- Hosting for any Redis: same box or separate?
