import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_STRENGTH,
  createDefaultEnhancementSettings,
  solveEnhancementRecipe,
} from '../src/shared/enhancementRecipe';
import {
  cleanupPreviewCache,
  renderMotionPreview,
  renderPreviewPair,
} from '../src/main/engines/previewRenderer';
import { requireMediaToolPath } from '../src/main/engines/toolResolver';
import { analyzeVideo } from '../src/main/engines/videoAnalyzer';
import { exportEnhancedVideo } from '../src/main/engines/videoExporter';
import { probeVideo } from '../src/main/engines/videoProbe';

const execFileAsync = promisify(execFile);

let tmpDir = '';
let defectiveVideoPath = '';
let warmCastVideoPath = '';
let flatColorVideoPath = '';
let oddVideoPath = '';
let tenbitVideoPath = '';
let ffmpegPath = '';

beforeAll(async () => {
  ffmpegPath = await requireMediaToolPath('ffmpeg');
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lumaforge-int-'));
  defectiveVideoPath = path.join(tmpDir, 'defective-input.mp4');
  warmCastVideoPath = path.join(tmpDir, 'warmcast-input.mp4');
  flatColorVideoPath = path.join(tmpDir, 'flatcolor-input.mp4');
  oddVideoPath = path.join(tmpDir, 'odd-dims.mkv');
  tenbitVideoPath = path.join(tmpDir, 'tenbit-input.mkv');

  // Generate a 2s 640x360 synthetic clip intentionally degraded:
  // underexposed, washed-out contrast, desaturated, slightly soft, with audio track.
  await execFileAsync(
    ffmpegPath,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=24:duration=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=2',
      '-vf',
      'gblur=sigma=1.8,eq=brightness=-0.16:gamma=0.80:contrast=0.58:saturation=0.35',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      defectiveVideoPath,
    ],
    { timeout: 30_000 },
  );

  // Dedicated warm-cast fixture with moderate saturation so white-balance confidence is high
  await execFileAsync(
    ffmpegPath,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=24:duration=1.5',
      '-vf',
      'eq=saturation=0.12,colorbalance=rm=0.28:bm=-0.28',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      warmCastVideoPath,
    ],
    { timeout: 30_000 },
  );

  // Dedicated well-exposed desaturated fixture (no crushed blacks inflating HSV saturation)
  await execFileAsync(
    ffmpegPath,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=320x180:rate=15:duration=1',
      '-vf',
      'eq=saturation=0.20',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      flatColorVideoPath,
    ],
    { timeout: 20_000 },
  );

  // Generate a tiny odd-dimension clip (321x241) inside MKV using rgb24 (yuv420p rounds odd dimensions)
  await execFileAsync(
    ffmpegPath,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x444444:s=321x241:r=15:d=1,format=rgb24',
      '-c:v',
      'ffv1',
      '-pix_fmt',
      'bgr0',
      oddVideoPath,
    ],
    { timeout: 20_000 },
  );

  // Generate a real 10-bit clip (yuv420p10le) matching iPhone HDR / ProRes / 10-bit camera inputs
  await execFileAsync(
    ffmpegPath,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=320x180:rate=15:duration=1',
      '-c:v',
      'ffv1',
      '-pix_fmt',
      'yuv420p10le',
      tenbitVideoPath,
    ],
    { timeout: 20_000 },
  );
}, 45_000);

afterAll(async () => {
  await cleanupPreviewCache();
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('end-to-end FFmpeg video enhancement pipeline', () => {
  it('probes, analyzes, renders previews, exports enhanced MP4, and measurably improves exposure, contrast, and sharpness', async () => {
    const probe = await probeVideo(defectiveVideoPath);
    expect(probe.width).toBe(640);
    expect(probe.height).toBe(360);
    expect(probe.hasAudio).toBe(true);
    expect(probe.durationSec).toBeGreaterThan(1.5);

    const beforeMetrics = await analyzeVideo(defectiveVideoPath, probe);
    expect(beforeMetrics.sampleCount).toBeGreaterThanOrEqual(3);

    const recipe = solveEnhancementRecipe(
      beforeMetrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH),
    );
    expect(recipe.filterChain.length).toBeGreaterThan(0);

    // Preview rendering at strength 0% (passthrough) and 75% (auto)
    const zeroRecipe = solveEnhancementRecipe(
      beforeMetrics,
      createDefaultEnhancementSettings(0),
    );
    const previewZero = await renderPreviewPair(defectiveVideoPath, 1.0, zeroRecipe);
    expect(previewZero.originalDataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(previewZero.enhancedDataUrl).toBe(previewZero.originalDataUrl);

    const previewAuto = await renderPreviewPair(defectiveVideoPath, 1.0, recipe);
    expect(previewAuto.enhancedDataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(previewAuto.enhancedDataUrl).not.toBe(previewAuto.originalDataUrl);

    // Full export (software encoder for deterministic cross-platform CI verification)
    const outputPath = path.join(tmpDir, 'enhanced-output.mp4');
    const progressEvents: number[] = [];
    const exportResult = await exportEnhancedVideo(
      {
        inputPath: defectiveVideoPath,
        outputPath,
        probe,
        recipe,
        quality: 'balanced',
        codec: 'h264',
        upscale: 'original',
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      (event) => progressEvents.push(event.percent),
    );

    expect(exportResult.outputPath).toBe(outputPath);
    expect(exportResult.outputSizeBytes ?? 0).toBeGreaterThan(1000);
    expect(progressEvents.length).toBeGreaterThan(0);

    const afterProbe = await probeVideo(outputPath);
    expect(afterProbe.width).toBe(640);
    expect(afterProbe.height).toBe(360);
    expect(afterProbe.hasAudio).toBe(true);

    const afterMetrics = await analyzeVideo(outputPath, afterProbe);

    // Objective improvements vs degraded source:
    // 1. Exposure moved closer to balanced target (~0.47)
    expect(Math.abs(afterMetrics.medianLuma - 0.47)).toBeLessThan(
      Math.abs(beforeMetrics.medianLuma - 0.47),
    );
    // 2. Dynamic range / contrast expanded
    expect(afterMetrics.dynamicRange).toBeGreaterThan(beforeMetrics.dynamicRange);
    // 3. Edge sharpness increased
    expect(afterMetrics.edgeSharpness).toBeGreaterThan(beforeMetrics.edgeSharpness);
  }, 60_000);

  it('enriches muted color saturation on a well-exposed desaturated clip', async () => {
    const probe = await probeVideo(flatColorVideoPath);
    const beforeMetrics = await analyzeVideo(flatColorVideoPath, probe);
    const recipe = solveEnhancementRecipe(
      beforeMetrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH),
    );
    const outputPath = path.join(tmpDir, 'flatcolor-enhanced.mp4');
    const res = await exportEnhancedVideo(
      {
        inputPath: flatColorVideoPath,
        outputPath,
        probe,
        recipe,
        quality: 'compact',
        codec: 'h264',
        upscale: 'original',
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      () => undefined,
    );
    expect(res.outputPath).toBe(outputPath);
    const afterProbe = await probeVideo(outputPath);
    const afterMetrics = await analyzeVideo(outputPath, afterProbe);
    expect(afterMetrics.meanSaturation).toBeGreaterThan(beforeMetrics.meanSaturation);
  }, 45_000);

  it('neutralizes a warm color cast after full FFmpeg export', async () => {
    const probe = await probeVideo(warmCastVideoPath);
    const beforeMetrics = await analyzeVideo(warmCastVideoPath, probe);
    expect(beforeMetrics.warmCoolBias).toBeGreaterThan(0.1);

    const recipe = solveEnhancementRecipe(
      beforeMetrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH),
    );
    expect(recipe.params.colorbalance.rm).toBeLessThan(0);
    expect(recipe.params.colorbalance.bm).toBeGreaterThan(0);

    const outputPath = path.join(tmpDir, 'warmcast-enhanced.mp4');
    const res = await exportEnhancedVideo(
      {
        inputPath: warmCastVideoPath,
        outputPath,
        probe,
        recipe,
        quality: 'balanced',
        codec: 'h264',
        upscale: 'original',
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      () => undefined,
    );

    expect(res.outputPath).toBe(outputPath);
    const afterProbe = await probeVideo(outputPath);
    const afterMetrics = await analyzeVideo(outputPath, afterProbe);
    expect(Math.abs(afterMetrics.warmCoolBias)).toBeLessThan(
      Math.abs(beforeMetrics.warmCoolBias),
    );
  }, 45_000);

  it('safely handles odd-dimension videos by rounding to even dimensions for H.264 yuv420p export', async () => {
    const probe = await probeVideo(oddVideoPath);
    expect(probe.width % 2).toBe(1);
    expect(probe.height % 2).toBe(1);

    const metrics = await analyzeVideo(oddVideoPath, probe);
    const recipe = solveEnhancementRecipe(metrics, createDefaultEnhancementSettings(50));
    const outputPath = path.join(tmpDir, 'odd-enhanced.mp4');

    const res = await exportEnhancedVideo(
      {
        inputPath: oddVideoPath,
        outputPath,
        probe,
        recipe,
        quality: 'compact',
        codec: 'h264',
        upscale: 'original',
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      () => undefined,
    );

    expect(res.outputPath).toBe(outputPath);
    const outProbe = await probeVideo(outputPath);
    expect(outProbe.width % 2).toBe(0);
    expect(outProbe.height % 2).toBe(0);
  }, 45_000);

  it('probes, analyzes, previews, and exports 10-bit video inputs without PPM bit-depth errors', async () => {
    const probe = await probeVideo(tenbitVideoPath);
    expect(probe.pixelFormat).toContain('10');

    const metrics = await analyzeVideo(tenbitVideoPath, probe);
    expect(metrics.sampleCount).toBeGreaterThanOrEqual(1);

    const recipe = solveEnhancementRecipe(
      metrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH),
    );
    const preview = await renderPreviewPair(tenbitVideoPath, 0.5, recipe);
    expect(preview.originalDataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(preview.enhancedDataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);

    const outputPath = path.join(tmpDir, 'tenbit-enhanced.mp4');
    const res = await exportEnhancedVideo(
      {
        inputPath: tenbitVideoPath,
        outputPath,
        probe,
        recipe,
        quality: 'compact',
        codec: 'h264',
        upscale: 'original',
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      () => undefined,
    );

    expect(res.outputPath).toBe(outputPath);
    const outProbe = await probeVideo(outputPath);
    expect(outProbe.pixelFormat).toBe('yuv420p');
    expect(outProbe.width).toBe(320);
    expect(outProbe.height).toBe(180);
  }, 45_000);

  it('delivers stronger dynamic range and sharpness in Supercharge vs Natural Pro mode', async () => {
    const probe = await probeVideo(defectiveVideoPath);
    const beforeMetrics = await analyzeVideo(defectiveVideoPath, probe);

    const superRecipe = solveEnhancementRecipe(
      beforeMetrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH, 'supercharge'),
    );
    const natRecipe = solveEnhancementRecipe(
      beforeMetrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH, 'natural'),
    );

    const superOut = path.join(tmpDir, 'supercharge-out.mp4');
    const natOut = path.join(tmpDir, 'natural-out.mp4');

    await exportEnhancedVideo(
      {
        inputPath: defectiveVideoPath,
        outputPath: superOut,
        probe,
        recipe: superRecipe,
        quality: 'compact',
        codec: 'h264',
        upscale: 'original',
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      () => undefined,
    );
    await exportEnhancedVideo(
      {
        inputPath: defectiveVideoPath,
        outputPath: natOut,
        probe,
        recipe: natRecipe,
        quality: 'compact',
        codec: 'h264',
        upscale: 'original',
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      () => undefined,
    );

    const superMetrics = await analyzeVideo(superOut, await probeVideo(superOut));
    const natMetrics = await analyzeVideo(natOut, await probeVideo(natOut));

    expect(superMetrics.dynamicRange).toBeGreaterThanOrEqual(natMetrics.dynamicRange);
    expect(superMetrics.edgeSharpness).toBeGreaterThan(natMetrics.edgeSharpness);
  }, 60_000);

  it('upscales smaller video cleanly to 1920x1080 with Lanczos when upscale is set to 1080p', async () => {
    const probe = await probeVideo(flatColorVideoPath);
    expect(probe.width).toBe(320);
    expect(probe.height).toBe(180);

    const metrics = await analyzeVideo(flatColorVideoPath, probe);
    const recipe = solveEnhancementRecipe(
      metrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH, 'supercharge'),
    );
    const outputPath = path.join(tmpDir, 'upscaled-1080p.mp4');
    await exportEnhancedVideo(
      {
        inputPath: flatColorVideoPath,
        outputPath,
        probe,
        recipe,
        quality: 'compact',
        codec: 'h264',
        upscale: '1080p',
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      () => undefined,
    );

    const outProbe = await probeVideo(outputPath);
    expect(outProbe.width).toBe(1920);
    expect(outProbe.height).toBe(1080);
  }, 60_000);

  it('renders a looping split-screen H.264 motion preview clip via filter_complex', async () => {
    const probe = await probeVideo(defectiveVideoPath);
    const metrics = await analyzeVideo(defectiveVideoPath, probe);
    const recipe = solveEnhancementRecipe(
      metrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH, 'supercharge'),
    );

    const preview = await renderPreviewPair(defectiveVideoPath, 1.0, recipe, 'original', false);
    expect(preview.deltaStats).toBeDefined();

    const motion = await renderMotionPreview(defectiveVideoPath, 1.0, recipe, false);
    expect(motion.videoDataUrl.startsWith('data:video/mp4;base64,')).toBe(true);
    expect(motion.videoDataUrl.length).toBeGreaterThan(2000);
    expect(motion.durationSec).toBeGreaterThan(0);
  }, 60_000);
});
