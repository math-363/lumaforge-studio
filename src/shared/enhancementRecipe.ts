import { buildFfmpegFilterChain, sanitizeCurves } from './filterGraph';
import type {
  ComputedFilterParams,
  EnhancementPillarKey,
  EnhancementRecipe,
  EnhancementSettings,
  ImprovementBadge,
  ImprovementMagnitude,
  VideoVisualMetrics,
} from './types';

export const DEFAULT_STRENGTH = 75;

export function createDefaultEnhancementSettings(
  strength = DEFAULT_STRENGTH,
): EnhancementSettings {
  return {
    strength: clamp(strength, 0, 100),
    overrides: {
      enabled: {
        lighting: true,
        contrast: true,
        color: true,
        clarity: true,
        sharpness: true,
        denoise: true,
      },
      bias: {},
    },
  };
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function classifyMagnitude(score: number): ImprovementMagnitude {
  if (score <= 0.02) return 'none';
  if (score < 0.25) return 'subtle';
  if (score < 0.58) return 'moderate';
  return 'strong';
}

function identityParams(): ComputedFilterParams {
  return {
    denoise: {
      lumaSpatial: 0,
      chromaSpatial: 0,
      lumaTemporal: 0,
      chromaTemporal: 0,
    },
    eq: {
      brightness: 0,
      contrast: 1,
      gamma: 1,
      saturation: 1,
    },
    curves: {
      y0: 0,
      y25: 0.25,
      y50: 0.5,
      y75: 0.75,
      y1: 1,
    },
    colorbalance: {
      rm: 0,
      gm: 0,
      bm: 0,
      rh: 0,
      gh: 0,
      bh: 0,
    },
    vibrance: 0,
    clarity: 0,
    sharpness: 0,
  };
}

function pillarScale(
  baseStrength: number,
  settings: EnhancementSettings,
  key: EnhancementPillarKey,
): number {
  if (baseStrength <= 0) return 0;
  if (!settings.overrides.enabled[key]) return 0;
  const bias = clamp(settings.overrides.bias?.[key] ?? 0, -1, 1);
  return clamp(baseStrength * (1 + bias * 0.45), 0, 1.35);
}

/**
 * Automatically derives a balanced, filmic, artifact-free FFmpeg enhancement recipe
 * tailored to the analyzed frame statistics and overall Strength slider (0–100%).
 */
export function solveEnhancementRecipe(
  metrics: VideoVisualMetrics,
  settings: EnhancementSettings,
): EnhancementRecipe {
  const normalizedStrength = clamp(settings.strength, 0, 100) / 100;
  const params = identityParams();

  if (normalizedStrength <= 0.001) {
    const badges: ImprovementBadge[] = [
      { pillar: 'lighting', label: 'Lighting', detail: 'Original passthrough', magnitude: 'none' },
      { pillar: 'contrast', label: 'Contrast', detail: 'Original passthrough', magnitude: 'none' },
      { pillar: 'color', label: 'Color', detail: 'Original passthrough', magnitude: 'none' },
      { pillar: 'clarity', label: 'Clarity', detail: 'Original passthrough', magnitude: 'none' },
      { pillar: 'sharpness', label: 'Sharpness', detail: 'Original passthrough', magnitude: 'none' },
      { pillar: 'denoise', label: 'Denoise', detail: 'Off', magnitude: 'none' },
    ];
    return {
      settings: {
        strength: 0,
        overrides: {
          enabled: { ...settings.overrides.enabled },
          bias: { ...(settings.overrides.bias ?? {}) },
        },
      },
      params,
      filterChain: '',
      badges,
      summaryHeadline: 'Showing original unmodified video (0% strength).',
    };
  }

  const sLight = pillarScale(normalizedStrength, settings, 'lighting');
  const sContrast = pillarScale(normalizedStrength, settings, 'contrast');
  const sColor = pillarScale(normalizedStrength, settings, 'color');
  const sClarity = pillarScale(normalizedStrength, settings, 'clarity');
  const sSharp = pillarScale(normalizedStrength, settings, 'sharpness');
  const sDenoise = pillarScale(normalizedStrength, settings, 'denoise');

  const headlineNotes: string[] = [];
  const badges: ImprovementBadge[] = [];

  // 1. Lighting & Exposure (shadow lift / highlight protection / natural midtone target)
  let deltaY25 = 0;
  let deltaY50 = 0;
  let deltaY75 = 0;
  let lightingDetail = 'Off';
  let lightingMag = 0;

  if (sLight > 0) {
    const targetMid = 0.47;
    const isUnderexposed = metrics.medianLuma < 0.44 || metrics.shadowRatio > 0.28;
    const isOverexposed = metrics.medianLuma > 0.62 || metrics.highlightRatio > 0.16;

    if (isUnderexposed) {
      const deficit = clamp((targetMid - metrics.medianLuma) / 0.34, 0, 1);
      const shadowPush = clamp((metrics.shadowRatio - 0.18) / 0.55, 0, 1);
      const liftAmt = clamp(deficit * 0.72 + shadowPush * 0.38, 0.12, 1);

      params.eq.gamma = 1 + liftAmt * 0.28 * sLight;
      params.eq.brightness = liftAmt * 0.055 * sLight;
      deltaY25 += liftAmt * 0.075 * sLight;
      deltaY50 += liftAmt * 0.04 * sLight;
      // Gently protect highlights so bright lamps/skies don't clip
      deltaY75 -= metrics.highlightRatio > 0.08 ? 0.025 * sLight : 0;

      const liftPct = Math.round(liftAmt * 28 * sLight);
      lightingDetail = `Shadow lift +${liftPct}%`;
      lightingMag = liftAmt * sLight;
      if (lightingMag >= 0.22) headlineNotes.push('lifted dark shadows');
    } else if (isOverexposed) {
      const excess = clamp((metrics.medianLuma - 0.52) / 0.32, 0, 1);
      const hiPush = clamp((metrics.highlightRatio - 0.08) / 0.4, 0, 1);
      const pullAmt = clamp(excess * 0.7 + hiPush * 0.35, 0.1, 1);

      params.eq.gamma = 1 - pullAmt * 0.16 * sLight;
      params.eq.brightness = -pullAmt * 0.028 * sLight;
      deltaY75 -= pullAmt * 0.055 * sLight;
      deltaY50 -= pullAmt * 0.022 * sLight;

      const pullPct = Math.round(pullAmt * 22 * sLight);
      lightingDetail = `Highlights −${pullPct}%`;
      lightingMag = pullAmt * sLight;
      if (lightingMag >= 0.22) headlineNotes.push('recovered bright highlights');
    } else {
      // Already well exposed: apply delicate headroom polish
      params.eq.gamma = 1 + 0.03 * sLight;
      deltaY25 += 0.012 * sLight;
      lightingDetail = 'Balanced exposure';
      lightingMag = 0.16 * sLight;
    }
  }
  badges.push({
    pillar: 'lighting',
    label: 'Lighting',
    detail: lightingDetail,
    magnitude: sLight > 0 ? classifyMagnitude(lightingMag) : 'none',
  });

  // 2. Contrast & Dynamic Range (black/white point anchor + filmic S-curve)
  let deltaY0 = 0;
  let deltaY1 = 0;
  let contrastDetail = 'Off';
  let contrastMag = 0;

  if (sContrast > 0) {
    const lowRangeDeficit = clamp((0.76 - metrics.dynamicRange) / 0.48, 0, 1);
    const flatStdDeficit = clamp((0.22 - metrics.lumaStdDev) / 0.14, 0, 1);
    const hazeBlacks = clamp((metrics.p02Luma - 0.04) / 0.24, 0, 1);
    const dullWhites = clamp((0.92 - metrics.p98Luma) / 0.28, 0, 1);

    const punchAmt = clamp(
      lowRangeDeficit * 0.55 + flatStdDeficit * 0.45 + hazeBlacks * 0.22,
      0.14,
      1,
    );

    params.eq.contrast = 1 + lerp(0.03, 0.2, punchAmt) * sContrast;

    // Anchor raised/washed blacks cleanly (never crush already-deep blacks)
    if (hazeBlacks > 0.06) {
      deltaY0 -= Math.min(0.035, hazeBlacks * 0.06 * sContrast);
      deltaY25 -= hazeBlacks * 0.045 * sContrast;
    } else {
      deltaY25 -= 0.014 * punchAmt * sContrast;
    }

    // Open up dull highlights gently
    if (dullWhites > 0.08) {
      deltaY75 += dullWhites * 0.042 * sContrast;
    } else {
      deltaY75 += 0.018 * punchAmt * sContrast;
    }
    deltaY1 = 0;

    contrastMag = punchAmt * sContrast;
    const contrastPct = Math.round((params.eq.contrast - 1) * 100 + hazeBlacks * 12 * sContrast);
    contrastDetail =
      hazeBlacks > 0.28
        ? `Cut haze +${contrastPct}%`
        : contrastPct > 0
          ? `Range +${contrastPct}%`
          : 'Subtle S-curve';
    if (contrastMag >= 0.28) {
      headlineNotes.push(hazeBlacks > 0.28 ? 'cut haze and deepened contrast' : 'expanded contrast');
    }
  }
  badges.push({
    pillar: 'contrast',
    label: 'Contrast',
    detail: contrastDetail,
    magnitude: sContrast > 0 ? classifyMagnitude(contrastMag) : 'none',
  });

  // Combine curve points cleanly & monotonically
  params.curves = sanitizeCurves({
    y0: 0 + deltaY0,
    y25: 0.25 + deltaY25,
    y50: 0.5 + deltaY50,
    y75: 0.75 + deltaY75,
    y1: 1 + deltaY1,
  });

  // 3. Color & White Balance (skin-safe vibrance + subtle cast neutralization)
  let colorDetail = 'Off';
  let colorMag = 0;

  if (sColor > 0) {
    const conf = metrics.whiteBalanceConfidence;
    const wcDeadband = 0.035;
    const gmDeadband = 0.025;

    let rm = 0;
    let bm = 0;
    let gm = 0;
    let wcCorr = 0;
    let castLabel = '';

    if (Math.abs(metrics.warmCoolBias) > wcDeadband && conf > 0.2) {
      wcCorr = clamp(
        (metrics.warmCoolBias - Math.sign(metrics.warmCoolBias) * wcDeadband) * 0.95 * conf * sColor,
        -0.18,
        0.18,
      );
      rm = -wcCorr;
      bm = wcCorr;
      if (Math.abs(wcCorr) >= 0.015) {
        castLabel = metrics.warmCoolBias > 0 ? 'Balanced warm cast' : 'Warmed cool tone';
      }
    }

    if (Math.abs(metrics.greenMagentaBias) > gmDeadband && conf > 0.2) {
      const gmCorr = clamp(
        (metrics.greenMagentaBias - Math.sign(metrics.greenMagentaBias) * gmDeadband) *
          0.35 *
          conf *
          sColor,
        -0.08,
        0.08,
      );
      gm = -gmCorr;
      rm += gmCorr * 0.45;
      bm += gmCorr * 0.45;
      if (!castLabel && Math.abs(gmCorr) >= 0.012) {
        castLabel = metrics.greenMagentaBias > 0 ? 'Tamed green tint' : 'Tamed magenta tint';
      }
    }

    params.colorbalance.rm = clamp(rm, -0.18, 0.18);
    params.colorbalance.gm = clamp(gm, -0.09, 0.09);
    params.colorbalance.bm = clamp(bm, -0.18, 0.18);
    params.colorbalance.rh = clamp(params.colorbalance.rm * 0.6, -0.11, 0.11);
    params.colorbalance.gh = clamp(params.colorbalance.gm * 0.6, -0.05, 0.05);
    params.colorbalance.bh = clamp(params.colorbalance.bm * 0.6, -0.11, 0.11);

    // Skin-safe vibrance boosts muted scenes richly while protecting already vivid clips
    const dullFactor = clamp((0.42 - metrics.meanSaturation) / 0.3, 0, 1);
    const vividGuard = metrics.p90Saturation > 0.78 ? clamp(1 - (metrics.p90Saturation - 0.78) / 0.22, 0.35, 1) : 1;
    const wbSatDamp = Math.abs(wcCorr) >= 0.03 ? 0.5 : 1;
    const wbVibDamp = Math.abs(wcCorr) >= 0.03 ? 0.65 : 1;

    params.vibrance = clamp(lerp(0.05, 0.26, dullFactor) * vividGuard * wbVibDamp * sColor, 0, 0.32);
    params.eq.saturation = clamp(1 + lerp(0.02, 0.14, dullFactor) * vividGuard * wbSatDamp * sColor, 1, 1.2);

    const wbMagnitude = Math.max(Math.abs(params.colorbalance.rm), Math.abs(params.colorbalance.bm)) / 0.1;
    const satMagnitude = params.vibrance / 0.26;
    colorMag = clamp(Math.max(wbMagnitude, satMagnitude), 0, 1);

    const vibPct = Math.round(params.vibrance * 100);
    colorDetail = castLabel || `Vibrance +${vibPct}%`;
    if (castLabel) {
      headlineNotes.push(castLabel.toLowerCase());
    } else if (satMagnitude >= 0.32) {
      headlineNotes.push('enriched color vibrance');
    }
  }
  badges.push({
    pillar: 'color',
    label: 'Color',
    detail: colorDetail,
    magnitude: sColor > 0 ? classifyMagnitude(colorMag) : 'none',
  });

  // 4. Clarity / Local Midtone Contrast (wide-radius 11x11 unsharp)
  let clarityDetail = 'Off';
  let clarityMag = 0;

  if (sClarity > 0) {
    const hazeNeed = clamp((0.76 - metrics.dynamicRange) / 0.45, 0, 1);
    const softnessNeed = clamp((0.55 - metrics.edgeSharpness) / 0.48, 0, 1);
    const noiseGuard = metrics.noiseLevel > 0.38 ? clamp(1 - (metrics.noiseLevel - 0.38) / 0.5, 0.5, 1) : 1;

    const rawClarity = lerp(0.08, 0.36, clamp(hazeNeed * 0.55 + softnessNeed * 0.45, 0, 1));
    params.clarity = clamp(rawClarity * noiseGuard * sClarity, 0, 0.48);

    clarityMag = params.clarity / 0.36;
    clarityDetail = `Local clarity +${Math.round(params.clarity * 100)}%`;
    if (clarityMag >= 0.35 && headlineNotes.length < 3) {
      headlineNotes.push('boosted clarity');
    }
  }
  badges.push({
    pillar: 'clarity',
    label: 'Clarity',
    detail: clarityDetail,
    magnitude: sClarity > 0 ? classifyMagnitude(clarityMag) : 'none',
  });

  // 5. Contrast-Adaptive Sharpness (CAS — halo-free detail recovery)
  let sharpDetail = 'Off';
  let sharpMag = 0;

  if (sSharp > 0) {
    const softnessNeed = clamp((0.68 - metrics.edgeSharpness) / 0.58, 0, 1);
    // Avoid amplifying sensor grain on noisy clips
    const noiseGuard = metrics.noiseLevel > 0.25 ? clamp(1 - (metrics.noiseLevel - 0.25) / 0.65, 0.42, 1) : 1;

    const rawSharp = lerp(0.1, 0.42, softnessNeed);
    params.sharpness = clamp(rawSharp * noiseGuard * sSharp, 0, 0.55);

    sharpMag = params.sharpness / 0.42;
    sharpDetail = `Detail +${Math.round(params.sharpness * 100)}%`;
    if (sharpMag >= 0.35 && headlineNotes.length < 4) {
      headlineNotes.push('sharpened fine detail');
    }
  }
  badges.push({
    pillar: 'sharpness',
    label: 'Sharpness',
    detail: sharpDetail,
    magnitude: sSharp > 0 ? classifyMagnitude(sharpMag) : 'none',
  });

  // 6. Adaptive Noise Reduction (applied FIRST before sharpening)
  let denoiseDetail = 'Off';
  let denoiseMag = 0;

  if (sDenoise > 0) {
    if (metrics.noiseLevel > 0.08) {
      const nAmt = clamp((metrics.noiseLevel - 0.08) / 0.72, 0.12, 1);
      params.denoise.lumaSpatial = clamp(lerp(0.6, 2.8, nAmt) * sDenoise, 0, 3.6);
      params.denoise.chromaSpatial = clamp(lerp(0.45, 2.1, nAmt) * sDenoise, 0, 2.8);
      params.denoise.lumaTemporal = clamp(lerp(0.8, 3.4, nAmt) * sDenoise, 0, 4.2);
      params.denoise.chromaTemporal = clamp(lerp(0.6, 2.5, nAmt) * sDenoise, 0, 3.2);

      denoiseMag = nAmt * sDenoise;
      denoiseDetail =
        nAmt > 0.55 ? 'Strong grain cleanup' : nAmt > 0.28 ? 'Moderate grain cleanup' : 'Light grain polish';
      if (denoiseMag >= 0.32 && headlineNotes.length < 4) {
        headlineNotes.push('reduced video noise');
      }
    } else {
      denoiseDetail = 'Clean source';
      denoiseMag = 0;
    }
  }
  badges.push({
    pillar: 'denoise',
    label: 'Denoise',
    detail: denoiseDetail,
    magnitude: sDenoise > 0 ? classifyMagnitude(denoiseMag) : 'none',
  });

  const filterChain = buildFfmpegFilterChain(params);
  const summaryHeadline = formatHeadline(headlineNotes, settings.strength);

  return {
    settings: {
      strength: clamp(settings.strength, 0, 100),
      overrides: {
        enabled: { ...settings.overrides.enabled },
        bias: { ...(settings.overrides.bias ?? {}) },
      },
    },
    params,
    filterChain,
    badges,
    summaryHeadline,
  };
}

function formatHeadline(notes: string[], strength: number): string {
  const pct = Math.round(clamp(strength, 0, 100));
  if (notes.length === 0) {
    return `Balanced studio polish applied at ${pct}% strength across exposure, color, clarity, and detail.`;
  }
  if (notes.length === 1) {
    const first = notes[0][0].toUpperCase() + notes[0].slice(1);
    return `${first} at ${pct}% strength.`;
  }
  const head = notes.slice(0, -1).join(', ');
  const tail = notes[notes.length - 1];
  const sentence = `${head}, and ${tail}`;
  return `${sentence[0].toUpperCase() + sentence.slice(1)}.`;
}
