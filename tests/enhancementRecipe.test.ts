import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRESET,
  DEFAULT_STRENGTH,
  MAX_STRENGTH,
  createDefaultEnhancementSettings,
  solveEnhancementRecipe,
} from '../src/shared/enhancementRecipe';
import {
  buildFfmpegFilterChain,
  computeOutputDimensions,
  formatFilterNum,
  sanitizeCurves,
} from '../src/shared/filterGraph';
import type { VideoVisualMetrics } from '../src/shared/types';

function makeMetrics(overrides: Partial<VideoVisualMetrics> = {}): VideoVisualMetrics {
  return {
    sampleCount: 5,
    sampleTimestampsSec: [1, 2, 3, 4, 5],
    meanLuma: 0.45,
    medianLuma: 0.45,
    p02Luma: 0.04,
    p05Luma: 0.08,
    p95Luma: 0.86,
    p98Luma: 0.92,
    dynamicRange: 0.88,
    lumaStdDev: 0.22,
    shadowRatio: 0.14,
    highlightRatio: 0.04,
    meanR: 0.45,
    meanG: 0.45,
    meanB: 0.45,
    warmCoolBias: 0,
    greenMagentaBias: 0,
    whiteBalanceConfidence: 0.9,
    meanSaturation: 0.3,
    p90Saturation: 0.62,
    edgeSharpness: 0.42,
    noiseLevel: 0.04,
    ...overrides,
  };
}

function parseCurvePoints(filterChain: string): Array<[number, number]> {
  const match = /curves=master='([^']+)'/.exec(filterChain);
  if (!match) return [];
  return match[1].split(' ').map((pair) => {
    const [x, y] = pair.split('/').map(Number);
    return [x, y];
  });
}

describe('solveEnhancementRecipe', () => {
  it('defaults to Supercharge preset at 80% and returns empty filterChain at 0% strength', () => {
    expect(DEFAULT_PRESET).toBe('supercharge');
    expect(DEFAULT_STRENGTH).toBe(80);
    expect(MAX_STRENGTH).toBe(125);
    const recipe = solveEnhancementRecipe(
      makeMetrics({ medianLuma: 0.18, shadowRatio: 0.7 }),
      createDefaultEnhancementSettings(0),
    );
    expect(recipe.filterChain).toBe('');
    expect(recipe.params.eq.gamma).toBe(1);
    expect(recipe.params.eq.contrast).toBe(1);
    expect(recipe.params.deband).toBe(0);
    expect(recipe.params.localContrast).toBe(0);
    expect(recipe.params.sharpness).toBe(0);
    expect(recipe.params.microDetail).toBe(0);
    expect(recipe.params.clarity).toBe(0);
  });

  it('delivers bold visible gains even on normal moderately exposed real-world videos', () => {
    const normal = makeMetrics({
      meanLuma: 0.48,
      medianLuma: 0.48,
      dynamicRange: 0.88,
      meanSaturation: 0.36,
      edgeSharpness: 0.42,
    });
    const recipe = solveEnhancementRecipe(normal, createDefaultEnhancementSettings());
    expect(recipe.params.eq.contrast).toBeGreaterThanOrEqual(1.16);
    expect(recipe.params.vibrance).toBeGreaterThanOrEqual(0.28);
    expect(recipe.params.localContrast).toBeGreaterThanOrEqual(0.25);
    expect(recipe.params.clarity).toBeGreaterThanOrEqual(0.35);
    expect(recipe.params.sharpness).toBeGreaterThanOrEqual(0.45);
    expect(recipe.filterChain).toContain('split=3[lf0][lf1][lf2];');
    expect(recipe.filterChain).toContain('gblur=sigma=22:planes=1');
    expect(recipe.filterChain).toContain('blend=c0_mode=grainextract');
    expect(recipe.filterChain).toContain('blend=c0_mode=overlay:c0_opacity=');
  });

  it('lifts dark shadows and increases gamma on underexposed videos', () => {
    const dark = makeMetrics({
      meanLuma: 0.2,
      medianLuma: 0.18,
      shadowRatio: 0.72,
      p98Luma: 0.65,
      dynamicRange: 0.6,
    });
    const recipe = solveEnhancementRecipe(dark, createDefaultEnhancementSettings(DEFAULT_STRENGTH));
    expect(recipe.params.eq.gamma).toBeGreaterThan(1.15);
    expect(recipe.params.curves.y22).toBeGreaterThan(0.24);
    expect(recipe.filterChain).toContain('eq=');
    expect(recipe.filterChain).toContain('curves=');
    expect(recipe.filterChain).toContain('gblur=sigma=22:planes=1');
    expect(recipe.filterChain).toContain('unsharp=13:13:');
    expect(recipe.filterChain).toContain('unsharp=5:5:');
    expect(recipe.filterChain).toContain('cas=strength=');
    expect(recipe.badges.find((b) => b.pillar === 'lighting')?.detail).toMatch(/Shadow lift/);
  });

  it('anchors hazy raised blacks with genuine levels xBlack > 0 and pulls dull whites down', () => {
    const hazy = makeMetrics({
      p02Luma: 0.26,
      p98Luma: 0.68,
      dynamicRange: 0.42,
      lumaStdDev: 0.1,
    });
    const recipe = solveEnhancementRecipe(hazy, createDefaultEnhancementSettings(80));
    expect(recipe.params.curves.xBlack).toBeGreaterThan(0.03);
    expect(recipe.params.curves.xWhite).toBeLessThan(0.95);
    expect(recipe.params.eq.contrast).toBeGreaterThan(1.15);
    expect(recipe.badges.find((b) => b.pillar === 'contrast')?.detail).toMatch(/Dehazed|Punch/);
  });

  it('neutralizes warm color casts with negative red / positive blue balance', () => {
    const warm = makeMetrics({
      warmCoolBias: 0.24,
      whiteBalanceConfidence: 0.9,
    });
    const recipe = solveEnhancementRecipe(warm, createDefaultEnhancementSettings(75));
    expect(recipe.params.colorbalance.rm).toBeLessThan(0);
    expect(recipe.params.colorbalance.bm).toBeGreaterThan(0);
    expect(recipe.filterChain).toContain('colorbalance=');
  });

  it('activates hqdn3d and deband before sharpening on noisy videos', () => {
    const noisy = makeMetrics({ noiseLevel: 0.48, edgeSharpness: 0.3 });
    const recipe = solveEnhancementRecipe(noisy, createDefaultEnhancementSettings(75));
    expect(recipe.params.denoise.lumaSpatial).toBeGreaterThan(0.5);
    expect(recipe.params.deband).toBeGreaterThan(0.008);
    const denoiseIdx = recipe.filterChain.indexOf('hqdn3d=');
    const debandIdx = recipe.filterChain.indexOf('deband=');
    const sharpIdx = recipe.filterChain.indexOf('cas=');
    expect(denoiseIdx).toBeGreaterThan(-1);
    expect(debandIdx).toBeGreaterThan(denoiseIdx);
    expect(sharpIdx).toBeGreaterThan(debandIdx);
  });

  it('scales enhancement intensity monotonically from 25% -> 75% -> 100% -> 125%', () => {
    const m = makeMetrics({
      medianLuma: 0.28,
      shadowRatio: 0.45,
      dynamicRange: 0.52,
      meanSaturation: 0.18,
      edgeSharpness: 0.22,
    });
    const r25 = solveEnhancementRecipe(m, createDefaultEnhancementSettings(25));
    const r75 = solveEnhancementRecipe(m, createDefaultEnhancementSettings(75));
    const r100 = solveEnhancementRecipe(m, createDefaultEnhancementSettings(100));
    const r125 = solveEnhancementRecipe(m, createDefaultEnhancementSettings(125));

    expect(r75.params.eq.gamma).toBeGreaterThan(r25.params.eq.gamma);
    expect(r100.params.eq.gamma).toBeGreaterThan(r75.params.eq.gamma);
    expect(r125.params.eq.gamma).toBeGreaterThan(r100.params.eq.gamma);

    expect(r75.params.localContrast).toBeGreaterThan(r25.params.localContrast);
    expect(r100.params.localContrast).toBeGreaterThan(r75.params.localContrast);
    expect(r125.params.localContrast).toBeGreaterThan(r100.params.localContrast);

    expect(r75.params.sharpness).toBeGreaterThan(r25.params.sharpness);
    expect(r100.params.sharpness).toBeGreaterThan(r75.params.sharpness);
    expect(r125.params.sharpness).toBeGreaterThanOrEqual(r100.params.sharpness);

    expect(r75.params.vibrance).toBeGreaterThan(r25.params.vibrance);
    expect(r100.params.vibrance).toBeGreaterThan(r75.params.vibrance);
    expect(r125.params.vibrance).toBeGreaterThanOrEqual(r100.params.vibrance);
  });

  it('differentiates Ultra Crisp, Supercharge, Natural Pro, Cinema HDR, and Low-Light Rescue modes', () => {
    const m = makeMetrics({
      medianLuma: 0.34,
      shadowRatio: 0.35,
      p02Luma: 0.09,
      p98Luma: 0.84,
      dynamicRange: 0.75,
      edgeSharpness: 0.34,
      noiseLevel: 0.18,
    });
    const ultraR = solveEnhancementRecipe(m, createDefaultEnhancementSettings(80, 'ultra'));
    const superR = solveEnhancementRecipe(m, createDefaultEnhancementSettings(80, 'supercharge'));
    const natR = solveEnhancementRecipe(m, createDefaultEnhancementSettings(80, 'natural'));
    const cinR = solveEnhancementRecipe(m, createDefaultEnhancementSettings(80, 'cinema'));
    const lowR = solveEnhancementRecipe(m, createDefaultEnhancementSettings(80, 'lowlight'));

    expect(ultraR.params.localContrast).toBeGreaterThan(superR.params.localContrast);
    expect(ultraR.params.clarity).toBeGreaterThan(superR.params.clarity);
    expect(ultraR.params.eq.contrast).toBeGreaterThan(superR.params.eq.contrast);

    expect(superR.params.localContrast).toBeGreaterThan(natR.params.localContrast);
    expect(superR.params.clarity).toBeGreaterThan(natR.params.clarity);
    expect(superR.params.sharpness).toBeGreaterThan(natR.params.sharpness);
    expect(superR.params.vibrance).toBeGreaterThan(natR.params.vibrance);
    expect(superR.params.eq.contrast).toBeGreaterThan(natR.params.eq.contrast);

    expect(cinR.params.colorbalance.bs).toBeGreaterThan(0);
    expect(cinR.params.colorbalance.rs).toBeLessThan(0);

    expect(lowR.params.eq.gamma).toBeGreaterThan(superR.params.eq.gamma);
    expect(lowR.params.denoise.lumaTemporal).toBeGreaterThan(natR.params.denoise.lumaTemporal);
  });

  it('respects individual disabled pillar overrides and per-pillar fine-tune bias sliders', () => {
    const m = makeMetrics({ medianLuma: 0.22, shadowRatio: 0.65, edgeSharpness: 0.25 });
    const settings = createDefaultEnhancementSettings(80);
    settings.overrides.enabled.lighting = false;
    settings.overrides.enabled.sharpness = false;
    const recipe = solveEnhancementRecipe(m, settings);

    expect(recipe.params.eq.gamma).toBe(1);
    expect(recipe.params.eq.brightness).toBe(0);
    expect(recipe.params.sharpness).toBe(0);
    expect(recipe.params.microDetail).toBe(0);
    expect(recipe.params.clarity).toBeGreaterThan(0);
    expect(recipe.params.vibrance).toBeGreaterThan(0);

    const sNeg = createDefaultEnhancementSettings(60, 'supercharge');
    sNeg.overrides.bias = { clarity: -1 };
    const sZero = createDefaultEnhancementSettings(60, 'supercharge');
    sZero.overrides.bias = { clarity: 0 };
    const sPos = createDefaultEnhancementSettings(60, 'supercharge');
    sPos.overrides.bias = { clarity: 1 };

    const rNeg = solveEnhancementRecipe(m, sNeg);
    const rZero = solveEnhancementRecipe(m, sZero);
    const rPos = solveEnhancementRecipe(m, sPos);
    expect(rZero.params.localContrast).toBeGreaterThan(rNeg.params.localContrast);
    expect(rPos.params.localContrast).toBeGreaterThan(rZero.params.localContrast);
  });

  it('always emits strictly increasing x and monotonic non-decreasing y curve points even at 125% Ultra', () => {
    const extremes = [
      makeMetrics({ medianLuma: 0.05, shadowRatio: 0.99, p02Luma: 0, p98Luma: 0.3 }),
      makeMetrics({ medianLuma: 0.95, highlightRatio: 0.9, p02Luma: 0.6, p98Luma: 1 }),
      makeMetrics({ p02Luma: 0.35, p98Luma: 0.65, dynamicRange: 0.3 }),
    ];
    for (const m of extremes) {
      const recipe = solveEnhancementRecipe(m, createDefaultEnhancementSettings(125, 'ultra'));
      const pts = parseCurvePoints(recipe.filterChain);
      expect(pts.length).toBeGreaterThanOrEqual(5);
      for (let i = 1; i < pts.length; i += 1) {
        expect(pts[i][0]).toBeGreaterThan(pts[i - 1][0]);
        expect(pts[i][1]).toBeGreaterThanOrEqual(pts[i - 1][1]);
      }
      expect(recipe.filterChain).not.toMatch(/NaN|Infinity|(?:^|[=:\s',/])-0(?:[:,\s']|$)|\de-/i);
    }
  });
});

describe('filterGraph helpers', () => {
  it('formats numbers cleanly without negative zero', () => {
    expect(formatFilterNum(-0)).toBe('0');
    expect(formatFilterNum(-0.00001, 4)).toBe('0');
    expect(formatFilterNum(1.25, 4)).toBe('1.25');
  });

  it('sanitizes inverted curve control points cleanly', () => {
    const c = sanitizeCurves({ xBlack: 0.5, y22: 0.5, y50: 0.1, y78: 0.2, xWhite: 0.2 });
    expect(c.xBlack).toBeLessThan(0.22);
    expect(c.xWhite).toBeGreaterThan(0.78);
    expect(c.y50).toBeGreaterThan(c.y22);
    expect(c.y78).toBeGreaterThan(c.y50);
  });

  it('computes smart Lanczos upscale dimensions without downscaling larger sources', () => {
    expect(computeOutputDimensions(640, 360, '1080p')).toEqual({
      width: 1920,
      height: 1080,
      didUpscale: true,
    });
    expect(computeOutputDimensions(1920, 1080, '4k')).toEqual({
      width: 3840,
      height: 2160,
      didUpscale: true,
    });
    expect(computeOutputDimensions(3840, 2160, '1080p')).toEqual({
      width: 3840,
      height: 2160,
      didUpscale: false,
    });
    expect(computeOutputDimensions(540, 960, '1080p')).toEqual({
      width: 1080,
      height: 1920,
      didUpscale: true,
    });
  });

  it('places upscale filter after deband/denoise and before 3D localContrast/clarity/detail/cas', () => {
    const recipe = solveEnhancementRecipe(
      makeMetrics({ noiseLevel: 0.3 }),
      createDefaultEnhancementSettings(80, 'supercharge'),
    );
    const chain = buildFfmpegFilterChain(recipe.params, {
      upscale: '1080p',
      sourceWidth: 640,
      sourceHeight: 360,
    });
    const denoiseIdx = chain.indexOf('hqdn3d=');
    const scaleIdx = chain.indexOf('scale=1920:1080:flags=lanczos');
    const localContrastIdx = chain.indexOf('gblur=sigma=22:planes=1');
    const clarityIdx = chain.indexOf('unsharp=13:13:');
    const casIdx = chain.indexOf('cas=strength=');
    expect(scaleIdx).toBeGreaterThan(denoiseIdx);
    expect(localContrastIdx).toBeGreaterThan(scaleIdx);
    expect(clarityIdx).toBeGreaterThan(localContrastIdx);
    expect(casIdx).toBeGreaterThan(clarityIdx);
  });
});
