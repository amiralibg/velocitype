import { Component, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/**
 * iOS Safari is the one platform where WebGL routinely dies: hard memory
 * ceilings, "context lost" regressions (18.7.x), and GPU-process kills. The
 * 3D scenes are decoration — every HUD element is HTML — so instead of a
 * black screen the guard degrades to a 2D fallback and the mode stays
 * playable.
 */

export const IS_IOS =
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    // iPadOS 13+ masquerades as macOS but has touch
    (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1));

/** Desktop Safari (not iOS) — full quality, but still benefits from restore handling. */
export const IS_SAFARI =
  typeof navigator !== 'undefined' &&
  /Safari/.test(navigator.userAgent) &&
  !/Chrome|Chromium|Edg|OPR|Firefox/.test(navigator.userAgent);

/** three r163+ is WebGL2-only; probe once so we never mount a doomed Canvas. */
let webgl2Ok: boolean | null = null;
export function canRender3D(): boolean {
  if (webgl2Ok !== null) return webgl2Ok;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    webgl2Ok = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // free the probe context
  } catch {
    webgl2Ok = false;
  }
  return webgl2Ok;
}

/**
 * Canvas props tuned down on iOS: half the pixels, no MSAA, default power
 * preference (high-performance can be flaky on mobile Safari).
 */
export const GL_PROPS = {
  dpr: (IS_IOS ? [1, 1.25] : [1, 2]) as [number, number],
  gl: {
    antialias: !IS_IOS,
    // iOS: 'default' is more stable than high-performance under memory pressure
    powerPreference: (IS_IOS ? 'default' : 'high-performance') as WebGLPowerPreference,
  },
};

/** Scene density multipliers — cut geometry on iOS before the Canvas mounts. */
export const LOD = {
  buildings: IS_IOS ? 22 : 52,
  streaks: IS_IOS ? 6 : 14,
  trees: IS_IOS ? 12 : 26,
  fireflies: IS_IOS ? 28 : 70,
  skipFillLight: IS_IOS,
  skipDust: IS_IOS,
};

class Boundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('[3d] scene crashed, dropping to 2D fallback:', err);
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Wrap a <Canvas> scene. If WebGL2 is unavailable, the scene throws (model
 * fetch/parse, renderer init), or the context is lost twice, it swaps in
 * `fallback` for good. A single context loss gets one silent retry by
 * remounting the Canvas (fresh context; drei re-serves models from cache).
 * A `webglcontextrestored` event also remounts once if we haven't given up.
 */
export function GLGuard({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const [use3d, setUse3d] = useState(() => canRender3D());
  const [generation, setGeneration] = useState(0);
  const losses = useRef(0);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el || !use3d) return;
    const onLost = (e: Event) => {
      e.preventDefault(); // tell the browser we handle recovery
      losses.current += 1;
      if (losses.current > 1) setUse3d(false);
      else setGeneration((g) => g + 1);
    };
    const onRestored = () => {
      // browser recovered the context — remount R3F onto the fresh GL state
      if (losses.current <= 1) setGeneration((g) => g + 1);
    };
    // capture phase: these fire on the canvas element itself
    el.addEventListener('webglcontextlost', onLost, true);
    el.addEventListener('webglcontextrestored', onRestored, true);
    return () => {
      el.removeEventListener('webglcontextlost', onLost, true);
      el.removeEventListener('webglcontextrestored', onRestored, true);
    };
  }, [use3d]);

  if (!use3d) return <>{fallback}</>;
  return (
    <div ref={host} className="h-full w-full">
      <Boundary key={generation} onFail={() => setUse3d(false)}>
        {children}
      </Boundary>
    </div>
  );
}
