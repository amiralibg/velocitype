/**
 * Result share card — a 1200×630 PNG of a finished run.
 *
 * The game has no accounts and no sign-up funnel, so people posting their own
 * scores is the only way anyone new hears about it. Everything is drawn on a
 * canvas: no dependency, no server round-trip, and it works offline like the
 * rest of the game.
 */

const W = 1200;
const H = 630;

const COAL = '#0b0b0a';
const VOLT = '#c8ff00';
const INK = '#f2f2ed';
const MUTE = '#6f6f68';
const HAIRLINE = 'rgba(242, 242, 237, 0.12)';

const DISPLAY = "'Space Grotesk', system-ui, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, monospace";

export interface ShareCard {
  wpm: number;
  /** e.g. "Classic · 30s" or "Boss Fight · hard". */
  mode: string;
  /** Footer cells, laid out left to right. Two or three read best. */
  stats: { label: string; value: string }[];
}

async function render(card: ShareCard): Promise<Blob | null> {
  // Without this the first render falls back to a system font — the webfonts
  // are loaded from Google Fonts and may not have arrived yet.
  try {
    await document.fonts.ready;
  } catch {
    /* fall through with whatever is available */
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = COAL;
  ctx.fillRect(0, 0, W, H);

  // Wordmark
  ctx.fillStyle = MUTE;
  ctx.font = `500 22px ${MONO}`;
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = '6px';
  ctx.fillText('VELOCITYPE', 72, 96);
  ctx.letterSpacing = '0px';

  // Mode line
  ctx.fillStyle = INK;
  ctx.font = `600 34px ${DISPLAY}`;
  ctx.fillText(card.mode, 72, 176);

  // The number
  ctx.fillStyle = VOLT;
  ctx.font = `700 210px ${MONO}`;
  ctx.fillText(String(card.wpm), 66, 400);

  const wpmWidth = ctx.measureText(String(card.wpm)).width;
  ctx.fillStyle = MUTE;
  ctx.font = `500 26px ${MONO}`;
  ctx.letterSpacing = '8px';
  ctx.fillText('WPM', 78 + wpmWidth, 400);
  ctx.letterSpacing = '0px';

  // Divider
  ctx.strokeStyle = HAIRLINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(72, 468);
  ctx.lineTo(W - 72, 468);
  ctx.stroke();

  // Footer stats
  card.stats.slice(0, 3).forEach(({ label, value }, i) => {
    const x = 72 + i * 260;
    ctx.fillStyle = MUTE;
    ctx.font = `500 18px ${MONO}`;
    ctx.letterSpacing = '4px';
    ctx.fillText(label.toUpperCase(), x, 528);
    ctx.letterSpacing = '0px';
    ctx.fillStyle = INK;
    ctx.font = `700 44px ${MONO}`;
    ctx.fillText(value, x, 578);
  });

  ctx.fillStyle = MUTE;
  ctx.font = `500 22px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText('velocitype.xyz', W - 72, 578);
  ctx.textAlign = 'left';

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

export type ShareOutcome = 'shared' | 'downloaded' | 'failed';

/**
 * Share the card the best way this device allows: the native share sheet when
 * it supports files, otherwise a plain download. Never throws — the caller
 * shows the outcome and moves on.
 */
export async function shareResult(card: ShareCard): Promise<ShareOutcome> {
  let blob: Blob | null = null;
  try {
    blob = await render(card);
  } catch {
    return 'failed';
  }
  if (!blob) return 'failed';

  const file = new File([blob], `velocitype-${card.wpm}wpm.png`, { type: 'image/png' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `${card.wpm} WPM on Velocitype` });
      return 'shared';
    } catch (err) {
      // The user dismissing the sheet is not a failure — don't fall through to
      // a download they didn't ask for.
      if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
