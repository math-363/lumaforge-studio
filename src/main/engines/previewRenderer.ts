import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { EnhancementRecipe, PreviewFrameResult } from '../../shared/types';
import { requireMediaToolPath } from './toolResolver';

interface CachedFrameEntry {
  cacheKey: string;
  pngPath: string;
  originalDataUrl: string;
  width: number;
  height: number;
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
    }, 45_000);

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

async function getOrExtractOriginalFrame(
  ffmpegPath: string,
  filePath: string,
  timestampSec: number,
): Promise<CachedFrameEntry> {
  await ensureSessionDir(filePath);
  const bucketedTs = Math.max(0, Math.round(timestampSec * 10) / 10);
  const cacheKey = `${filePath}::${bucketedTs.toFixed(1)}`;
  const existing = frameCache.get(cacheKey);
  if (existing) {
    existing.lastAccessMs = Date.now();
    return existing;
  }

  await evictOldestIfNeeded();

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
      "scale='trunc(min(1280,iw)/2)*2':-2:flags=lanczos",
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

  // Convert cached lossless PNG into compact display JPEG data URL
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
      'yuvj420p',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-q:v',
      '2',
      'pipe:1',
    ],
    false,
  );

  const entry: CachedFrameEntry = {
    cacheKey,
    pngPath,
    originalDataUrl: `data:image/jpeg;base64,${origJpegBuffer.toString('base64')}`,
    width: dims.width,
    height: dims.height,
    lastAccessMs: Date.now(),
  };
  frameCache.set(cacheKey, entry);
  return entry;
}

export async function renderPreviewPair(
  filePath: string,
  timestampSec: number,
  recipe: EnhancementRecipe,
): Promise<PreviewFrameResult> {
  const startedAt = Date.now();
  const ffmpegPath = await requireMediaToolPath('ffmpeg');

  // Abort any in-flight preview render so rapid slider drags stay responsive on Intel Macs
  if (activePreviewProc) {
    activePreviewProc.kill('SIGTERM');
    activePreviewProc = null;
  }

  const original = await getOrExtractOriginalFrame(ffmpegPath, filePath, timestampSec);

  if (!recipe.filterChain) {
    return {
      timestampSec,
      originalDataUrl: original.originalDataUrl,
      enhancedDataUrl: original.originalDataUrl,
      renderMs: Date.now() - startedAt,
      width: original.width,
      height: original.height,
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
      recipe.filterChain,
      '-pix_fmt',
      'yuvj420p',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-q:v',
      '2',
      'pipe:1',
    ],
    true,
  );

  return {
    timestampSec,
    originalDataUrl: original.originalDataUrl,
    enhancedDataUrl: `data:image/jpeg;base64,${enhancedJpegBuffer.toString('base64')}`,
    renderMs: Date.now() - startedAt,
    width: original.width,
    height: original.height,
  };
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
