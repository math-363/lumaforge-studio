import { spawn } from 'node:child_process';
import {
  aggregateFrameMetrics,
  analyzeRgb24Frame,
  parsePpmRgb24,
} from '../../shared/imageMetrics';
import type {
  FrameVisualMetrics,
  VideoProbeInfo,
  VideoVisualMetrics,
} from '../../shared/types';
import { requireMediaToolPath } from './toolResolver';

export function computeSampleTimestamps(durationSec: number): number[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0.8) {
    return [0];
  }
  const ratios = [0.12, 0.3, 0.5, 0.7, 0.88];
  const seen = new Set<number>();
  const timestamps: number[] = [];

  for (const r of ratios) {
    const t = Math.max(0, Math.min(durationSec - 0.1, Number((durationSec * r).toFixed(3))));
    const key = Math.round(t * 20); // deduplicate within 50ms
    if (!seen.has(key)) {
      seen.add(key);
      timestamps.push(t);
    }
  }

  return timestamps.length > 0 ? timestamps : [0];
}

function extractPpmFrame(
  ffmpegPath: string,
  filePath: string,
  timestampSec: number,
  useSeek: boolean,
  vf = "scale='trunc(min(512,iw)/2)*2':-2:flags=bicubic",
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const args: string[] = ['-hide_banner', '-v', 'error'];
    if (useSeek && timestampSec > 0) {
      args.push('-ss', timestampSec.toFixed(3));
    }
    args.push(
      '-i',
      filePath,
      '-frames:v',
      '1',
      '-vf',
      vf,
      '-pix_fmt',
      'rgb24',
      '-f',
      'image2pipe',
      '-vcodec',
      'ppm',
      'pipe:1',
    );

    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        child.kill('SIGTERM');
        settled = true;
        reject(new Error('Frame analysis timed out.'));
      }
    }, 45_000);

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      const data = Buffer.concat(stdoutChunks);
      if (code === 0 && data.length > 0) {
        resolve(data);
        return;
      }
      const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();
      reject(new Error(stderrText || `FFmpeg frame extract exited with code ${code}.`));
    });
  });
}

function extractNativeCropPpmFrame(
  ffmpegPath: string,
  filePath: string,
  timestampSec: number,
  useSeek: boolean,
): Promise<Buffer> {
  return extractPpmFrame(
    ffmpegPath,
    filePath,
    timestampSec,
    useSeek,
    "crop='trunc(min(480,iw)/2)*2':'trunc(min(360,ih)/2)*2'",
  );
}

export async function analyzeVideo(
  filePath: string,
  probe: VideoProbeInfo,
): Promise<VideoVisualMetrics> {
  const ffmpegPath = await requireMediaToolPath('ffmpeg');
  const candidateTimestamps = computeSampleTimestamps(probe.durationSec);
  const useNativeCrop = probe.width > 640 || probe.height > 480;

  const frameMetrics: FrameVisualMetrics[] = [];
  const successfulTimestamps: number[] = [];

  for (const ts of candidateTimestamps) {
    try {
      let ppmBuffer = await extractPpmFrame(ffmpegPath, filePath, ts, true);
      if (ppmBuffer.length < 16) {
        ppmBuffer = await extractPpmFrame(ffmpegPath, filePath, 0, false);
      }
      const decoded = parsePpmRgb24(ppmBuffer);
      const fullMetrics = analyzeRgb24Frame(decoded.pixels, decoded.width, decoded.height);

      let mergedMetrics = fullMetrics;
      if (useNativeCrop) {
        try {
          const cropPpm = await extractNativeCropPpmFrame(ffmpegPath, filePath, ts, true);
          if (cropPpm.length >= 16) {
            const cropDecoded = parsePpmRgb24(cropPpm);
            const cropMetrics = analyzeRgb24Frame(
              cropDecoded.pixels,
              cropDecoded.width,
              cropDecoded.height,
            );
            mergedMetrics = {
              ...fullMetrics,
              noiseLevel: Math.max(fullMetrics.noiseLevel, cropMetrics.noiseLevel),
              edgeSharpness:
                cropMetrics.lumaStdDev > 0.025
                  ? cropMetrics.edgeSharpness
                  : Math.min(fullMetrics.edgeSharpness, cropMetrics.edgeSharpness),
            };
          }
        } catch {
          // Ignore optional native crop extraction failures and keep full-frame stats
        }
      }

      frameMetrics.push(mergedMetrics);
      successfulTimestamps.push(ts);
    } catch {
      // Skip an unreadable timestamp and continue with remaining samples
    }
  }

  // Final safety fallback: read frame 0 directly without seeking
  if (frameMetrics.length === 0) {
    const ppmBuffer = await extractPpmFrame(ffmpegPath, filePath, 0, false);
    const decoded = parsePpmRgb24(ppmBuffer);
    frameMetrics.push(analyzeRgb24Frame(decoded.pixels, decoded.width, decoded.height));
    successfulTimestamps.push(0);
  }

  return {
    ...aggregateFrameMetrics(frameMetrics, successfulTimestamps),
    isHdr: probe.isHdr,
  };
}
