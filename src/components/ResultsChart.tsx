import { useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { WpmPoint } from '../lib/analysis';

/**
 * Running WPM across a run, with the seconds you made mistakes marked along the
 * baseline.
 *
 * Deliberately one y-scale: errors are marked as ticks on the time axis rather
 * than plotted as a second series, because two scales on one plot invent a
 * correlation the data doesn't have. The line is cumulative, so its last point
 * is exactly the headline WPM above it.
 */

const VW = 660;
const VH = 170;
const PAD = { l: 38, r: 14, t: 12, b: 26 };
const W = VW - PAD.l - PAD.r;
const H = VH - PAD.t - PAD.b;

const VOLT = '#c8ff00';
const RED = '#f87171';
const GRID = 'rgba(242, 242, 237, 0.12)'; // matches .hairline
const MUTED = '#6f6f68';

function niceMax(value: number): number {
  const step = value <= 50 ? 10 : value <= 120 ? 20 : 40;
  return Math.max(step, Math.ceil(value / step) * step);
}

export default function ResultsChart({ series }: { series: WpmPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (series.length < 2) return null;

  const yMax = niceMax(Math.max(...series.map((p) => p.wpm)));
  const lastT = series[series.length - 1].t;
  const x = (t: number) => PAD.l + ((t - 1) / (lastT - 1)) * W;
  const y = (wpm: number) => PAD.t + H - (wpm / yMax) * H;

  const line = series.map((p) => `${x(p.t).toFixed(1)},${y(p.wpm).toFixed(1)}`).join(' ');
  const area = `${PAD.l},${PAD.t + H} ${line} ${PAD.l + W},${PAD.t + H}`;
  const errors = series.filter((p) => p.errors > 0);
  const last = series[series.length - 1];
  const totalErrors = errors.reduce((n, p) => n + p.errors, 0);

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * VW;
    const ratio = (vx - PAD.l) / W;
    const i = Math.round(ratio * (series.length - 1));
    setHover(i >= 0 && i < series.length ? i : null);
  };

  const point = hover === null ? null : series[hover];
  // Keep the tooltip inside the plot when hovering near either edge.
  const tipX = point ? Math.min(Math.max(x(point.t), PAD.l + 46), PAD.l + W - 46) : 0;

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${VW} ${VH}`}
        className="w-full touch-none"
        role="img"
        aria-label={`Running words per minute over ${lastT} seconds, ending at ${last.wpm} with ${totalErrors} errors.`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {/* Grid — solid hairlines, one step off the surface */}
        {[0, 0.5, 1].map((f) => {
          const gy = PAD.t + H - f * H;
          return (
            <g key={f}>
              <line x1={PAD.l} y1={gy} x2={PAD.l + W} y2={gy} stroke={GRID} strokeWidth={1} />
              <text
                x={PAD.l - 8}
                y={gy + 4}
                textAnchor="end"
                fill={MUTED}
                fontSize={11}
                fontFamily="var(--font-mono)"
              >
                {Math.round(f * yMax)}
              </text>
            </g>
          );
        })}

        <polygon points={area} fill={VOLT} opacity={0.1} />
        <polyline
          points={line}
          fill="none"
          stroke={VOLT}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Seconds containing a mistake, marked on the time axis */}
        {errors.map((p) => (
          <g key={p.t} transform={`translate(${x(p.t)}, ${PAD.t + H + 7})`}>
            <path d="M-4-4 L4 4 M4-4 L-4 4" stroke={RED} strokeWidth={1.5} strokeLinecap="round" />
          </g>
        ))}

        {/* Direct label on the endpoint — the one value worth naming */}
        <circle cx={x(last.t)} cy={y(last.wpm)} r={4} fill={VOLT} stroke="#0b0b0a" strokeWidth={2} />

        <text x={PAD.l} y={VH - 4} fill={MUTED} fontSize={11} fontFamily="var(--font-mono)">
          0s
        </text>
        <text
          x={PAD.l + W}
          y={VH - 4}
          textAnchor="end"
          fill={MUTED}
          fontSize={11}
          fontFamily="var(--font-mono)"
        >
          {lastT}s
        </text>

        {point && (
          <g pointerEvents="none">
            <line
              x1={x(point.t)}
              y1={PAD.t}
              x2={x(point.t)}
              y2={PAD.t + H}
              stroke={GRID}
              strokeWidth={1}
            />
            <circle cx={x(point.t)} cy={y(point.wpm)} r={4} fill={VOLT} stroke="#0b0b0a" strokeWidth={2} />
            <rect x={tipX - 46} y={PAD.t + 2} width={92} height={22} fill="#0b0b0a" stroke={GRID} />
            <text
              x={tipX}
              y={PAD.t + 17}
              textAnchor="middle"
              fill="#f2f2ed"
              fontSize={12}
              fontFamily="var(--font-mono)"
            >
              {point.t}s · {point.wpm} wpm
            </text>
          </g>
        )}
      </svg>
      <figcaption className="mt-2 flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.25em] text-mute">
        <span>running wpm</span>
        {totalErrors > 0 && (
          <span className="flex items-center gap-1.5">
            <span style={{ color: RED }} aria-hidden>
              ✕
            </span>
            errors
          </span>
        )}
      </figcaption>
    </figure>
  );
}
