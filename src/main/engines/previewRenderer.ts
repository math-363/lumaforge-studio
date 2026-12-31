import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildFfmpegFilterChain } from '../../shared/filterGraph';
import { analyzeRgb24Frame, parsePpmRgb24 } from '../../shared/imageMetrics';
import type {
  EnhancementRecipe,
  FrameVisualMetrics,
  MotionPreviewResult,
  PreviewDeltaStats,
  PreviewFrameResult,
  UpscaleTarget,
} from '../../shared/types';
import { detectFilterCapabilities, requireMediaToolPath } from './toolResolver';

export const HDR_TONEMAP_PREFIX =
  'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,';

interface CachedFrameEntry {
  cacheKey: string;
  pngPath: string;
  originalDataUrl: string;
  originalMetrics: FrameVisualMetrics | null;
  width: number;
  height: number;
  isHdrToneMapped: boolean;
  lastAccessMs: number;
}

const MAX_CACHED_FRAMES = 12;
const tempRootDir = path.join(os.tmpdir(), `lumaforge-preview-${process.pid}`);
const frameCache = new Map<string, CachedFrameEntry>();
let activeSessionFile = '';
let activePreviewProc: ChildProcess | null = null;
let frameCounter = 0;

function readPngDimensions(pngBuffer: Buffer): { width: number; height: number } {
  // PNG signature (8) + IHDR length (4) + "IHDR" (4) -> width uint32be at 16, height uint32be at 20
  if (pngBuffer.length >= 24 && pngBuffer.subarray(12, 16).toString('ascii') === 'IHDR') {
    return {
      width: pngBuffer.readUInt32BE(16),
      height: pngBuffer.readUInt32BE(20),
    };
  }
  return { width: 1280, height: 720 };
}

function runFfmpegToBuffer(
  ffmpegPath: string,
  args: string[],
  trackAsActivePreview: boolean,
  timeoutMs = 45_000,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    if (trackAsActivePreview) {
      activePreviewProc = child;
    }

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        child.kill('SIGTERM');
        settled = true;
        reject(new Error('Preview render timed out.'));
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    child.on('error', (err) => {
      clearTimeout(timer);
      if (trackAsActivePreview && activePreviewProc === child) {
        activePreviewProc = null;
      }
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (trackAsActivePreview && activePreviewProc === child) {
        activePreviewProc = null;
      }
      if (settled) return;
      settled = true;

      if (signal === 'SIGTERM' || signal === 'SIGKILL') {
        reject(new Error('PREVIEW_SUPERSEDED'));
        return;
      }

      const data = Buffer.concat(stdoutChunks);
      if (code === 0 && data.length > 0) {
        resolve(data);
        return;
      }
      const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();
      reject(new Error(stderrText || `FFmpeg preview exited with code ${code}.`));
    });
  });
}

async function ensureSessionDir(filePath: string): Promise<void> {
  if (activeSessionFile && activeSessionFile !== filePath) {
    await cleanupPreviewCache();
  }
  activeSessionFile = filePath;
  await fs.mkdir(tempRootDir, { recursive: true });
}

async function evictOldestIfNeeded(): Promise<void> {
  while (frameCache.size >= MAX_CACHED_FRAMES) {
    let oldestKey: string | null = null;
    let oldestTime = Number.POSITIVE_INFINITY;
    for (const [key, entry] of frameCache.entries()) {
      if (entry.lastAccessMs < oldestTime) {
        oldestTime = entry.lastAccessMs;
        oldestKey = key;
      }
    }
    if (!oldestKey) break;
    const evicted = frameCache.get(oldestKey);
    frameCache.delete(oldestKey);
    if (evicted) {
      await fs.unlink(evicted.pngPath).catch(() => undefined);
    }
  }
}

async function measureImageMetrics(
  ffmpegPath: string,
  imagePath: string,
): Promise<FrameVisualMetrics | null> {
  try {
    const ppmBuf = await runFfmpegToBuffer(
      ffmpegPath,
      [
        '-hide_banner',
        '-v',
        'error',
        '-i',
        imagePath,
        '-frames:v',
        '1',
        '-vf',
        "scale='trunc(min(256,iw)/2)*2':-2:flags=area",
        '-pix_fmt',
        'rgb24',
        '-f',
        'image2pipe',
        '-vcodec',
        'ppm',
        'pipe:1',
      ],
      false,
      20_000,
    );
    const decoded = parsePpmRgb24(ppmBuf);
    return analyzeRgb24Frame(decoded.pixels, decoded.width, decoded.height);
  } catch {
    return null;
  }
}

function computeDeltaStats(
  orig: FrameVisualMetrics | null,
  enh: FrameVisualMetrics | null,
): PreviewDeltaStats | undefined {
  if (!orig || !enh) return undefined;
  return {
    lumaDeltaPct: Math.round(
      ((enh.medianLuma - orig.medianLuma) / Math.max(0.08, orig.medianLuma)) * 100,
    ),
    contrastGainPct: Math.round(
      ((enh.lumaStdDev - orig.lumaStdDev) / Math.max(0.04, orig.lumaStdDev)) * 100,
    ),
    colorGainPct: Math.round(
      ((enh.meanSaturation - orig.meanSaturation) / Math.max(0.06, orig.meanSaturation)) * 100,
    ),
    detailGainPct: Math.round(
      ((enh.edgeSharpness - orig.edgeSharpness) / Math.max(0.05, orig.edgeSharpness)) * 100,
    ),
  };
}

async function getOrExtractOriginalFrame(
  ffmpegPath: string,
  filePath: string,
  timestampSec: number,
  isHdr: boolean,
): Promise<CachedFrameEntry> {
  await ensureSessionDir(filePath);
  const bucketedTs = Math.max(0, Math.round(timestampSec * 10) / 10);
  const filterCaps = isHdr ? await detectFilterCapabilities(ffmpegPath) : { zscaleTonemap: false };
  const useTonemap = isHdr && filterCaps.zscaleTonemap;
  const cacheKey = `${filePath}::${bucketedTs.toFixed(1)}::${useTonemap ? 'tm' : 'raw'}`;
  const existing = frameCache.get(cacheKey);
  if (existing) {
    existing.lastAccessMs = Date.now();
    return existing;
  }

  await evictOldestIfNeeded();

  const extractVf = useTonemap
    ? `${HDR_TONEMAP_PREFIX}scale='trunc(min(1920,iw)/2)*2':-2:flags=lanczos`
    : "scale='trunc(min(1920,iw)/2)*2':-2:flags=lanczos";

  const extractPng = (useSeek: boolean): Promise<Buffer> => {
    const args: string[] = ['-hide_banner', '-v', 'error'];
    if (useSeek && bucketedTs > 0) {
      args.push('-ss', bucketedTs.toFixed(2));
    }
    args.push(
      '-i',
      filePath,
      '-frames:v',
      '1',
      '-vf',
      extractVf,
      '-pix_fmt',
      'rgb24',
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      'pipe:1',
    );
    return runFfmpegToBuffer(ffmpegPath, args, false);
  };

  let pngBuffer: Buffer;
  try {
    pngBuffer = await extractPng(true);
  } catch {
    pngBuffer = await extractPng(false);
  }

  const dims = readPngDimensions(pngBuffer);
  frameCounter += 1;
  const pngPath = path.join(tempRootDir, `frame-${frameCounter}.png`);
  await fs.writeFile(pngPath, pngBuffer);

  // Convert cached lossless PNG into crisp 4:4:4 JPEG display data URL
  const origJpegBuffer = await runFfmpegToBuffer(
    ffmpegPath,
    [
      '-hide_banner',
      '-v',
      'error',
      '-i',
      pngPath,
      '-frames:v',
      '1',
      '-pix_fmt',
      'yuvj444p',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-q:v',
      '1',
      'pipe:1',
    ],
    false,
  );

  const originalMetrics = await measureImageMetrics(ffmpegPath, pngPath);

  const entry: CachedFrameEntry = {
    cacheKey,
    pngPath,
    originalDataUrl: `data:image/jpeg;base64,${origJpegBuffer.toString('base64')}`,
    originalMetrics,
    width: dims.width,
    height: dims.height,
    isHdrToneMapped: useTonemap,
    lastAccessMs: Date.now(),
  };
  frameCache.set(cacheKey, entry);
  return entry;
}

export async function renderPreviewPair(
  filePath: string,
  timestampSec: number,
  recipe: EnhancementRecipe,
  upscale: UpscaleTarget = 'original',
  isHdr = false,
): Promise<PreviewFrameResult> {
  const startedAt = Date.now();
  const ffmpegPath = await requireMediaToolPath('ffmpeg');

  // Abort any in-flight preview render so rapid slider drags stay responsive on Intel Macs
  if (activePreviewProc) {
    activePreviewProc.kill('SIGTERM');
    activePreviewProc = null;
  }

  const original = await getOrExtractOriginalFrame(ffmpegPath, filePath, timestampSec, isHdr);

  const previewFilter = buildFfmpegFilterChain(recipe.params, {
    upscale: upscale !== 'original' ? '1080p' : 'original',
    sourceWidth: original.width,
    sourceHeight: original.height,
  });

  if (!previewFilter) {
    return {
      timestampSec,
      originalDataUrl: original.originalDataUrl,
      enhancedDataUrl: original.originalDataUrl,
      renderMs: Date.now() - startedAt,
      width: original.width,
      height: original.height,
      deltaStats: {
        lumaDeltaPct: 0,
        contrastGainPct: 0,
        colorGainPct: 0,
        detailGainPct: 0,
      },
    };
  }

  const enhancedJpegBuffer = await runFfmpegToBuffer(
    ffmpegPath,
    [
      '-hide_banner',
      '-v',
      'error',
      '-i',
      original.pngPath,
      '-frames:v',
      '1',
      '-vf',
      previewFilter,
      '-pix_fmt',
      'yuvj444p',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-q:v',
      '1',
      'pipe:1',
    ],
    true,
  );

  let deltaStats: PreviewDeltaStats | undefined;
  if (original.originalMetrics) {
    const tmpEnhPath = path.join(tempRootDir, `enh-stat-${Date.now()}-${frameCounter}.jpg`);
    try {
      await fs.writeFile(tmpEnhPath, enhancedJpegBuffer);
      const enhMetrics = await measureImageMetrics(ffmpegPath, tmpEnhPath);
      deltaStats = computeDeltaStats(original.originalMetrics, enhMetrics);
    } catch {
      deltaStats = undefined;
    } finally {
      await fs.unlink(tmpEnhPath).catch(() => undefined);
    }
  }

  return {
    timestampSec,
    originalDataUrl: original.originalDataUrl,
    enhancedDataUrl: `data:image/jpeg;base64,${enhancedJpegBuffer.toString('base64')}`,
    renderMs: Date.now() - startedAt,
    width: original.width,
    height: original.height,
    deltaStats,
  };
}

export async function renderMotionPreview(
  filePath: string,
  timestampSec: number,
  recipe: EnhancementRecipe,
  isHdr = false,
): Promise<MotionPreviewResult> {
  const startedAt = Date.now();
  const ffmpegPath = await requireMediaToolPath('ffmpeg');
  await ensureSessionDir(filePath);

  const filterCaps = isHdr ? await detectFilterCapabilities(ffmpegPath) : { zscaleTonemap: false };
  const tonemapPrefix = isHdr && filterCaps.zscaleTonemap ? HDR_TONEMAP_PREFIX : '';
  const enhanceChain = recipe.filterChain || 'null';

  const clipStart = Math.max(0, timestampSec - 1.2);
  const clipDur = 2.8;
  const outPath = path.join(tempRootDir, `motion-${Date.now()}.mp4`);

  const filterComplex =
    `[0:v]${tonemapPrefix}scale='trunc(min(1280,iw)/2)*2':-2:flags=lanczos,format=yuv420p,split=2[m_raw][m_in];` +
    `[m_in]${enhanceChain}[m_enh];` +
    `[m_enh]crop=iw/2:ih:iw/2:0[m_right];` +
    `[m_raw][m_right]overlay=x=W/2:y=0,drawbox=x=iw/2-1:y=0:w=2:h=ih:color=0x00f0ff@0.95:t=fill`;

  const runEncode = async (seekSec: number): Promise<void> => {
    const args: string[] = ['-y', '-hide_banner', '-v', 'error'];
    if (seekSec > 0) {
      args.push('-ss', seekSec.toFixed(2));
    }
    args.push(
      '-t',
      clipDur.toFixed(2),
      '-i',
      filePath,
      '-filter_complex',
      filterComplex,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-an',
      '-movflags',
      '+faststart',
      outPath,
    );

    await new Promise<void>((resolve, reject) => {
      const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      const stderrChunks: Buffer[] = [];
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          child.kill('SIGTERM');
          settled = true;
          reject(new Error('Motion preview render timed out.'));
        }
      }, 60_000);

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
        if (code === 0) {
          resolve();
        } else {
          const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();
          reject(new Error(stderrText || `Motion preview exited with code ${code}.`));
        }
      });
    });
  };

  try {
    try {
      await runEncode(clipStart);
    } catch {
      await runEncode(0);
    }
    const buf = await fs.readFile(outPath);
    if (buf.length === 0) {
      throw new Error('Generated motion preview video was empty.');
    }
    return {
      videoDataUrl: `data:video/mp4;base64,${buf.toString('base64')}`,
      durationSec: clipDur,
      renderMs: Date.now() - startedAt,
    };
  } finally {
    await fs.unlink(outPath).catch(() => undefined);
  }
}

export async function cleanupPreviewCache(): Promise<void> {
  if (activePreviewProc) {
    activePreviewProc.kill('SIGTERM');
    activePreviewProc = null;
  }
  frameCache.clear();
  activeSessionFile = '';
  await fs.rm(tempRootDir, { recursive: true, force: true }).catch(() => undefined);
}
