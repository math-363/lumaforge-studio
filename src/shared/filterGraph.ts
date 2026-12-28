import type { ComputedFilterParams, CurveControlPoints } from './types';

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

/**
 * Formats a floating point value for FFmpeg filter expressions with zero scientific notation
 * and no negative zero artifacts ("-0.0000").
 */
export function formatFilterNum(value: number, decimals = 4): string {
  const safe = Number.isFinite(value) ? value : 0;
  const fixed = safe.toFixed(decimals);
  const cleaned = fixed.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  return cleaned === '-0' || cleaned === '' ? '0' : cleaned;
}

export function sanitizeCurves(curves: CurveControlPoints): CurveControlPoints {
  const y0 = clamp(curves.y0, 0, 0.25);
  const y25 = clamp(Math.max(y0 + 0.01, curves.y25), 0, 0.65);
  const y50 = clamp(Math.max(y25 + 0.01, curves.y50), 0.15, 0.85);
  const y75 = clamp(Math.max(y50 + 0.01, curves.y75), 0.35, 0.99);
  const y1 = clamp(Math.max(y75 + 0.005, curves.y1), 0.75, 1);
  return { y0, y25, y50, y75, y1 };
}

function isCurvesIdentity(c: CurveControlPoints): boolean {
  const eps = 0.003;
  return (
    Math.abs(c.y0 - 0) < eps &&
    Math.abs(c.y25 - 0.25) < eps &&
    Math.abs(c.y50 - 0.5) < eps &&
    Math.abs(c.y75 - 0.75) < eps &&
    Math.abs(c.y1 - 1) < eps
  );
}

export interface BuildFilterChainOptions {
  ensureEvenDimensions?: boolean;
  maxWidth?: number;
}

/**
 * Assembles a syntax-safe FFmpeg filtergraph minimizing YUV <-> RGB conversions:
 * Scale -> format=yuv420p -> hqdn3d -> eq -> [curves -> colorbalance -> vibrance] ->
 * format=yuv420p (only when needed) -> unsharp (clarity) -> cas (sharpness).
 */
export function buildFfmpegFilterChain(
  params: ComputedFilterParams,
  options: BuildFilterChainOptions = {},
): string {
  const stages: string[] = [];

  if (options.maxWidth && options.maxWidth > 0) {
    const maxW = Math.round(options.maxWidth);
    stages.push(`scale='min(${maxW},iw)':-2:flags=lanczos`);
  } else if (options.ensureEvenDimensions) {
    stages.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  const hasDenoise =
    params.denoise.lumaSpatial > 0.05 ||
    params.denoise.chromaSpatial > 0.05 ||
    params.denoise.lumaTemporal > 0.05 ||
    params.denoise.chromaTemporal > 0.05;

  const hasEq =
    Math.abs(params.eq.brightness) > 0.002 ||
    Math.abs(params.eq.contrast - 1) > 0.004 ||
    Math.abs(params.eq.gamma - 1) > 0.004 ||
    Math.abs(params.eq.saturation - 1) > 0.004;

  const safeCurves = sanitizeCurves(params.curves);
  const hasCurves = !isCurvesIdentity(safeCurves);

  const hasBalance =
    Math.abs(params.colorbalance.rm) > 0.002 ||
    Math.abs(params.colorbalance.gm) > 0.002 ||
    Math.abs(params.colorbalance.bm) > 0.002 ||
    Math.abs(params.colorbalance.rh) > 0.002 ||
    Math.abs(params.colorbalance.gh) > 0.002 ||
    Math.abs(params.colorbalance.bh) > 0.002;

  const hasVibrance = Math.abs(params.vibrance) > 0.004;
  const hasRgbStage = hasCurves || hasBalance || hasVibrance;

  const hasClarity = Math.abs(params.clarity) > 0.01;
  const hasSharpness = params.sharpness > 0.01;
  const hasPostYuvStage = hasClarity || hasSharpness;

  if (!hasDenoise && !hasEq && !hasRgbStage && !hasPostYuvStage) {
    return stages.join(',');
  }

  // Ensure planar YUV420P entry for consistent processing across PNG previews and arbitrary inputs
  stages.push('format=yuv420p');

  if (hasDenoise) {
    const ls = formatFilterNum(clamp(params.denoise.lumaSpatial, 0, 6), 2);
    const cs = formatFilterNum(clamp(params.denoise.chromaSpatial, 0, 5), 2);
    const lt = formatFilterNum(clamp(params.denoise.lumaTemporal, 0, 8), 2);
    const ct = formatFilterNum(clamp(params.denoise.chromaTemporal, 0, 6), 2);
    stages.push(`hqdn3d=${ls}:${cs}:${lt}:${ct}`);
  }

  if (hasEq) {
    const eqParts: string[] = [];
    if (Math.abs(params.eq.brightness) > 0.002) {
      eqParts.push(`brightness=${formatFilterNum(clamp(params.eq.brightness, -0.35, 0.35), 4)}`);
    }
    if (Math.abs(params.eq.contrast - 1) > 0.004) {
      eqParts.push(`contrast=${formatFilterNum(clamp(params.eq.contrast, 0.5, 1.8), 4)}`);
    }
    if (Math.abs(params.eq.gamma - 1) > 0.004) {
      eqParts.push(`gamma=${formatFilterNum(clamp(params.eq.gamma, 0.5, 2.0), 4)}`);
    }
    if (Math.abs(params.eq.saturation - 1) > 0.004) {
      eqParts.push(`saturation=${formatFilterNum(clamp(params.eq.saturation, 0.2, 2.0), 4)}`);
    }
    if (eqParts.length > 0) {
      stages.push(`eq=${eqParts.join(':')}`);
    }
  }

  if (hasCurves) {
    const pts = [
      `0/${formatFilterNum(safeCurves.y0, 4)}`,
      `0.25/${formatFilterNum(safeCurves.y25, 4)}`,
      `0.5/${formatFilterNum(safeCurves.y50, 4)}`,
      `0.75/${formatFilterNum(safeCurves.y75, 4)}`,
      `1/${formatFilterNum(safeCurves.y1, 4)}`,
    ].join(' ');
    stages.push(`curves=master='${pts}'`);
  }

  if (hasBalance) {
    const cbParts: string[] = [];
    const cbEntries: Array<[string, number]> = [
      ['rm', clamp(params.colorbalance.rm, -0.25, 0.25)],
      ['gm', clamp(params.colorbalance.gm, -0.25, 0.25)],
      ['bm', clamp(params.colorbalance.bm, -0.25, 0.25)],
      ['rh', clamp(params.colorbalance.rh, -0.18, 0.18)],
      ['gh', clamp(params.colorbalance.gh, -0.18, 0.18)],
      ['bh', clamp(params.colorbalance.bh, -0.18, 0.18)],
    ];
    for (const [key, val] of cbEntries) {
      if (Math.abs(val) > 0.002) {
        cbParts.push(`${key}=${formatFilterNum(val, 4)}`);
      }
    }
    if (cbParts.length > 0) {
      stages.push(`colorbalance=${cbParts.join(':')}`);
    }
  }

  if (hasVibrance) {
    stages.push(`vibrance=intensity=${formatFilterNum(clamp(params.vibrance, -0.8, 0.8), 4)}`);
  }

  if (hasRgbStage && hasPostYuvStage) {
    stages.push('format=yuv420p');
  }

  if (hasClarity) {
    // Wide-radius luma unsharp mask enhances local midtone contrast ("clarity")
    stages.push(`unsharp=11:11:${formatFilterNum(clamp(params.clarity, -0.5, 0.85), 3)}:3:3:0`);
  }

  if (hasSharpness) {
    // Contrast-Adaptive Sharpening avoids halos while restoring crisp detail
    stages.push(`cas=strength=${formatFilterNum(clamp(params.sharpness, 0, 0.85), 3)}`);
  }

  return stages.join(',');
}
