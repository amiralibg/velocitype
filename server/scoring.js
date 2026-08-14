/**
 * Score recompute + timeline plausibility — keep in sync with src/lib/scoring.ts.
 * The server never trusts the client's claimed wpm/accuracy; it derives them
 * from the keystroke timeline and rejects inhuman or empty runs.
 */

// Timed boards run on the medium word tier, so they carry medium's weight.
const DIFFICULTY_MULT = { easy: 1.0, medium: 1.3, hard: 1.6, t15: 1.3, t30: 1.3, t60: 1.3 };
const MODE_MULT = { classic: 1.0, race: 1.1, disappear: 1.1, boss: 1.15, code: 1.25 };

const MAX_WPM = 280;
const MIN_KEYS = 8;
const MAX_TIMELINE = 8000;

/**
 * @param {Array<{ t: number, ch: string, ok: boolean }>} timeline
 */
export function consistencyFactor(timeline) {
  if (!timeline || timeline.length < 4) return 1;
  const times = timeline.filter((k) => k.ok && k.ch !== '\b').map((k) => k.t);
  if (times.length < 4) return 1;
  const gaps = [];
  for (let i = 1; i < times.length; i++) gaps.push(times[i] - times[i - 1]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  if (mean <= 0) return 1;
  const variance = gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length;
  const cv = Math.sqrt(variance) / mean;
  return 1 - Math.min(0.5, Math.max(0, cv));
}

export function canonicalScore(mode, difficulty, wpm, accuracy, cf) {
  const acc = accuracy / 100;
  const dm = DIFFICULTY_MULT[difficulty] ?? 1;
  const mm = MODE_MULT[mode] ?? 1;
  return Math.round(wpm * acc ** 3 * (0.7 + 0.6 * cf) * dm * mm);
}

/**
 * Recompute wpm / accuracy / elapsed from a keystroke timeline.
 * Returns null when the timeline is unusable.
 *
 * @param {Array<{ t: number, ch: string, ok: boolean }>} timeline
 * @param {number} [windowMs] Fixed scoring window for timed runs. The run is
 *   scored over at least this long, so stopping early lowers WPM instead of
 *   inflating it. Omit for runs that end when the text does.
 */
export function recomputeFromTimeline(timeline, windowMs) {
  if (!Array.isArray(timeline) || timeline.length < MIN_KEYS || timeline.length > MAX_TIMELINE) {
    return null;
  }
  for (const k of timeline) {
    if (!k || typeof k.t !== 'number' || typeof k.ch !== 'string' || typeof k.ok !== 'boolean') return null;
    if (!Number.isFinite(k.t) || k.t < 0) return null;
  }
  // timestamps must be non-decreasing
  for (let i = 1; i < timeline.length; i++) {
    if (timeline[i].t < timeline[i - 1].t) return null;
  }

  let correct = 0;
  let total = 0;
  let correctChars = 0;
  for (const k of timeline) {
    if (k.ch === '\b') continue;
    total += 1;
    if (k.ok) {
      correct += 1;
      correctChars += 1;
    }
  }
  if (total < MIN_KEYS) return null;

  const lastKeyMs = timeline[timeline.length - 1].t;
  if (lastKeyMs < 1000) return null;
  // A timed run occupies its whole window even if the player stopped early.
  const elapsedMs = windowMs ? Math.max(lastKeyMs, windowMs) : lastKeyMs;

  const wpm = Math.round(correctChars / 5 / (elapsedMs / 60000));
  const accuracy = Math.round((correct / total) * 100);
  if (!Number.isFinite(wpm) || wpm <= 0 || wpm > MAX_WPM) return null;
  if (!Number.isFinite(accuracy) || accuracy < 1 || accuracy > 100) return null;

  // duration vs claimed speed: typing 100 chars at 200 WPM needs ~6s; reject
  // runs that are impossibly short for the recomputed WPM.
  const minMsForWpm = (correctChars / 5 / wpm) * 60000 * 0.45; // 55% slack
  if (elapsedMs < minMsForWpm) return null;

  // bots are too regular — CV of gaps near 0 is suspicious
  const cf = consistencyFactor(timeline);
  const times = timeline.filter((k) => k.ok && k.ch !== '\b').map((k) => k.t);
  if (times.length >= 12) {
    const gaps = [];
    for (let i = 1; i < times.length; i++) gaps.push(times[i] - times[i - 1]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const variance = gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
    if (cv < 0.02 && wpm > 80) return null; // machine-regular at speed
  }

  return { wpm, accuracy, elapsedMs, cf, correctChars, total };
}

/**
 * Soft check: client's claimed wpm/accuracy should land near the recompute.
 * Allows a little drift for rounding / last-key timing.
 */
export function claimsMatch(computed, claimedWpm, claimedAcc) {
  if (Math.abs(computed.wpm - claimedWpm) > Math.max(8, computed.wpm * 0.2)) return false;
  if (Math.abs(computed.accuracy - claimedAcc) > 8) return false;
  return true;
}

export { MAX_WPM };
