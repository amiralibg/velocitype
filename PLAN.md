# Velocitype — Gamification & Live-Service Plan

> Roadmap for turning Velocitype from a local-only typing arcade into a gamified
> game with accounts and a global leaderboard, backed by **our own backend**.
> This is a planning doc — nothing here is built yet.

## Where we are today

- 5 modes (`classic`, `race`, `boss`, `disappear`, `code`) × 3 difficulties (`easy`/`medium`/`hard`).
- Scores are **local-only**: `src/lib/storage.ts` keeps one `BestScore` per `mode:difficulty` in `localStorage`.
- Pure static frontend: React 19 + Vite, built to `dist/`, served by nginx in Docker. **No backend.**
- Live at velocitype.xyz.
- **Text is drawn from tiny hand-written pools** (`src/lib/words.ts`, `src/lib/code.ts`):
  ~18 sentences/difficulty for Classic/Disappear, 20 for Race, ~90 words/tier for Boss,
  3 snippets/lang/difficulty for Code. It repeats fast, and it can't support a fair
  *daily seed* (every player needs identical, deterministic text). Fixing this is a
  prerequisite, not a nice-to-have — it's Phase 0.

The work splits into two efforts, shipped in order:

- **Part A — Gamification** (mostly client-side; makes the game sticky).
- **Part B — Live service** (our own backend: accounts + global leaderboard).

Part B depends on a few of Part A's decisions (the score formula and run-result
shape), so design them together but build A first.

---

## Part A — Gamification

The point of gamification is to give a reason to play *the next* round. Today the
only hook is "beat your local best." Layer in these systems, in priority order.

### 0. Dictionary & text generation (foundation — do this first, with §1)

Two foundations must be locked before anything else: the **score formula** (§1)
and the **text generator**. Both are shared client↔server, so they ship as one
deterministic module.

**Model: word-list + seeded RNG** (Monkeytype/keybr style), replacing the fixed pools.

- **Corpus = bundled frequency wordlists**, shipped as static data in the repo
  (`src/data/` or a `shared/` package): English **1k / 5k / 10k** word lists map to
  `easy` / `medium` / `hard`. Public-domain frequency data; zero runtime deps; works
  offline; the server reads the *same files* so it can re-issue identical text.
- **One generator, one seed.** `generate(seed, opts) → string`. A seedable PRNG
  (mulberry32 / xoshiro — a few lines, no dep) draws N words from the corpus. Same
  seed ⇒ same text, on client and server. This single function powers:
  - normal rounds (seed = random),
  - the **daily challenge** (seed = hash of the date → everyone gets the same text),
  - **server-issued challenges** for anti-cheat (server picks the seed, stores it,
    client regenerates locally — the keystroke timeline is validated against it).
- **Per-mode corpus, not literally one dictionary** — modes have different feels:
  - **Boss / Race** — pure word-list draws (already word-shaped). Boss keeps its
    HP→length scaling by biasing word length from the corpus.
  - **Classic / Disappear** — default to word-list runs; keep the curated sentences
    as an optional **"quotes" flavor** (punctuation + capitals, different muscle).
  - **Code** — its own snippet corpus (can't be a wordlist). Expand `src/lib/code.ts`
    well beyond 3/lang/difficulty; same seeded-pick interface so daily seed works here too.
- **Options the generator takes:** length (word/char count), punctuation on/off,
  numbers on/off, difficulty→list. These double as future round modifiers.

> Lock the generator's signature and the corpus format in Phase 0. Everything
> (daily seed, anti-cheat, leaderboard fairness) assumes client and server produce
> byte-identical text from the same seed.

### 1. Canonical scoring model (foundation — do this first)

The current per-mode `score` is opaque and not comparable across modes. Define a
single canonical formula so leaderboards and XP mean something.

**Concrete v1 (a starting point, not gospel — tune from real runs):**

```
accuracy_factor   = accuracy^3            # cubic: punishes sloppy speed hard
consistency_factor = 1 - clamp(stdev_wpm / mean_wpm, 0, 0.5)   # 0.5..1.0
score = wpm
      * accuracy_factor
      * (0.7 + 0.6 * consistency_factor)   # consistency swings score ±~30%
      * difficulty_mult                    # easy 1.0, medium 1.3, hard 1.6
      * mode_mult                          # classic 1.0, race/disappear 1.1, boss 1.15, code 1.25
```

- The cubic `accuracy^3` makes 120 WPM @ 80% (≈61) lose to 95 WPM @ 99% (≈91) — by design.
- **consistency** = std-dev of per-word WPM; a strong, hard-to-fake skill signal.
- `difficulty_mult` / `mode_mult` are the only "magic numbers" — keep them in one table
  so they can be retuned without touching the formula.
- Store raw `wpm` / `accuracy` / `stdev_wpm` too; `score` is *derived*, never trusted from
  the client (the server recomputes it — see B4).

This formula and the run-result schema must be locked before the backend exists,
because the leaderboard stores exactly this shape. Client and server must agree —
so it lives in the same shared module as the text generator (§0).

### 2. Progression (XP + levels)

- Award XP per completed run, scaled by `score` (not just completion — quality matters).
- Levels unlock cosmetics: themes, sound packs, code languages, boss skins.
- Unlocks are the cheapest, strongest retention lever.

### 3. Achievements / badges

- Concrete, discoverable goals: "100 WPM in Classic", "99% accuracy in Code",
  "win Boss on hard", "7-day streak", "type 100k characters total".
- Stored as a set of earned IDs.

### 4. Streaks & daily challenge

- **Daily seed**: `seed = hash(YYYY-MM-DD)` → fed to the §0 generator → everyone gets
  byte-identical text for the day → fair daily leaderboard + a reason to return.
  (This is *why* §0's generator must be deterministic and shared.)
- Track a daily streak — the single biggest driver of habitual return.

### 5. Personal stats / history

- Rolling history of the last N runs, progress graph, all-time bests, per-mode averages.
- Turns "one score" into a felt sense of improvement over time.

### 6. Juice (feedback)

- Build on existing `src/lib/sfx.ts`. Add: combo counter on clean streaks, a
  celebration on a new PB, near-miss messaging ("2 WPM off your best").
- Small, high-impact.

---

## Part B — Live service (our own backend)

The hard part of a typing leaderboard is **not** storage — it's **anti-cheat**.
A web typing game is fully client-trusted; a naive `POST /score {wpm: 9999}` board
gets ruined in a day. Design for that from line one.

> **Scope check:** the stack below (Postgres + Redis + materialized views + magic-link
> + OAuth) is the *destination*, not the launch. For a board that doesn't exist yet,
> start with **Postgres only** — sorted-set leaderboard reads are fine as indexed
> `ORDER BY score` queries until they measurably hurt; add Redis then. Same for OAuth:
> ship guest names + one auth method first. Don't stand up four services to validate
> the idea. Each piece below notes when it actually earns its place.

### B1. Identity / sign-in — a ladder

Support both tiers:

1. **Guest name** — type a display name, stored locally, attached to submissions.
   Zero friction, but unprotected (anyone can claim a name).
2. **Real auth** — owns the name, enables cross-device, prevents impersonation.

Signed-in users get a **verified** badge and own their name. Guests can still post,
but to a separate/un-verified board.

### B2. Backend stack (build our own)

Self-hosted API alongside the existing nginx/Docker deploy.

- **Runtime / framework:** Node + TypeScript with **Hono** or **Fastify** (small,
  fast, good TS ergonomics). Shares types with the frontend via a `shared/` package
  or workspace so the score formula lives in one place.
- **Database:** **PostgreSQL**. Access via a typed query layer (Drizzle or Kysely)
  — no heavyweight ORM needed.
- **Auth (our own):**
  - **Magic-link email** as the primary low-friction method (issue signed,
    short-lived tokens; verify; mint a session JWT).
  - Optionally **OAuth** (Google/GitHub) via a library like `arctic` / `lucia`-style
    flow so we hold the tokens, not a BaaS.
  - Sessions as httpOnly cookies (or JWT + refresh). Hash nothing the user typed;
    store only auth identifiers.
- **Caching / rate-limit / leaderboard reads:** **Redis** for rate-limiting and
  hot leaderboard queries (sorted sets are a natural fit for ranked boards).
- **Deploy:** extend the current Docker setup — add an `api` service and a
  `postgres` service (+ `redis`) via docker-compose; nginx reverse-proxies `/api`
  to the backend and continues serving the static `dist/`.

### B3. Data model (sketch)

```
users        id, auth_provider, email (nullable), display_name (unique, verified),
             created_at, xp, level
sessions     id, user_id, token_hash, expires_at        # our own session store
runs         id, user_id (nullable for guest), mode, difficulty, wpm, accuracy,
             consistency, score, daily_seed (nullable), keystroke_hash,
             client_version, validated (bool), created_at
challenges   id, user_id (nullable), text, daily_seed (nullable), issued_at,
             expires_at, consumed (bool)                 # server-issued text
achievements user_id, achievement_id, earned_at
```

Leaderboards are queries/materialized views:
- **Global per `mode:difficulty`**: best `score` per user.
- **Daily**: best `score` per user keyed by `daily_seed`.
- Optionally mirror hot boards into Redis sorted sets for fast reads.

### B4. Anti-cheat (the part that actually matters)

Can't be bulletproof on a web client — make it annoying enough that the board stays
credible:

- **Server issues the text.** A run must reference a real `challenges` row, issued
  recently, not yet consumed. No free-floating score submissions.
- **Submit the keystroke timeline**, not just the final number. Server recomputes
  WPM / accuracy / consistency from timestamps and **ignores the client's claimed
  score**.
- **Human-ness checks** on the timeline: inter-key variance (bots are too regular),
  plausibility gates (reject WPM > ~250, accuracy/keystroke mismatches, runs too
  short for the claimed speed).
- **Rate-limit** per user / IP (Redis).
- **Two boards:** *verified* (signed-in) vs *all*. Even if guests are gameable, the
  verified board stays meaningful.
- Mark suspicious runs `validated = false` and **hide** rather than hard-delete —
  easier to tune later.

> **Capture the keystroke timeline client-side from the very start** (Phase 0),
> even before a server exists to receive it. You can't backfill data you didn't collect.

### B5. Frontend changes

- "Sign in / set name" surface (extend `src/components/MainMenu.tsx`).
- A leaderboard screen: global, per-mode, daily (friends later).
- `src/lib/storage.ts` becomes a **local cache + sync layer**: still works offline,
  queues submissions, reconciles with the server. Local bests remain the offline
  fallback so the game is never *unplayable* without network.
- Show **"your global rank"** on `src/components/ResultsScreen.tsx` after each run —
  this is the payoff moment.

---

## Phasing

- **Phase 0 — Foundations lock-in.** Three things, all client-side, all shared-with-future-server:
  (1) the **text generator** + bundled corpus (§0), (2) the **score formula** + run-result
  shape (§1), (3) start **capturing the keystroke timeline**. Smallest change, unblocks everything.
  Ship the generator behind the existing `randomSentence`/`bossWord`/`randomSnippet` call sites
  so modes don't need rewriting — just swap their text source.
- **Phase 1 — Gamification, client-only.** XP/levels, achievements, daily challenge,
  stats history, juice. All in `localStorage`, zero backend. Most of the retention gain lives here.
- **Phase 2 — Backend + global leaderboard.** Stand up our API + Postgres (+ Redis),
  server-issued challenges, guest-name submissions, global + per-mode + daily boards,
  server-side recompute/validation, rank-on-results. *No login required yet.*
- **Phase 3 — Real accounts.** Magic-link (+ optional OAuth), verified names,
  cross-device sync, verified leaderboard, cloud-synced XP/achievements.
- **Phase 4 — Social.** Friends, share cards, head-to-head, seasons/resets.

---

## Open decisions (resolve before Phase 2)

- Auth method priority: magic-link first, or OAuth (Google/GitHub) first?
- Can guests post to the **global** board, or only signed-in users (guests local-only)?
- Anti-cheat strictness at launch: loose-but-logging vs full timeline validation from day one?
- Hosting for Postgres/Redis: same box as the app, managed instance, or separate VPS?
