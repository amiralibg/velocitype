/**
 * Daily challenge helpers. Same UTC date → same seed → same Classic text for
 * every player, which is what makes the daily board fair.
 */

/** Today's date key in UTC (YYYY-MM-DD). */
export function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/** Seed passed to `generate()` / `classicParagraph()` for today's challenge. */
export function dailySeed(d = new Date()): string {
  return todayKey(d);
}

/** Yesterday's key — used to decide whether a streak continues. */
export function yesterdayKey(d = new Date()): string {
  return todayKey(new Date(d.getTime() - 86_400_000));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Human label for a UTC day key — e.g. `Jul 20`. */
export function formatDayLabel(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  const month = MONTHS[Number(m[2]) - 1];
  const date = Number(m[3]);
  return month ? `${month} ${date}` : day;
}
