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
  renderPreviewPair,
} from '../src/main/engines/previewRenderer';
import { requireMediaToolPath } from '../src/main/engines/toolResolver';
import { analyzeVideo } from '../src/main/engines/videoAnalyzer';
import { exportEnhancedVideo } from '../src/main/engines/videoExporter';
import { probeVideo } from '../src/main/engines/videoProbe';

const execFileAsync = promisify(execFile);

let tmpDir = '';
let defectiveVideoPath = '';
let oddVideoPath = '';
let ffmpegPath = '';

beforeAll(async () => {
  ffmpegPath = await requireMediaToolPath('ffmpeg');
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lumaforge-int-'));
  defectiveVideoPath = path.join(tmpDir, 'defective-input.mp4');
  oddVideoPath = path.join(tmpDir, 'odd-dims.mkv');

  // Generate a 2s 640x360 synthetic clip intentionally degraded:
  // underexposed, washed-out contrast, moderate warm cast, slightly soft, with audio track.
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
      'gblur=sigma=1.8,eq=brightness=-0.06:contrast=0.62:saturation=0.28,colorbalance=rm=0.12:bm=-0.12',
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
}, 45_000);

afterAll(async () => {
  await cleanupPreviewCache();
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('end-to-end FFmpeg video enhancement pipeline', () => {
  it('probes, analyzes, renders previews, exports enhanced MP4, and measurably improves picture quality', async () => {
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
        hardwareAcceleration: 'software',
        preserveMetadata: true,
      },
      (event) => progressEvents.push(event.percent),
    );

    expect(exportResult.outputPath).toBe(outputPath);
    expect((exportResult.outputSizeBytes ?? 0)).toBeGreaterThan(1000);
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
    // 4. Color cast reduced
    expect(Math.abs(afterMetrics.warmCoolBias)).toBeLessThan(
      Math.abs(beforeMetrics.warmCoolBias),
    );
  }, 60_000);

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
});
