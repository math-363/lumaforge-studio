import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  EncoderAvailability,
  ToolBinaryStatus,
  ToolStatusReport,
} from '../../shared/types';

const execFileAsync = promisify(execFile);

export type MediaToolKey = 'ffmpeg' | 'ffprobe';

function fixAsarUnpacked(filePath: string): string {
  return filePath.replace(/app\.asar([/\\])/, 'app.asar.unpacked$1');
}

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    if (process.platform === 'win32') return true;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findInPath(binaryName: string): Promise<string | null> {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  try {
    const { stdout } = await execFileAsync(cmd, [binaryName], { timeout: 4000 });
    const first = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    return first && isExecutableFile(first) ? first : null;
  } catch {
    return null;
  }
}

function resolveNpmBinary(tool: MediaToolKey): string | null {
  try {
    if (tool === 'ffmpeg') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ffmpegStatic = require('ffmpeg-static') as string | null;
      if (typeof ffmpegStatic === 'string' && ffmpegStatic) {
        const unpacked = fixAsarUnpacked(ffmpegStatic);
        if (isExecutableFile(unpacked)) return unpacked;
        if (isExecutableFile(ffmpegStatic)) return ffmpegStatic;
      }
    }
    if (tool === 'ffprobe') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ffprobeStatic = require('ffprobe-static') as { path?: string } | null;
      if (typeof ffprobeStatic?.path === 'string' && ffprobeStatic.path) {
        const unpacked = fixAsarUnpacked(ffprobeStatic.path);
        if (isExecutableFile(unpacked)) return unpacked;
        if (isExecutableFile(ffprobeStatic.path)) return ffprobeStatic.path;
      }
    }
  } catch {
    // Package unavailable for current runtime
  }
  return null;
}

function wellKnownCandidates(tool: MediaToolKey): string[] {
  const exe = process.platform === 'win32' ? '.exe' : '';
  const candidates: string[] = [];

  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (typeof resourcesPath === 'string' && resourcesPath) {
    candidates.push(path.join(resourcesPath, 'bin', `${tool}${exe}`));
  }

  if (process.platform === 'darwin') {
    candidates.push(
      `/opt/homebrew/bin/${tool}`,
      `/usr/local/bin/${tool}`,
      `/usr/bin/${tool}`,
    );
  } else if (process.platform === 'linux') {
    candidates.push(`/usr/bin/${tool}`, `/usr/local/bin/${tool}`);
  }

  return candidates;
}

async function probeVersion(binaryPath: string): Promise<string | undefined> {
  try {
    const { stdout, stderr } = await execFileAsync(binaryPath, ['-version'], {
      timeout: 5000,
    });
    const first = (stdout || stderr || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    return first ? first.slice(0, 120) : undefined;
  } catch {
    return undefined;
  }
}

const toolCache = new Map<MediaToolKey, ToolBinaryStatus>();
let encoderCache: EncoderAvailability | null = null;
let filterCapCache: { zscaleTonemap: boolean } | null = null;

export function clearToolCache(): void {
  toolCache.clear();
  encoderCache = null;
  filterCapCache = null;
}

export async function resolveMediaTool(tool: MediaToolKey): Promise<ToolBinaryStatus> {
  const cached = toolCache.get(tool);
  if (cached) return cached;

  let resolved: ToolBinaryStatus = { available: false };

  const npmBin = resolveNpmBinary(tool);
  if (npmBin) {
    resolved = {
      available: true,
      path: npmBin,
      source: 'npm',
      version: await probeVersion(npmBin),
    };
  } else {
    const inPath = await findInPath(tool);
    if (inPath) {
      resolved = {
        available: true,
        path: inPath,
        source: 'system',
        version: await probeVersion(inPath),
      };
    } else {
      for (const candidate of wellKnownCandidates(tool)) {
        if (isExecutableFile(candidate)) {
          resolved = {
            available: true,
            path: candidate,
            source: candidate.includes('resources') ? 'bundled' : 'system',
            version: await probeVersion(candidate),
          };
          break;
        }
      }
    }
  }

  toolCache.set(tool, resolved);
  return resolved;
}

export async function requireMediaToolPath(tool: MediaToolKey): Promise<string> {
  const status = await resolveMediaTool(tool);
  if (!status.available || !status.path) {
    throw new Error(
      `Required video engine "${tool}" could not be located on this system.`,
    );
  }
  return status.path;
}

export async function detectAvailableEncoders(
  ffmpegPath?: string,
): Promise<EncoderAvailability> {
  if (encoderCache) return encoderCache;

  const fallback: EncoderAvailability = {
    h264VideoToolbox: false,
    hevcVideoToolbox: false,
    libx264: false,
    libx265: false,
  };

  try {
    const bin = ffmpegPath ?? (await requireMediaToolPath('ffmpeg'));
    const { stdout, stderr } = await execFileAsync(bin, ['-hide_banner', '-encoders'], {
      timeout: 8000,
    });
    const output = `${stdout}\n${stderr}`;
    const detected: EncoderAvailability = {
      h264VideoToolbox: /\bh264_videotoolbox\b/.test(output),
      hevcVideoToolbox: /\bhevc_videotoolbox\b/.test(output),
      libx264: /\blibx264\b/.test(output),
      libx265: /\blibx265\b/.test(output),
    };
    encoderCache = detected;
    return detected;
  } catch {
    return fallback;
  }
}

export async function detectFilterCapabilities(
  ffmpegPath?: string,
): Promise<{ zscaleTonemap: boolean }> {
  if (filterCapCache) return filterCapCache;

  try {
    const bin = ffmpegPath ?? (await requireMediaToolPath('ffmpeg'));
    const { stdout, stderr } = await execFileAsync(bin, ['-hide_banner', '-filters'], {
      timeout: 8000,
    });
    const output = `${stdout}\n${stderr}`;
    const detected = {
      zscaleTonemap: /\bzscale\b/.test(output) && /\btonemap\b/.test(output),
    };
    filterCapCache = detected;
    return detected;
  } catch {
    return { zscaleTonemap: false };
  }
}

export async function getToolStatusReport(): Promise<ToolStatusReport> {
  const [ffmpeg, ffprobe] = await Promise.all([
    resolveMediaTool('ffmpeg'),
    resolveMediaTool('ffprobe'),
  ]);
  const encoders = ffmpeg.available && ffmpeg.path
    ? await detectAvailableEncoders(ffmpeg.path)
    : {
        h264VideoToolbox: false,
        hevcVideoToolbox: false,
        libx264: false,
        libx265: false,
      };

  return {
    platform: process.platform,
    arch: process.arch,
    ffmpeg,
    ffprobe,
    encoders,
  };
}
