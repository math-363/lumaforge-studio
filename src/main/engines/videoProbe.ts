import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { VideoProbeInfo } from '../../shared/types';
import { requireMediaToolPath } from './toolResolver';

const execFileAsync = promisify(execFile);

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  bit_rate?: string;
  duration?: string;
  color_space?: string;
  color_transfer?: string;
  color_primaries?: string;
  color_range?: string;
  sample_rate?: string;
  channels?: number;
  disposition?: {
    attached_pic?: number;
  };
}

interface FfprobeOutput {
  format?: {
    format_name?: string;
    format_long_name?: string;
    duration?: string;
    size?: string;
    bit_rate?: string;
  };
  streams?: FfprobeStream[];
}

function parseFrameRate(rate?: string): number {
  if (!rate) return 0;
  const parts = rate.split('/');
  if (parts.length === 2) {
    const num = Number.parseFloat(parts[0]);
    const den = Number.parseFloat(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Number((num / den).toFixed(3));
    }
  }
  const single = Number.parseFloat(rate);
  return Number.isFinite(single) && single > 0 ? Number(single.toFixed(3)) : 0;
}

function parseOptionalInt(val?: string | number): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val === 'string') {
    const parsed = Number.parseInt(val, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export async function probeVideo(filePath: string): Promise<VideoProbeInfo> {
  const stat = await fs.stat(filePath).catch(() => null);
  if (!stat || !stat.isFile()) {
    throw new Error(`Video file not found: ${filePath}`);
  }

  const ffprobePath = await requireMediaToolPath('ffprobe');

  let stdout: string;
  try {
    const result = await execFileAsync(
      ffprobePath,
      [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 15_000, maxBuffer: 16 * 1024 * 1024 },
    );
    stdout = result.stdout;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Unable to read video file metadata: ${msg}`);
  }

  const parsed = JSON.parse(stdout) as FfprobeOutput;
  const streams = parsed.streams ?? [];
  const videoStream = streams.find(
    (s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1,
  );

  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new Error('This file does not contain a readable video stream.');
  }

  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const format = parsed.format ?? {};

  const durationRaw =
    Number.parseFloat(format.duration ?? '') ||
    Number.parseFloat(videoStream.duration ?? '') ||
    0;
  const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 0;

  const fps =
    parseFrameRate(videoStream.avg_frame_rate) ||
    parseFrameRate(videoStream.r_frame_rate) ||
    30;

  const colorTransfer = videoStream.color_transfer ?? null;
  const colorPrimaries = videoStream.color_primaries ?? null;
  const isHdr =
    colorTransfer === 'smpte2084' ||
    colorTransfer === 'arib-std-b67' ||
    colorPrimaries === 'bt2020';

  const containerRaw = (format.format_name ?? '').split(',')[0] || path.extname(filePath).slice(1);

  return {
    filePath,
    fileName: path.basename(filePath),
    fileSizeBytes: stat.size,
    containerFormat: containerRaw.toUpperCase(),
    durationSec,
    width: videoStream.width,
    height: videoStream.height,
    fps,
    videoCodec: (videoStream.codec_name ?? 'unknown').toLowerCase(),
    pixelFormat: videoStream.pix_fmt ?? 'unknown',
    bitrateBps: parseOptionalInt(videoStream.bit_rate) ?? parseOptionalInt(format.bit_rate),
    colorSpace: videoStream.color_space ?? null,
    colorTransfer,
    colorPrimaries,
    colorRange: videoStream.color_range ?? null,
    isHdr,
    hasAudio: Boolean(audioStream),
    audioCodec: audioStream?.codec_name?.toLowerCase() ?? null,
    audioSampleRate: parseOptionalInt(audioStream?.sample_rate),
    audioChannels: audioStream?.channels ?? null,
  };
}
