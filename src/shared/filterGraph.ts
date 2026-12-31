import type { ComputedFilterParams, CurveControlPoints, UpscaleTarget } from './types';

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
  const xBlack = clamp(curves.xBlack, 0, 0.14);
  const xWhite = clamp(curves.xWhite, 0.86, 1);
  const y22 = clamp(curves.y22, 0.04, 0.55);
  const y50 = clamp(Math.max(y22 + 0.04, curves.y50), 0.18, 0.82);
  const y78 = clamp(Math.max(y50 + 0.04, curves.y78), 0.45, 0.97);
  return { xBlack, y22, y50, y78, xWhite };
}

function isCurvesIdentity(c: CurveControlPoints): boolean {
  const eps = 0.003;
  return (
    c.xBlack < eps &&
    Math.abs(c.xWhite - 1) < eps &&
    Math.abs(c.y22 - 0.22) < eps &&
    Math.abs(c.y50 - 0.5) < eps &&
    Math.abs(c.y78 - 0.78) < eps
  );
}

export interface OutputDimensions {
  width: number;
  height: number;
  didUpscale: boolean;
}

/**
 * Computes aspect-preserving even output dimensions for optional smart Lanczos upscaling.
 * Never downscales videos that already meet or exceed the requested target resolution.
 */
export function computeOutputDimensions(
  sourceWidth: number,
  sourceHeight: number,
  upscale: UpscaleTarget = 'original',
): OutputDimensions {
  const w = Math.max(2, Math.round(sourceWidth));
  const h = Math.max(2, Math.round(sourceHeight));

  if (upscale === 'original') {
    return { width: w, height: h, didUpscale: false };
  }

  const targetLong = upscale === '4k' ? 3840 : 1920;
  if (w >= h) {
    if (w >= targetLong) {
      return { width: w, height: h, didUpscale: false };
    }
    const factor = targetLong / w;
    return {
      width: targetLong,
      height: Math.max(2, Math.round((h * factor) / 2) * 2),
      didUpscale: true,
    };
  }

  if (h >= targetLong) {
    return { width: w, height: h, didUpscale: false };
  }
  const factor = targetLong / h;
  return {
    width: Math.max(2, Math.round((w * factor) / 2) * 2),
    height: targetLong,
    didUpscale: true,
  };
}

export interface BuildFilterChainOptions {
  ensureEvenDimensions?: boolean;
  maxWidth?: number;
  upscale?: UpscaleTarget;
  sourceWidth?: number;
  sourceHeight?: number;
}

/**
 * Assembles a syntax-safe, studio-grade FFmpeg filtergraph minimizing YUV <-> RGB conversions:
 * format=yuv420p -> hqdn3d -> deband -> [optional upscale/even scale] -> eq ->
 * [6-point levels+S-curve -> colorbalance (S/M/H) -> vibrance] ->
 * format=yuv420p (only when needed) -> unsharp 13x13 (clarity) -> unsharp 5x5 (detail) -> cas (sharpness).
 */
export function buildFfmpegFilterChain(
  params: ComputedFilterParams,
  options: BuildFilterChainOptions = {},
): string {
  let scaleFilter = '';
  if (options.maxWidth && options.maxWidth > 0) {
    const maxW = Math.round(options.maxWidth);
    scaleFilter = `scale='trunc(min(${maxW},iw)/2)*2':-2:flags=lanczos`;
  } else if (
    options.upscale &&
    options.upscale !== 'original' &&
    options.sourceWidth &&
    options.sourceHeight
  ) {
    const dims = computeOutputDimensions(
      options.sourceWidth,
      options.sourceHeight,
      options.upscale,
    );
    if (dims.didUpscale) {
      scaleFilter = `scale=${dims.width}:${dims.height}:flags=lanczos+accurate_rnd+full_chroma_int`;
    } else if (options.ensureEvenDimensions) {
      scaleFilter = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
    }
  } else if (options.ensureEvenDimensions) {
    scaleFilter = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  }

  const hasDenoise =
    params.denoise.lumaSpatial > 0.05 ||
    params.denoise.chromaSpatial > 0.05 ||
    params.denoise.lumaTemporal > 0.05 ||
    params.denoise.chromaTemporal > 0.05;

  const hasDeband = params.deband > 0.004;

  const hasEq =
    Math.abs(params.eq.brightness) > 0.002 ||
    Math.abs(params.eq.contrast - 1) > 0.004 ||
    Math.abs(params.eq.gamma - 1) > 0.004 ||
    Math.abs(params.eq.saturation - 1) > 0.004;

  const safeCurves = sanitizeCurves(params.curves);
  const hasCurves = !isCurvesIdentity(safeCurves);

  const cb = params.colorbalance;
  const hasBalance =
    Math.abs(cb.rs) > 0.002 ||
    Math.abs(cb.gs) > 0.002 ||
    Math.abs(cb.bs) > 0.002 ||
    Math.abs(cb.rm) > 0.002 ||
    Math.abs(cb.gm) > 0.002 ||
    Math.abs(cb.bm) > 0.002 ||
    Math.abs(cb.rh) > 0.002 ||
    Math.abs(cb.gh) > 0.002 ||
    Math.abs(cb.bh) > 0.002;

  const hasVibrance = Math.abs(params.vibrance) > 0.004;
  const hasRgbStage = hasCurves || hasBalance || hasVibrance;

  const hasLocalContrast = params.localContrast > 0.015;
  const hasClarity = Math.abs(params.clarity) > 0.01;
  const hasMicroDetail = params.microDetail > 0.01;
  const hasSharpness = params.sharpness > 0.01;
  const hasPostYuvStage = hasLocalContrast || hasClarity || hasMicroDetail || hasSharpness;

  if (!hasDenoise && !hasDeband && !hasEq && !hasRgbStage && !hasPostYuvStage) {
    return scaleFilter;
  }

  const stages: string[] = ['format=yuv420p'];

  // Clean grain and compression banding BEFORE upscaling or boosting contrast
  if (hasDenoise) {
    const ls = formatFilterNum(clamp(params.denoise.lumaSpatial, 0, 7), 2);
    const cs = formatFilterNum(clamp(params.denoise.chromaSpatial, 0, 6), 2);
    const lt = formatFilterNum(clamp(params.denoise.lumaTemporal, 0, 9), 2);
    const ct = formatFilterNum(clamp(params.denoise.chromaTemporal, 0, 7), 2);
    stages.push(`hqdn3d=${ls}:${cs}:${lt}:${ct}`);
  }

  if (hasDeband) {
    const t = formatFilterNum(clamp(params.deband, 0.005, 0.03), 4);
    stages.push(`deband=1thr=${t}:2thr=${t}:3thr=${t}:range=12:blur=true`);
  }

  // Scale before tone/sharpening so upscaled pixels receive full detail reconstruction
  if (scaleFilter) {
    stages.push(scaleFilter);
  }

  if (hasEq) {
    const eqParts: string[] = [];
    if (Math.abs(params.eq.brightness) > 0.002) {
      eqParts.push(`brightness=${formatFilterNum(clamp(params.eq.brightness, -0.35, 0.35), 4)}`);
    }
    if (Math.abs(params.eq.contrast - 1) > 0.004) {
      eqParts.push(`contrast=${formatFilterNum(clamp(params.eq.contrast, 0.5, 1.9), 4)}`);
    }
    if (Math.abs(params.eq.gamma - 1) > 0.004) {
      eqParts.push(`gamma=${formatFilterNum(clamp(params.eq.gamma, 0.5, 2.2), 4)}`);
    }
    if (Math.abs(params.eq.saturation - 1) > 0.004) {
      eqParts.push(`saturation=${formatFilterNum(clamp(params.eq.saturation, 0.2, 2.0), 4)}`);
    }
    if (eqParts.length > 0) {
      stages.push(`eq=${eqParts.join(':')}`);
    }
  }

  if (hasCurves) {
    const pts: string[] = ['0/0'];
    if (safeCurves.xBlack >= 0.004) {
      pts.push(`${formatFilterNum(safeCurves.xBlack, 4)}/0`);
    }
    pts.push(
      `0.22/${formatFilterNum(safeCurves.y22, 4)}`,
      `0.5/${formatFilterNum(safeCurves.y50, 4)}`,
      `0.78/${formatFilterNum(safeCurves.y78, 4)}`,
    );
    if (safeCurves.xWhite <= 0.996) {
      pts.push(`${formatFilterNum(safeCurves.xWhite, 4)}/1`);
    }
    pts.push('1/1');
    stages.push(`curves=master='${pts.join(' ')}'`);
  }

  if (hasBalance) {
    const cbParts: string[] = [];
    const cbEntries: Array<[string, number]> = [
      ['rs', clamp(cb.rs, -0.18, 0.18)],
      ['gs', clamp(cb.gs, -0.18, 0.18)],
      ['bs', clamp(cb.bs, -0.18, 0.18)],
      ['rm', clamp(cb.rm, -0.25, 0.25)],
      ['gm', clamp(cb.gm, -0.25, 0.25)],
      ['bm', clamp(cb.bm, -0.25, 0.25)],
      ['rh', clamp(cb.rh, -0.2, 0.2)],
      ['gh', clamp(cb.gh, -0.2, 0.2)],
      ['bh', clamp(cb.bh, -0.2, 0.2)],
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
    stages.push(`vibrance=intensity=${formatFilterNum(clamp(params.vibrance, -0.8, 1.15), 4)}`);
  }

  if (hasRgbStage && hasPostYuvStage) {
    // Ensures plane 0 (c0) is YUV luma Y rather than gbrp green before local contrast / sharpening
    stages.push('format=yuv420p');
  }

  const postStages: string[] = [];

  if (hasClarity) {
    // Wide-radius separable luma unsharp enhances local midtone structure ("clarity")
    postStages.push(`unsharp=13:13:${formatFilterNum(clamp(params.clarity, -0.5, 1.25), 3)}:3:3:0`);
  }

  if (hasMicroDetail) {
    // Fine 5x5 luma unsharp restores crisp texture and optical micro-definition
    postStages.push(`unsharp=5:5:${formatFilterNum(clamp(params.microDetail, 0, 1.1), 3)}:3:3:0`);
  }

  if (hasSharpness) {
    // Contrast-Adaptive Sharpening delivers clean, halo-free edge definition
    postStages.push(`cas=strength=${formatFilterNum(clamp(params.sharpness, 0, 0.96), 3)}`);
  }

  if (hasLocalContrast) {
    const lc = formatFilterNum(clamp(params.localContrast, 0.02, 0.75), 3);
    const preChain = stages.join(',');
    const localContrastGraph =
      `split=3[lf0][lf1][lf2];` +
      `[lf2]gblur=sigma=22:planes=1[lfb];` +
      `[lf1][lfb]blend=c0_mode=grainextract[lfhp];` +
      `[lf0][lfhp]blend=c0_mode=overlay:c0_opacity=${lc}`;
    return `${preChain},${localContrastGraph}${postStages.length > 0 ? ',' + postStages.join(',') : ''}`;
  }

  return [...stages, ...postStages].join(',');
}
