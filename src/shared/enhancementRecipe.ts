import { buildFfmpegFilterChain, sanitizeCurves } from './filterGraph';
import type {
  ComputedFilterParams,
  EnhancementPillarKey,
  EnhancementPreset,
  EnhancementRecipe,
  EnhancementSettings,
  ImprovementBadge,
  ImprovementMagnitude,
  VideoVisualMetrics,
} from './types';

export const DEFAULT_STRENGTH = 80;
export const MAX_STRENGTH = 125;
export const DEFAULT_PRESET: EnhancementPreset = 'supercharge';

interface PresetProfile {
  label: string;
  light: number;
  contrast: number;
  color: number;
  localContrast: number;
  clarity: number;
  detail: number;
  sharp: number;
  denoise: number;
  deband: number;
  cinemaSplit: number;
}

export const ENHANCEMENT_PRESETS: Array<{
  key: EnhancementPreset;
  label: string;
  shortDesc: string;
}> = [
  { key: 'supercharge', label: 'Supercharge', shortDesc: 'Bold dehaze, 3D clarity, pop & crisp detail' },
  { key: 'ultra', label: 'Ultra Crisp', shortDesc: 'Maximum optical punch, deep contrast & edge crispness' },
  { key: 'cinema', label: 'Cinema HDR', shortDesc: 'Deep contrast, lush color & filmic split tone' },
  { key: 'lowlight', label: 'Low-Light Rescue', shortDesc: 'Strong shadow lift, denoise & deband' },
  { key: 'natural', label: 'Natural Pro', shortDesc: 'Clean, faithful studio polish' },
];

const PRESET_PROFILES: Record<EnhancementPreset, PresetProfile> = {
  supercharge: {
    label: 'Supercharge',
    light: 1.28,
    contrast: 1.42,
    color: 1.42,
    localContrast: 1.38,
    clarity: 1.45,
    detail: 1.42,
    sharp: 1.45,
    denoise: 1.15,
    deband: 1.05,
    cinemaSplit: 0,
  },
  ultra: {
    label: 'Ultra Crisp',
    light: 1.35,
    contrast: 1.58,
    color: 1.58,
    localContrast: 1.65,
    clarity: 1.65,
    detail: 1.6,
    sharp: 1.62,
    denoise: 1.2,
    deband: 1.15,
    cinemaSplit: 0,
  },
  cinema: {
    label: 'Cinema HDR',
    light: 1.12,
    contrast: 1.48,
    color: 1.32,
    localContrast: 1.32,
    clarity: 1.28,
    detail: 1.12,
    sharp: 1.22,
    denoise: 1.12,
    deband: 1.15,
    cinemaSplit: 1,
  },
  lowlight: {
    label: 'Low-Light Rescue',
    light: 1.72,
    contrast: 1.22,
    color: 1.22,
    localContrast: 1.25,
    clarity: 1.18,
    detail: 0.98,
    sharp: 1.08,
    denoise: 1.85,
    deband: 1.4,
    cinemaSplit: 0,
  },
  natural: {
    label: 'Natural Pro',
    light: 0.95,
    contrast: 0.92,
    color: 0.92,
    localContrast: 0.72,
    clarity: 0.75,
    detail: 0.7,
    sharp: 0.78,
    denoise: 0.95,
    deband: 0.7,
    cinemaSplit: 0,
  },
};

export function createDefaultEnhancementSettings(
  strength = DEFAULT_STRENGTH,
  preset: EnhancementPreset = DEFAULT_PRESET,
): EnhancementSettings {
  return {
    strength: clamp(strength, 0, MAX_STRENGTH),
    preset,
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
    deband: 0,
    eq: {
      brightness: 0,
      contrast: 1,
      gamma: 1,
      saturation: 1,
    },
    curves: {
      xBlack: 0,
      y22: 0.22,
      y50: 0.5,
      y78: 0.78,
      xWhite: 1,
    },
    colorbalance: {
      rs: 0,
      gs: 0,
      bs: 0,
      rm: 0,
      gm: 0,
      bm: 0,
      rh: 0,
      gh: 0,
      bh: 0,
    },
    vibrance: 0,
    localContrast: 0,
    clarity: 0,
    microDetail: 0,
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
  return clamp(baseStrength * (1 + bias * 0.65), 0, 1.85);
}

/**
 * Automatically derives a high-impact, artifact-free FFmpeg mastering recipe
 * tailored to the analyzed frame statistics, Look Mode preset, HDR flag, and Strength (0–125%).
 */
export function solveEnhancementRecipe(
  metrics: VideoVisualMetrics,
  settings: EnhancementSettings,
): EnhancementRecipe {
  const presetKey: EnhancementPreset = settings.preset ?? DEFAULT_PRESET;
  const profile = PRESET_PROFILES[presetKey] ?? PRESET_PROFILES.supercharge;
  const clampedStrength = clamp(settings.strength, 0, MAX_STRENGTH);
  const normalizedStrength = clampedStrength / 100;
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
        preset: presetKey,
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

  const hdrContrastBoost = metrics.isHdr ? 1.15 : 1.0;
  const hdrVibranceBoost = metrics.isHdr ? 1.18 : 1.0;

  const sLight = pillarScale(normalizedStrength, settings, 'lighting');
  const sContrast = pillarScale(normalizedStrength, settings, 'contrast');
  const sColor = pillarScale(normalizedStrength, settings, 'color');
  const sClarity = pillarScale(normalizedStrength, settings, 'clarity');
  const sSharp = pillarScale(normalizedStrength, settings, 'sharpness');
  const sDenoise = pillarScale(normalizedStrength, settings, 'denoise');

  const headlineNotes: string[] = [];
  const badges: ImprovementBadge[] = [];

  // 1. Lighting & Exposure (adaptive shadow lift / highlight recovery / dynamic tone lift)
  let deltaY22 = 0;
  let deltaY50 = 0;
  let deltaY78 = 0;
  let lightingDetail = 'Off';
  let lightingMag = 0;

  if (sLight > 0) {
    const targetMid = presetKey === 'cinema' ? 0.45 : 0.48;
    const isUnderexposed =
      metrics.medianLuma < 0.46 || metrics.shadowRatio > 0.24 || presetKey === 'lowlight';
    const isOverexposed =
      presetKey !== 'lowlight' && (metrics.medianLuma > 0.59 || metrics.highlightRatio > 0.13);

    if (isUnderexposed && !isOverexposed) {
      const deficit = clamp((targetMid - metrics.medianLuma) / 0.34, 0, 1);
      const shadowPush = clamp((metrics.shadowRatio - 0.16) / 0.52, 0, 1);
      const baseLift = presetKey === 'lowlight' ? 0.32 : 0.18;
      const liftAmt = clamp(deficit * 0.72 + shadowPush * 0.42, baseLift, 1);

      const gammaGain = liftAmt * 0.34 * profile.light * sLight;
      params.eq.gamma = clamp(1 + gammaGain, 1, 1.68);
      params.eq.brightness = clamp(liftAmt * 0.056 * profile.light * sLight, 0, 0.095);
      deltaY22 += liftAmt * 0.078 * profile.light * sLight;
      deltaY50 += liftAmt * 0.042 * profile.light * sLight;
      // Protect bright lights/skies from clipping when boosting shadows
      deltaY78 -= metrics.highlightRatio > 0.05 ? 0.032 * sLight : 0;

      const liftPct = Math.round(clamp(gammaGain * 100, 1, 72));
      lightingDetail = `Shadow lift +${liftPct}%`;
      lightingMag = clamp(liftAmt * profile.light * sLight, 0, 1);
      if (lightingMag >= 0.25) headlineNotes.push('lifted dark shadows');
    } else if (isOverexposed) {
      const excess = clamp((metrics.medianLuma - 0.52) / 0.32, 0, 1);
      const hiPush = clamp((metrics.highlightRatio - 0.06) / 0.38, 0, 1);
      const pullAmt = clamp(excess * 0.72 + hiPush * 0.38, 0.14, 1);

      params.eq.gamma = clamp(1 - pullAmt * 0.2 * profile.light * sLight, 0.74, 0.98);
      params.eq.brightness = -clamp(pullAmt * 0.035 * profile.light * sLight, 0, 0.065);
      deltaY78 -= pullAmt * 0.072 * profile.light * sLight;
      deltaY50 -= pullAmt * 0.028 * sLight;

      const pullPct = Math.round(pullAmt * 28 * profile.light * sLight);
      lightingDetail = `Highlights −${pullPct}%`;
      lightingMag = clamp(pullAmt * profile.light * sLight, 0, 1);
      if (lightingMag >= 0.22) headlineNotes.push('recovered bright highlights');
    } else {
      const shadowOpen = clamp(0.055 + metrics.shadowRatio * 0.22, 0.055, 0.11);
      params.eq.gamma = clamp(1 + shadowOpen * profile.light * sLight, 1, 1.22);
      deltaY22 += 0.022 * profile.light * sLight;
      deltaY78 += 0.014 * sLight;
      lightingDetail = 'Dynamic tone lift';
      lightingMag = clamp(0.32 * profile.light * sLight, 0, 1);
    }
  }
  badges.push({
    pillar: 'lighting',
    label: 'Lighting',
    detail: lightingDetail,
    magnitude: sLight > 0 ? classifyMagnitude(lightingMag) : 'none',
  });

  // 2. Contrast & True Black/White-Point Dehazing (6-point levels + filmic S-curve)
  let xBlack = 0;
  let xWhite = 1;
  let contrastDetail = 'Off';
  let contrastMag = 0;

  if (sContrast > 0) {
    const lowRangeDeficit = clamp((0.82 - metrics.dynamicRange) / 0.5, 0, 1);
    const flatStdDeficit = clamp((0.24 - metrics.lumaStdDev) / 0.15, 0, 1);
    const hazeBlacks = clamp(
      Math.max((metrics.p02Luma - 0.02) / 0.22, (metrics.p05Luma - 0.055) / 0.25),
      0,
      1,
    );
    const dullWhites = clamp(
      Math.max((0.96 - metrics.p98Luma) / 0.26, (0.9 - metrics.p95Luma) / 0.28),
      0,
      1,
    );

    const punchAmt = clamp(
      0.32 + lowRangeDeficit * 0.42 + flatStdDeficit * 0.36 + hazeBlacks * 0.25,
      0.42,
      1,
    );

    const cScale = sContrast * profile.contrast * hdrContrastBoost;
    params.eq.contrast = clamp(1 + lerp(0.11, 0.26, punchAmt) * cScale, 1, 1.48);

    // True black-point anchor (pulls raised/hazy shadows down to genuine rich black)
    if (hazeBlacks > 0.04) {
      xBlack = clamp(hazeBlacks * 0.13 * cScale, 0, 0.135);
      deltaY22 -= hazeBlacks * 0.048 * cScale;
    } else {
      xBlack = clamp(0.02 * cScale, 0, 0.038);
      deltaY22 -= (presetKey === 'cinema' ? 0.036 : 0.026) * punchAmt * cScale;
    }

    // True white-point anchor (expands dull highlights to crisp luminance ceiling)
    if (dullWhites > 0.05) {
      xWhite = clamp(1 - dullWhites * 0.12 * cScale, 0.865, 1);
      deltaY78 += dullWhites * 0.046 * cScale;
    } else {
      xWhite = clamp(1 - 0.015 * cScale, 0.96, 1);
      deltaY78 += (presetKey === 'cinema' ? 0.022 : 0.034) * punchAmt * cScale;
    }

    contrastMag = clamp(punchAmt * cScale * 0.85, 0, 1);
    const contrastPct = Math.round((params.eq.contrast - 1) * 100 + xBlack * 160);
    contrastDetail =
      hazeBlacks > 0.22
        ? `Dehazed +${contrastPct}%`
        : presetKey === 'cinema'
          ? `Filmic +${contrastPct}%`
          : `Punch +${contrastPct}%`;
    if (contrastMag >= 0.3) {
      headlineNotes.push(
        hazeBlacks > 0.22 ? 'dehazed blacks and supercharged contrast' : 'expanded dynamic contrast',
      );
    }
  }
  badges.push({
    pillar: 'contrast',
    label: 'Contrast',
    detail: contrastDetail,
    magnitude: sContrast > 0 ? classifyMagnitude(contrastMag) : 'none',
  });

  params.curves = sanitizeCurves({
    xBlack,
    y22: 0.22 + deltaY22,
    y50: 0.5 + deltaY50,
    y78: 0.78 + deltaY78,
    xWhite,
  });

  // 3. Color, White Balance & Optional Cinema Split-Tone
  let colorDetail = 'Off';
  let colorMag = 0;

  if (sColor > 0) {
    const conf = metrics.whiteBalanceConfidence;
    const wcDeadband = 0.032;
    const gmDeadband = 0.022;

    let rm = 0;
    let bm = 0;
    let gm = 0;
    let wcCorr = 0;
    let castLabel = '';

    if (Math.abs(metrics.warmCoolBias) > wcDeadband && conf > 0.18) {
      wcCorr = clamp(
        (metrics.warmCoolBias - Math.sign(metrics.warmCoolBias) * wcDeadband) *
          0.95 *
          conf *
          sColor,
        -0.2,
        0.2,
      );
      rm = -wcCorr;
      bm = wcCorr;
      if (Math.abs(wcCorr) >= 0.015) {
        castLabel = metrics.warmCoolBias > 0 ? 'Balanced warm cast' : 'Warmed cool tone';
      }
    }

    if (Math.abs(metrics.greenMagentaBias) > gmDeadband && conf > 0.18) {
      const gmCorr = clamp(
        (metrics.greenMagentaBias - Math.sign(metrics.greenMagentaBias) * gmDeadband) *
          0.45 *
          conf *
          sColor,
        -0.1,
        0.1,
      );
      gm = -gmCorr;
      rm += gmCorr * 0.45;
      bm += gmCorr * 0.45;
      if (!castLabel && Math.abs(gmCorr) >= 0.012) {
        castLabel = metrics.greenMagentaBias > 0 ? 'Tamed green tint' : 'Tamed magenta tint';
      }
    }

    // Subtle filmic split-tone depth for Cinema HDR (cool shadows, warm highlights)
    if (profile.cinemaSplit > 0) {
      const splitScale = profile.cinemaSplit * sColor;
      params.colorbalance.rs = clamp(-0.025 * splitScale, -0.06, 0.06);
      params.colorbalance.bs = clamp(0.032 * splitScale, -0.06, 0.06);
      params.colorbalance.rh = clamp(rm * 0.6 + 0.026 * splitScale, -0.14, 0.14);
      params.colorbalance.bh = clamp(bm * 0.6 - 0.018 * splitScale, -0.14, 0.14);
    } else {
      params.colorbalance.rh = clamp(rm * 0.6, -0.12, 0.12);
      params.colorbalance.bh = clamp(bm * 0.6, -0.12, 0.12);
    }

    params.colorbalance.rm = clamp(rm, -0.2, 0.2);
    params.colorbalance.gm = clamp(gm, -0.1, 0.1);
    params.colorbalance.bm = clamp(bm, -0.2, 0.2);
    params.colorbalance.gh = clamp(gm * 0.6, -0.06, 0.06);

    // Rich skin-safe vibrance boosted for flat/normal/HDR scenes, strongly damped when correcting color casts
    const dullFactor = clamp((0.55 - metrics.meanSaturation) / 0.38, 0, 1);
    const vividGuard =
      metrics.p90Saturation > 0.8 ? clamp(1 - (metrics.p90Saturation - 0.8) / 0.2, 0.42, 1) : 1;
    const wbActive = Math.abs(wcCorr) >= 0.03;
    const wbSatDamp = wbActive ? 0.28 : 1;
    const wbVibDamp = wbActive ? 0.35 : 1;

    const cScale = sColor * profile.color * hdrVibranceBoost;
    params.vibrance = clamp(
      lerp(0.24, 0.48, dullFactor) * vividGuard * wbVibDamp * cScale,
      0,
      0.82,
    );
    params.eq.saturation = clamp(
      1 + lerp(0.09, 0.22, dullFactor) * vividGuard * wbSatDamp * cScale,
      1,
      1.38,
    );

    const wbMagnitude =
      Math.max(Math.abs(params.colorbalance.rm), Math.abs(params.colorbalance.bm)) / 0.12;
    const satMagnitude = params.vibrance / 0.48;
    colorMag = clamp(Math.max(wbMagnitude, satMagnitude), 0, 1);

    const vibPct = Math.round(params.vibrance * 100);
    colorDetail =
      castLabel ||
      (profile.cinemaSplit > 0 ? `Cinema tone · +${vibPct}%` : `Rich vibrance +${vibPct}%`);
    if (castLabel) {
      headlineNotes.push(castLabel.toLowerCase());
    } else if (satMagnitude >= 0.3) {
      headlineNotes.push('vivid skin-safe color');
    }
  }
  badges.push({
    pillar: 'color',
    label: 'Color',
    detail: colorDetail,
    magnitude: sColor > 0 ? classifyMagnitude(colorMag) : 'none',
  });

  // 4. Dual-Scale 3D Clarity (wide-radius sigma=22 local contrast + 13x13 structure)
  let clarityDetail = 'Off';
  let clarityMag = 0;

  if (sClarity > 0) {
    const hazeNeed = clamp((0.88 - metrics.dynamicRange) / 0.48, 0, 1);
    const softnessNeed = clamp((0.68 - metrics.edgeSharpness) / 0.52, 0, 1);
    const clarityNeed = clamp(0.35 + hazeNeed * 0.4 + softnessNeed * 0.35, 0.35, 1);
    const noiseGuard =
      metrics.noiseLevel > 0.36 ? clamp(1 - (metrics.noiseLevel - 0.36) / 0.52, 0.48, 1) : 1;

    params.localContrast = clamp(
      lerp(0.22, 0.44, clarityNeed) * noiseGuard * profile.localContrast * sClarity,
      0,
      0.72,
    );
    params.clarity = clamp(
      lerp(0.28, 0.58, clarityNeed) * noiseGuard * profile.clarity * sClarity,
      0,
      0.98,
    );

    clarityMag = clamp((params.localContrast / 0.5 + params.clarity / 0.72) * 0.5, 0, 1);
    clarityDetail = `3D Clarity +${Math.round(params.localContrast * 100)}%`;
    if (clarityMag >= 0.35 && headlineNotes.length < 3) {
      headlineNotes.push('sculpted 3D clarity');
    }
  }
  badges.push({
    pillar: 'clarity',
    label: 'Clarity',
    detail: clarityDetail,
    magnitude: sClarity > 0 ? classifyMagnitude(clarityMag) : 'none',
  });

  // 5. Multi-Scale Detail (5x5 micro-detail) + Contrast-Adaptive Sharpness (CAS)
  let sharpDetail = 'Off';
  let sharpMag = 0;

  if (sSharp > 0) {
    const softnessNeed = clamp((0.78 - metrics.edgeSharpness) / 0.58, 0.25, 1);
    const noiseGuard =
      metrics.noiseLevel > 0.24 ? clamp(1 - (metrics.noiseLevel - 0.24) / 0.65, 0.42, 1) : 1;

    params.microDetail = clamp(
      lerp(0.22, 0.46, softnessNeed) * noiseGuard * profile.detail * sSharp,
      0,
      0.82,
    );
    params.sharpness = clamp(
      lerp(0.34, 0.62, softnessNeed) * noiseGuard * profile.sharp * sSharp,
      0,
      0.95,
    );

    sharpMag = clamp(params.sharpness / 0.72, 0, 1);
    sharpDetail = `Crisp detail +${Math.round(params.sharpness * 100)}%`;
    if (sharpMag >= 0.35 && headlineNotes.length < 4) {
      headlineNotes.push('razor-sharp detail');
    }
  }
  badges.push({
    pillar: 'sharpness',
    label: 'Sharpness',
    detail: sharpDetail,
    magnitude: sSharp > 0 ? classifyMagnitude(sharpMag) : 'none',
  });

  // 6. Adaptive Denoise (hqdn3d) + Codec Mosquito Pre-Polish + Compression Debanding (deband)
  let denoiseDetail = 'Off';
  let denoiseMag = 0;

  if (sDenoise > 0) {
    const forceCleanup = presetKey === 'lowlight';
    if (metrics.noiseLevel > 0.06 || forceCleanup) {
      const nAmt = clamp((metrics.noiseLevel - 0.06) / 0.7, forceCleanup ? 0.24 : 0.12, 1);
      params.denoise.lumaSpatial = clamp(lerp(0.65, 3.4, nAmt) * profile.denoise * sDenoise, 0, 5.6);
      params.denoise.chromaSpatial = clamp(lerp(0.55, 2.6, nAmt) * profile.denoise * sDenoise, 0, 4.4);
      params.denoise.lumaTemporal = clamp(lerp(0.85, 4.1, nAmt) * profile.denoise * sDenoise, 0, 6.6);
      params.denoise.chromaTemporal = clamp(lerp(0.65, 3.1, nAmt) * profile.denoise * sDenoise, 0, 5.0);

      params.deband = clamp(lerp(0.012, 0.024, nAmt) * profile.deband * sDenoise, 0.008, 0.028);

      denoiseMag = clamp(nAmt * profile.denoise * sDenoise, 0, 1);
      denoiseDetail =
        nAmt > 0.55
          ? 'Strong denoise + deband'
          : nAmt > 0.25
            ? 'Denoise + deband'
            : 'Light cleanup + deband';
      if (denoiseMag >= 0.32 && headlineNotes.length < 4) {
        headlineNotes.push('cleaned grain & banding');
      }
    } else {
      // Gentle codec mosquito-noise pre-polish + deband so 3D clarity and CAS never amplify H.264 artifacts
      params.denoise.lumaSpatial = clamp(0.45 * profile.denoise * sDenoise, 0, 1.2);
      params.denoise.chromaSpatial = clamp(0.65 * profile.denoise * sDenoise, 0, 1.5);
      params.denoise.lumaTemporal = clamp(0.75 * profile.denoise * sDenoise, 0, 1.8);
      params.denoise.chromaTemporal = clamp(0.85 * profile.denoise * sDenoise, 0, 1.8);
      params.deband = clamp(0.012 * profile.deband * sDenoise, 0.006, 0.02);
      denoiseDetail = 'Codec polish + deband';
      denoiseMag = clamp(0.2 * profile.deband * sDenoise, 0, 1);
    }
  }
  badges.push({
    pillar: 'denoise',
    label: 'Denoise',
    detail: denoiseDetail,
    magnitude: sDenoise > 0 ? classifyMagnitude(denoiseMag) : 'none',
  });

  const filterChain = buildFfmpegFilterChain(params);
  const summaryHeadline = formatHeadline(profile.label, headlineNotes, clampedStrength);

  return {
    settings: {
      strength: clampedStrength,
      preset: presetKey,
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

function formatHeadline(presetLabel: string, notes: string[], strength: number): string {
  const pct = Math.round(clamp(strength, 0, MAX_STRENGTH));
  if (notes.length === 0) {
    return `${presetLabel} look applied at ${pct}% strength across tone, color, clarity, and detail.`;
  }
  if (notes.length === 1) {
    const first = notes[0][0].toUpperCase() + notes[0].slice(1);
    return `${presetLabel}: ${first} at ${pct}% strength.`;
  }
  const head = notes.slice(0, -1).join(', ');
  const tail = notes[notes.length - 1];
  const sentence = `${head}, and ${tail}`;
  return `${presetLabel}: ${sentence[0].toUpperCase() + sentence.slice(1)}.`;
}
