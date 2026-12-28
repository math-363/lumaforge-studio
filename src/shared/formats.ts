import type { ExportCodec } from './types';

export const SUPPORTED_VIDEO_EXTENSIONS = [
  'mp4',
  'mov',
  'm4v',
  'mkv',
  'avi',
  'webm',
  'mts',
  'm2ts',
  'ts',
  'mxf',
  'wmv',
  'flv',
  '3gp',
  'ogv',
  'mpg',
  'mpeg',
] as const;

const SUPPORTED_EXT_SET = new Set<string>(SUPPORTED_VIDEO_EXTENSIONS);

export function getFileExtension(filePath: string): string {
  const base = filePath.split(/[/\\]/).pop() ?? filePath;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function isSupportedVideoFile(filePath: string): boolean {
  return SUPPORTED_EXT_SET.has(getFileExtension(filePath));
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function formatTimestampPrecise(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const minutes = Math.floor(seconds / 60);
  const rem = seconds - minutes * 60;
  const secs = Math.floor(rem);
  const tenths = Math.floor((rem - secs) * 10);
  return `${minutes}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} ${units[unitIndex]}`;
}

export function formatBitrate(bps: number | null): string {
  if (!bps || !Number.isFinite(bps) || bps <= 0) return 'Unknown';
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(1)} Mbps`;
  if (bps >= 1_000) return `${Math.round(bps / 1_000)} kbps`;
  return `${Math.round(bps)} bps`;
}

export function formatResolutionLabel(width: number, height: number): string {
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);
  if (maxDim >= 7600 || minDim >= 4200) return '8K UHD';
  if (maxDim >= 3800 || minDim >= 2100) return '4K UHD';
  if (maxDim >= 2500 || minDim >= 1400) return '1440p QHD';
  if (maxDim >= 1900 || minDim >= 1060) return '1080p HD';
  if (maxDim >= 1260 || minDim >= 700) return '720p HD';
  if (maxDim >= 840 || minDim >= 460) return '480p SD';
  return `${width}×${height}`;
}

export function suggestEnhancedOutputPath(inputPath: string, codec: ExportCodec): string {
  const lastSlash = Math.max(inputPath.lastIndexOf('/'), inputPath.lastIndexOf('\\'));
  const sep = lastSlash >= 0 ? inputPath[lastSlash] : '/';
  const dir = lastSlash >= 0 ? inputPath.slice(0, lastSlash) : '';
  const fileName = lastSlash >= 0 ? inputPath.slice(lastSlash + 1) : inputPath;
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const suffix = codec === 'hevc' ? '-enhanced-hevc.mp4' : '-enhanced.mp4';
  const cleanStem = stem.replace(/-enhanced(-hevc)?$/i, '');
  return dir ? `${dir}${sep}${cleanStem}${suffix}` : `${cleanStem}${suffix}`;
}
