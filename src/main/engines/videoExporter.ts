import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildFfmpegFilterChain,
  computeOutputDimensions,
} from '../../shared/filterGraph';
import type {
  EncoderAvailability,
  ExportCodec,
  ExportProgressEvent,
  ExportQuality,
  ExportRequest,
  ExportResult,
  UpscaleTarget,
  VideoProbeInfo,
} from '../../shared/types';
import {
  detectAvailableEncoders,
  detectFilterCapabilities,
  requireMediaToolPath,
} from './toolResolver';
import { HDR_TONEMAP_PREFIX } from './previewRenderer';

let activeExportProc: ChildProcess | null = null;
let exportCanceled = false;

const MP4_COPYABLE_AUDIO = new Set(['aac', 'mp3', 'alac', 'ac3', 'eac3', 'mp2']);

export function cancelActiveExport(): boolean {
  if (!activeExportProc) return false;
  exportCanceled = true;
  activeExportProc.kill('SIGTERM');
  return true;
}

function chooseCrf(codec: ExportCodec, quality: ExportQuality): number {
  if (codec === 'hevc') {
    if (quality === 'compact') return 26;
    if (quality === 'maximum') return 18;
    return 22;
  }
  if (quality === 'compact') return 23;
  if (quality === 'maximum') return 16;
  return 19;
}

function computeTargetBitrateKbps(
  probe: VideoProbeInfo,
  codec: ExportCodec,
  quality: ExportQuality,
  upscale: UpscaleTarget,
): number {
  const outDims = computeOutputDimensions(probe.width, probe.height, upscale);
  const pixels = Math.max(1, outDims.width * outDims.height);
  const fpsFactor = Math.max(0.75, Math.min(2.0, (probe.fps || 30) / 30));
  const codecFactor = codec === 'hevc' ? 0.68 : 1.0;

  let baseBpsPerPixel = 0.22;
  if (quality === 'compact') baseBpsPerPixel = 0.13;
  if (quality === 'maximum') baseBpsPerPixel = 0.36;

  const estimatedKbps = Math.round((pixels * 30 * fpsFactor * baseBpsPerPixel * codecFactor) / 1000);
  const sourceKbps = probe.bitrateBps ? Math.round((probe.bitrateBps * codecFactor) / 1000) : 0;

  let target = estimatedKbps;
  if (sourceKbps > 0 && !outDims.didUpscale) {
    const multiplier = quality === 'compact' ? 0.9 : quality === 'maximum' ? 1.8 : 1.35;
    if (quality === 'compact') {
      target = Math.max(estimatedKbps * 0.75, Math.min(estimatedKbps * 1.45, sourceKbps * multiplier));
    } else {
      // Never let a low-bitrate source drag balanced/maximum exports below clean detail headroom
      target = Math.max(estimatedKbps, Math.min(estimatedKbps * 1.6, sourceKbps * multiplier));
    }
  }

  return Math.round(Math.max(1800, Math.min(120_000, target)));
}

interface EncoderPlan {
  encoder: string;
  label: string;
  isHardware: boolean;
  args: string[];
}

function buildEncoderPlan(
  request: ExportRequest,
  encoders: EncoderAvailability,
  forceSoftware: boolean,
): EncoderPlan {
  const { codec, quality, probe, upscale, hardwareAcceleration } = request;
  const allowHw =
    !forceSoftware &&
    hardwareAcceleration === 'auto' &&
    process.platform === 'darwin';

  if (allowHw && codec === 'hevc' && encoders.hevcVideoToolbox) {
    const kbps = computeTargetBitrateKbps(probe, codec, quality, upscale);
    return {
      encoder: 'hevc_videotoolbox',
      label: 'Apple VideoToolbox HEVC',
      isHardware: true,
      args: [
        '-c:v',
        'hevc_videotoolbox',
        '-allow_sw',
        '1',
        '-b:v',
        `${kbps}k`,
        '-tag:v',
        'hvc1',
      ],
    };
  }

  if (allowHw && codec === 'h264' && encoders.h264VideoToolbox) {
    const kbps = computeTargetBitrateKbps(probe, codec, quality, upscale);
    return {
      encoder: 'h264_videotoolbox',
      label: 'Apple VideoToolbox H.264',
      isHardware: true,
      args: [
        '-c:v',
        'h264_videotoolbox',
        '-allow_sw',
        '1',
        '-profile:v',
        'high',
        '-b:v',
        `${kbps}k`,
      ],
    };
  }

  if (codec === 'hevc' && encoders.libx265) {
    const crf = chooseCrf('hevc', quality);
    const preset = quality === 'compact' ? 'faster' : quality === 'maximum' ? 'medium' : 'fast';
    return {
      encoder: 'libx265',
      label: 'Software x265 (HEVC)',
      isHardware: false,
      args: ['-c:v', 'libx265', '-preset', preset, '-crf', String(crf), '-tag:v', 'hvc1'],
    };
  }

  const crf = chooseCrf('h264', quality);
  const preset = quality === 'compact' ? 'veryfast' : quality === 'maximum' ? 'slow' : 'medium';
  return {
    encoder: 'libx264',
    label: 'Software x264 (H.264)',
    isHardware: false,
    args: ['-c:v', 'libx264', '-profile:v', 'high', '-preset', preset, '-crf', String(crf)],
  };
}

function buildAudioArgs(probe: VideoProbeInfo, outputPath: string): string[] {
  if (!probe.hasAudio) {
    return ['-an'];
  }
  const ext = path.extname(outputPath).toLowerCase();
  const isMp4Family = ext === '.mp4' || ext === '.m4v' || ext === '.mov';
  const codec = (probe.audioCodec ?? '').toLowerCase();

  if (isMp4Family && MP4_COPYABLE_AUDIO.has(codec)) {
    return ['-c:a', 'copy'];
  }
  if (!isMp4Family && codec) {
    return ['-c:a', 'copy'];
  }
  return ['-c:a', 'aac', '-b:a', '192k'];
}

function runSingleExportAttempt(
  ffmpegPath: string,
  request: ExportRequest,
  tempPath: string,
  plan: EncoderPlan,
  useHdrTonemap: boolean,
  onProgress: (event: ExportProgressEvent) => void,
): Promise<{ ok: boolean; errorText: string }> {
  return new Promise((resolve) => {
    const needsEvenDims =
      request.probe.width % 2 !== 0 || request.probe.height % 2 !== 0;
    const rawFilterChain = buildFfmpegFilterChain(request.recipe.params, {
      ensureEvenDimensions: needsEvenDims,
      upscale: request.upscale,
      sourceWidth: request.probe.width,
      sourceHeight: request.probe.height,
    });

    const filterChain = useHdrTonemap
      ? rawFilterChain
        ? `${HDR_TONEMAP_PREFIX}${rawFilterChain}`
        : HDR_TONEMAP_PREFIX.slice(0, -1)
      : rawFilterChain;

    const args: string[] = [
      '-y',
      '-hide_banner',
      '-v',
      'error',
      '-i',
      request.inputPath,
    ];

    if (filterChain) {
      args.push('-vf', filterChain);
    }

    args.push(...plan.args, '-pix_fmt', 'yuv420p');
    if (useHdrTonemap) {
      args.push(
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
      );
    }
    args.push(...buildAudioArgs(request.probe, request.outputPath));

    if (request.preserveMetadata) {
      args.push('-map_metadata', '0');
    }

    const ext = path.extname(request.outputPath).toLowerCase();
    if (ext === '.mp4' || ext === '.m4v' || ext === '.mov') {
      args.push('-movflags', '+faststart');
    }

    args.push('-progress', 'pipe:1', '-nostats', tempPath);

    onProgress({
      percent: 0,
      currentTimeSec: 0,
      totalDurationSec: request.probe.durationSec,
      speed: null,
      etaSec: null,
      encoderLabel: plan.label,
      stage: 'preparing',
    });

    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    activeExportProc = child;

    const stderrChunks: Buffer[] = [];
    let progressBuf = '';
    let lastEmitMs = 0;
    let currentTimeSec = 0;
    let currentSpeed: number | null = null;
    const totalDur = Math.max(0.01, request.probe.durationSec);

    const emit = (force = false, stage: ExportProgressEvent['stage'] = 'encoding') => {
      const now = Date.now();
      if (!force && now - lastEmitMs < 100) return;
      lastEmitMs = now;
      const pct = Math.max(0, Math.min(99, (currentTimeSec / totalDur) * 100));
      const etaSec =
        currentSpeed && currentSpeed > 0.05
          ? Math.max(0, (totalDur - currentTimeSec) / currentSpeed)
          : null;
      onProgress({
        percent: Number(pct.toFixed(1)),
        currentTimeSec,
        totalDurationSec: request.probe.durationSec,
        speed: currentSpeed,
        etaSec,
        encoderLabel: plan.label,
        stage,
      });
    };

    child.stdout.on('data', (chunk: Buffer) => {
      progressBuf += chunk.toString('utf8');
      const lines = progressBuf.split(/\r?\n/);
      progressBuf = lines.pop() ?? '';

      for (const line of lines) {
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        const val = line.slice(eqIdx + 1).trim();

        if (key === 'out_time_us' || key === 'out_time_ms') {
          const parsed = Number.parseInt(val, 10);
          if (Number.isFinite(parsed) && parsed >= 0) {
            currentTimeSec = parsed / 1_000_000;
          }
        } else if (key === 'speed') {
          const speedMatch = /^([\d.]+)x$/i.exec(val);
          if (speedMatch) {
            const parsed = Number.parseFloat(speedMatch[1]);
            currentSpeed = Number.isFinite(parsed) ? parsed : null;
          }
        } else if (key === 'progress') {
          emit(val === 'end', val === 'end' ? 'finalizing' : 'encoding');
        }
      }
    });

    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    child.on('error', (err) => {
      if (activeExportProc === child) {
        activeExportProc = null;
      }
      resolve({ ok: false, errorText: err.message });
    });

    child.on('close', (code) => {
      if (activeExportProc === child) {
        activeExportProc = null;
      }
      if (code === 0 && !exportCanceled) {
        resolve({ ok: true, errorText: '' });
      } else {
        const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();
        resolve({
          ok: false,
          errorText: stderrText || `FFmpeg exited with code ${code}.`,
        });
      }
    });
  });
}

export async function exportEnhancedVideo(
  request: ExportRequest,
  onProgress: (event: ExportProgressEvent) => void,
): Promise<ExportResult> {
  if (path.resolve(request.inputPath) === path.resolve(request.outputPath)) {
    throw new Error('Output path must be different from the original video file.');
  }

  const startedAt = Date.now();
  exportCanceled = false;

  const ffmpegPath = await requireMediaToolPath('ffmpeg');
  const encoders = await detectAvailableEncoders(ffmpegPath);
  const filterCaps = request.probe.isHdr
    ? await detectFilterCapabilities(ffmpegPath)
    : { zscaleTonemap: false };
  const useHdrTonemap = Boolean(request.probe.isHdr && filterCaps.zscaleTonemap);

  const outDir = path.dirname(request.outputPath);
  await fs.mkdir(outDir, { recursive: true });
  const ext = path.extname(request.outputPath) || '.mp4';
  const base = path.basename(request.outputPath, ext);
  const tempPath = path.join(outDir, `.${base}.lumaforge-tmp-${Date.now()}${ext}`);

  let plan = buildEncoderPlan(request, encoders, false);
  let usedHardwareFallback = false;

  try {
    let attempt = await runSingleExportAttempt(
      ffmpegPath,
      request,
      tempPath,
      plan,
      useHdrTonemap,
      onProgress,
    );

    if (exportCanceled) {
      await fs.unlink(tempPath).catch(() => undefined);
      return { canceled: true };
    }

    // Automatic fallback from VideoToolbox hardware encoding to reliable software encoding
    if (!attempt.ok && plan.isHardware) {
      await fs.unlink(tempPath).catch(() => undefined);
      plan = buildEncoderPlan(request, encoders, true);
      usedHardwareFallback = true;
      attempt = await runSingleExportAttempt(
        ffmpegPath,
        request,
        tempPath,
        plan,
        useHdrTonemap,
        onProgress,
      );
    }

    if (exportCanceled) {
      await fs.unlink(tempPath).catch(() => undefined);
      return { canceled: true };
    }

    if (!attempt.ok) {
      await fs.unlink(tempPath).catch(() => undefined);
      throw new Error(attempt.errorText || 'Video export failed.');
    }

    await fs.rename(tempPath, request.outputPath);
    const stat = await fs.stat(request.outputPath);

    onProgress({
      percent: 100,
      currentTimeSec: request.probe.durationSec,
      totalDurationSec: request.probe.durationSec,
      speed: null,
      etaSec: 0,
      encoderLabel: plan.label,
      stage: 'finalizing',
    });

    return {
      outputPath: request.outputPath,
      outputSizeBytes: stat.size,
      durationMs: Date.now() - startedAt,
      encoderUsed: plan.label,
      usedHardwareFallback,
    };
  } catch (err) {
    await fs.unlink(tempPath).catch(() => undefined);
    throw err;
  }
}
