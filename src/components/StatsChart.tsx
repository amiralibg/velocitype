import { useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

/**
 * A single-series trend line for the stats screen — WPM or accuracy across the
 * player's recent runs, plotted by run index. Same visual language as the
 * per-run ResultsChart (volt line, hairline grid, hover crosshair), but built
 * for x = run number rather than x = seconds.
 */

const VW = 660;
const VH = 170;
const PAD = { l: 38, r: 14, t: 12, b: 26 };
const W = VW - PAD.l - PAD.r;
const H = VH - PAD.t - PAD.b;

const VOLT = '#c8ff00';
const GRID = 'rgba(242, 242, 237, 0.12)';
const MUTED = '#6f6f68';

function niceMax(value: number): number {
  const step = value <= 50 ? 10 : value <= 120 ? 20 : 40;
  return Math.max(step, Math.ceil(value / step) * step);
}

export interface StatsPoint {
  /** Run label for hover, e.g. "Jul 20" or "#12". */
  label: string;
  value: number;
}

export default function StatsChart({ points, unit }: { points: StatsPoint[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return null;

  const yMax = niceMax(Math.max(...points.map((p) => p.value)));
  const lastI = points.length - 1;
  const x = (i: number) => PAD.l + (i / lastI) * W;
  const y = (value: number) => PAD.t + H - (value / yMax) * H;

  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${PAD.l},${PAD.t + H} ${line} ${PAD.l + W},${PAD.t + H}`;
  const last = points[lastI];

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * VW;
    const ratio = (vx - PAD.l) / W;
    const i = Math.round(ratio * lastI);
    setHover(i >= 0 && i <= lastI ? i : null);
  };

  const point = hover === null ? null : points[hover];
  const tipX = point ? Math.min(Math.max(x(hover!), PAD.l + 46), PAD.l + W - 46) : 0;

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${VW} ${VH}`}
        className="w-full touch-none"
        role="img"
        aria-label={`${unit} over ${points.length} runs, ending at ${last.value}${unit}.`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {/* Grid — three hairlines off the surface */}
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

        {/* Endpoint dot — the current value, worth naming */}
        <circle cx={x(lastI)} cy={y(last.value)} r={4} fill={VOLT} stroke="#0b0b0a" strokeWidth={2} />

        <text x={PAD.l} y={VH - 4} fill={MUTED} fontSize={11} fontFamily="var(--font-mono)">
          {points[0].label}
        </text>
        <text
          x={PAD.l + W}
          y={VH - 4}
          textAnchor="end"
          fill={MUTED}
          fontSize={11}
          fontFamily="var(--font-mono)"
        >
          {points[lastI].label}
        </text>

        {point && (
          <g pointerEvents="none">
            <line x1={x(hover!)} y1={PAD.t} x2={x(hover!)} y2={PAD.t + H} stroke={GRID} strokeWidth={1} />
            <circle cx={x(hover!)} cy={y(point.value)} r={4} fill={VOLT} stroke="#0b0b0a" strokeWidth={2} />
            <rect x={tipX - 46} y={PAD.t + 2} width={92} height={22} fill="#0b0b0a" stroke={GRID} />
            <text
              x={tipX}
              y={PAD.t + 17}
              textAnchor="middle"
              fill="#f2f2ed"
              fontSize={12}
              fontFamily="var(--font-mono)"
            >
              {point.label} · {point.value} {unit}
            </text>
          </g>
        )}
      </svg>
      <figcaption className="mt-2 font-mono text-[10px] uppercase tracking-[0.25em] text-mute">
        {unit} per run · last {points.length}
      </figcaption>
    </figure>
  );
}
