import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STRENGTH,
  createDefaultEnhancementSettings,
  solveEnhancementRecipe,
} from '../src/shared/enhancementRecipe';
import { buildFfmpegFilterChain, formatFilterNum, sanitizeCurves } from '../src/shared/filterGraph';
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

describe('solveEnhancementRecipe', () => {
  it('returns identity params and empty filterChain at 0% strength', () => {
    const recipe = solveEnhancementRecipe(
      makeMetrics({ medianLuma: 0.18, shadowRatio: 0.7 }),
      createDefaultEnhancementSettings(0),
    );
    expect(recipe.filterChain).toBe('');
    expect(recipe.params.eq.gamma).toBe(1);
    expect(recipe.params.eq.contrast).toBe(1);
    expect(recipe.params.sharpness).toBe(0);
    expect(recipe.params.clarity).toBe(0);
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
    expect(recipe.params.eq.gamma).toBeGreaterThan(1.1);
    expect(recipe.params.curves.y25).toBeGreaterThan(0.26);
    expect(recipe.filterChain).toContain('eq=');
    expect(recipe.filterChain).toContain('curves=');
    expect(recipe.badges.find((b) => b.pillar === 'lighting')?.detail).toMatch(/Shadow lift/);
  });

  it('cuts haze and expands contrast on washed-out footage', () => {
    const hazy = makeMetrics({
      p02Luma: 0.26,
      p98Luma: 0.68,
      dynamicRange: 0.42,
      lumaStdDev: 0.1,
    });
    const recipe = solveEnhancementRecipe(hazy, createDefaultEnhancementSettings(80));
    expect(recipe.params.curves.y0).toBeLessThanOrEqual(0.01);
    expect(recipe.params.curves.y25).toBeLessThan(0.25);
    expect(recipe.params.eq.contrast).toBeGreaterThan(1.1);
    expect(recipe.badges.find((b) => b.pillar === 'contrast')?.detail).toMatch(/haze|Range/);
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

  it('activates hqdn3d before sharpening on noisy videos', () => {
    const noisy = makeMetrics({ noiseLevel: 0.48, edgeSharpness: 0.3 });
    const recipe = solveEnhancementRecipe(noisy, createDefaultEnhancementSettings(75));
    expect(recipe.params.denoise.lumaSpatial).toBeGreaterThan(0.5);
    const denoiseIdx = recipe.filterChain.indexOf('hqdn3d=');
    const sharpIdx = recipe.filterChain.indexOf('cas=');
    expect(denoiseIdx).toBeGreaterThan(-1);
    expect(sharpIdx).toBeGreaterThan(denoiseIdx);
  });

  it('scales enhancement intensity monotonically from 25% -> 75% -> 100%', () => {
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

    expect(r75.params.eq.gamma).toBeGreaterThan(r25.params.eq.gamma);
    expect(r100.params.eq.gamma).toBeGreaterThan(r75.params.eq.gamma);
    expect(r75.params.sharpness).toBeGreaterThan(r25.params.sharpness);
    expect(r100.params.sharpness).toBeGreaterThan(r75.params.sharpness);
    expect(r75.params.vibrance).toBeGreaterThan(r25.params.vibrance);
    expect(r100.params.vibrance).toBeGreaterThan(r75.params.vibrance);
  });

  it('respects individual disabled pillar overrides without affecting other pillars', () => {
    const m = makeMetrics({ medianLuma: 0.22, shadowRatio: 0.65, edgeSharpness: 0.25 });
    const settings = createDefaultEnhancementSettings(80);
    settings.overrides.enabled.lighting = false;
    settings.overrides.enabled.sharpness = false;
    const recipe = solveEnhancementRecipe(m, settings);

    expect(recipe.params.eq.gamma).toBe(1);
    expect(recipe.params.eq.brightness).toBe(0);
    expect(recipe.params.sharpness).toBe(0);
    expect(recipe.params.clarity).toBeGreaterThan(0);
    expect(recipe.params.vibrance).toBeGreaterThan(0);
  });

  it('always produces strictly monotonic curve control points and clean filter syntax', () => {
    const extremes = [
      makeMetrics({ medianLuma: 0.05, shadowRatio: 0.99, p02Luma: 0, p98Luma: 0.3 }),
      makeMetrics({ medianLuma: 0.95, highlightRatio: 0.9, p02Luma: 0.6, p98Luma: 1 }),
    ];
    for (const m of extremes) {
      const recipe = solveEnhancementRecipe(m, createDefaultEnhancementSettings(100));
      const { y0, y25, y50, y75, y1 } = recipe.params.curves;
      expect(y0).toBeGreaterThanOrEqual(0);
      expect(y25).toBeGreaterThanOrEqual(y0);
      expect(y50).toBeGreaterThanOrEqual(y25);
      expect(y75).toBeGreaterThanOrEqual(y50);
      expect(y1).toBeGreaterThanOrEqual(y75);
      expect(y1).toBeLessThanOrEqual(1);
      expect(recipe.filterChain).not.toMatch(/NaN|Infinity|(?:^|[=:\s',/])-0(?:[:,\s']|$)|\de-/i);
    }
  });
});

describe('filterGraph helpers', () => {
  it('formats numbers cleanly without negative zero', () => {
    expect(formatFilterNum(-0)).toBe('0');
    expect(formatFilterNum(-0.00001, 4)).toBe('0');
    expect(formatFilterNum(1.2500, 4)).toBe('1.25');
  });

  it('clamps non-monotonic curves cleanly', () => {
    const c = sanitizeCurves({ y0: 0.5, y25: 0.1, y50: 0.05, y75: 0.02, y1: 0.2 });
    expect(c.y25).toBeGreaterThan(c.y0);
    expect(c.y50).toBeGreaterThan(c.y25);
    expect(c.y75).toBeGreaterThan(c.y50);
    expect(c.y1).toBeGreaterThan(c.y75);
  });

  it('adds even-dimension scale filter when requested on export', () => {
    const recipe = solveEnhancementRecipe(makeMetrics(), createDefaultEnhancementSettings(60));
    const chain = buildFfmpegFilterChain(recipe.params, { ensureEvenDimensions: true });
    expect(chain.startsWith('scale=trunc(iw/2)*2:trunc(ih/2)*2,')).toBe(true);
  });
});
