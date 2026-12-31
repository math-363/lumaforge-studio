import type { FrameVisualMetrics, VideoVisualMetrics } from './types';

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function percentileFromHistogram(hist: Uint32Array, total: number, p: number): number {
  if (total <= 0) return 0;
  const target = clamp01(p) * total;
  let cumulative = 0;
  for (let i = 0; i < 256; i += 1) {
    cumulative += hist[i];
    if (cumulative >= target) {
      return i / 255;
    }
  }
  return 1;
}

export interface DecodedPpmFrame {
  width: number;
  height: number;
  pixels: Uint8Array;
}

/**
 * Parses a binary P6 PPM image buffer into exact width, height, and contiguous RGB24 pixels.
 * Using PPM avoids rounding/rotation/SAR height guesswork when reading frames from FFmpeg.
 */
export function parsePpmRgb24(buffer: Uint8Array): DecodedPpmFrame {
  const len = buffer.length;
  let pos = 0;

  const isWhitespace = (byte: number): boolean =>
    byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d || byte === 0x0b || byte === 0x0c;

  const readToken = (): string => {
    while (pos < len) {
      const b = buffer[pos];
      if (isWhitespace(b)) {
        pos += 1;
        continue;
      }
      if (b === 0x23) {
        // Skip PPM comment until newline
        while (pos < len && buffer[pos] !== 0x0a && buffer[pos] !== 0x0d) {
          pos += 1;
        }
        continue;
      }
      break;
    }
    const start = pos;
    while (pos < len && !isWhitespace(buffer[pos]) && buffer[pos] !== 0x23) {
      pos += 1;
    }
    if (start === pos) {
      throw new Error('Unexpected end of PPM header.');
    }
    return String.fromCharCode(...buffer.subarray(start, pos));
  };

  const magic = readToken();
  if (magic !== 'P6') {
    throw new Error(`Unsupported PPM format "${magic}" (expected P6 binary RGB24).`);
  }
  const width = Number.parseInt(readToken(), 10);
  const height = Number.parseInt(readToken(), 10);
  const maxVal = Number.parseInt(readToken(), 10);

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid PPM dimensions: ${width}x${height}`);
  }
  if (maxVal <= 0 || maxVal > 65535) {
    throw new Error(`Unsupported PPM max value ${maxVal} (expected 1..65535).`);
  }

  // Exactly one whitespace byte separates the maxVal header token from raw binary pixels
  if (pos >= len || !isWhitespace(buffer[pos])) {
    throw new Error('Malformed PPM header: missing separator before pixel data.');
  }
  pos += 1;

  const pixelCount = width * height;
  const channelCount = pixelCount * 3;
  const is16Bit = maxVal > 255;
  const expectedBytes = is16Bit ? channelCount * 2 : channelCount;
  if (len - pos < expectedBytes) {
    throw new Error(
      `Truncated PPM pixel payload: expected ${expectedBytes} bytes, received ${len - pos}.`,
    );
  }

  if (!is16Bit && maxVal === 255) {
    return {
      width,
      height,
      pixels: buffer.subarray(pos, pos + expectedBytes),
    };
  }

  const pixels = new Uint8Array(channelCount);
  if (is16Bit) {
    for (let i = 0; i < channelCount; i += 1) {
      const src = pos + i * 2;
      const sample = (buffer[src] << 8) | buffer[src + 1];
      pixels[i] = Math.min(255, Math.max(0, Math.round((sample * 255) / maxVal)));
    }
  } else {
    for (let i = 0; i < channelCount; i += 1) {
      pixels[i] = Math.min(255, Math.max(0, Math.round((buffer[pos + i] * 255) / maxVal)));
    }
  }

  return {
    width,
    height,
    pixels,
  };
}

/**
 * Computes objective lighting, contrast, color-balance, saturation, sharpness, and noise metrics
 * from a contiguous RGB24 frame buffer.
 */
export function analyzeRgb24Frame(
  buffer: Uint8Array,
  width: number,
  height: number,
): FrameVisualMetrics {
  const pixelCount = width * height;
  if (pixelCount <= 0 || buffer.length < pixelCount * 3) {
    throw new Error(
      `Invalid RGB24 buffer for ${width}x${height}: got ${buffer.length} bytes.`,
    );
  }

  const lumaHist = new Uint32Array(256);
  const satHist = new Uint32Array(256);
  const lumaPlane = new Float32Array(pixelCount);

  let sumLuma = 0;
  let sumLumaSq = 0;
  let shadowCount = 0;
  let highlightCount = 0;

  let midR = 0;
  let midG = 0;
  let midB = 0;
  let midCount = 0;

  let satSum = 0;
  let satCount = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const offset = i * 3;
    const r = buffer[offset] / 255;
    const g = buffer[offset + 1] / 255;
    const b = buffer[offset + 2] / 255;

    // Rec.709 perceived luminance
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lumaPlane[i] = y;
    const yBin = Math.min(255, Math.max(0, Math.round(y * 255)));
    lumaHist[yBin] += 1;

    sumLuma += y;
    sumLumaSq += y * y;
    if (y < 0.15) shadowCount += 1;
    if (y > 0.90) highlightCount += 1;

    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;

    if (y >= 0.12 && y <= 0.88) {
      midR += r;
      midG += g;
      midB += b;
      midCount += 1;
    }

    if (maxC > 12 / 255) {
      const sat = (maxC - minC) / maxC;
      satSum += sat;
      satCount += 1;
      const sBin = Math.min(255, Math.max(0, Math.round(sat * 255)));
      satHist[sBin] += 1;
    }
  }

  const meanLuma = sumLuma / pixelCount;
  const variance = Math.max(0, sumLumaSq / pixelCount - meanLuma * meanLuma);
  const lumaStdDev = Math.sqrt(variance);

  const p02Luma = percentileFromHistogram(lumaHist, pixelCount, 0.02);
  const p05Luma = percentileFromHistogram(lumaHist, pixelCount, 0.05);
  const medianLuma = percentileFromHistogram(lumaHist, pixelCount, 0.5);
  const p95Luma = percentileFromHistogram(lumaHist, pixelCount, 0.95);
  const p98Luma = percentileFromHistogram(lumaHist, pixelCount, 0.98);
  const dynamicRange = Math.max(0, p98Luma - p02Luma);

  const meanR = midCount > 0 ? midR / midCount : meanLuma;
  const meanG = midCount > 0 ? midG / midCount : meanLuma;
  const meanB = midCount > 0 ? midB / midCount : meanLuma;
  const avgRGB = (meanR + meanG + meanB) / 3;

  const warmCoolBias = avgRGB > 0.04 ? (meanR - meanB) / avgRGB : 0;
  const greenMagentaBias = avgRGB > 0.04 ? (meanG - 0.5 * (meanR + meanB)) / avgRGB : 0;

  const meanSaturation = satCount > 0 ? satSum / satCount : 0;
  const p90Saturation = satCount > 0 ? percentileFromHistogram(satHist, satCount, 0.9) : 0;

  // Confidence drops when the frame has few midtones or extreme intentional saturation (e.g., neon/sunset)
  const midCoverage = Math.min(1, midCount / (pixelCount * 0.45));
  const extremeSatDamp =
    meanSaturation > 0.48 ? clamp01(1 - (meanSaturation - 0.48) / 0.35) : 1;
  const darkDamp = avgRGB < 0.14 ? clamp01((avgRGB - 0.04) / 0.1) : 1;
  const whiteBalanceConfidence = clamp01(midCoverage * extremeSatDamp * darkDamp);

  // 2D discrete Laplacian sharpness + active-edge acutance + Immerkaer 3x3 noise variance on smooth regions
  let lapAbsSum = 0;
  let lapCount = 0;
  let edgeAcutanceSum = 0;
  let edgePixelCount = 0;
  let noiseAbsSum = 0;
  let noiseSmoothCount = 0;
  let fallbackNoiseAbsSum = 0;
  let fallbackNoiseCount = 0;

  for (let y = 1; y < height - 1; y += 1) {
    const rowUp = (y - 1) * width;
    const row = y * width;
    const rowDn = (y + 1) * width;

    for (let x = 1; x < width - 1; x += 1) {
      const pTL = lumaPlane[rowUp + x - 1];
      const pTC = lumaPlane[rowUp + x];
      const pTR = lumaPlane[rowUp + x + 1];
      const pML = lumaPlane[row + x - 1];
      const pMC = lumaPlane[row + x];
      const pMR = lumaPlane[row + x + 1];
      const pBL = lumaPlane[rowDn + x - 1];
      const pBC = lumaPlane[rowDn + x];
      const pBR = lumaPlane[rowDn + x + 1];

      // Discrete 4-neighbor Laplacian
      const lap = Math.abs(4 * pMC - pTC - pBC - pML - pMR);
      lapAbsSum += lap;
      lapCount += 1;

      // Immerkaer fast noise estimation kernel:
      // [ 1 -2  1 ]
      // [-2  4 -2 ]
      // [ 1 -2  1 ]
      const immerkaer = Math.abs(
        pTL - 2 * pTC + pTR - 2 * pML + 4 * pMC - 2 * pMR + pBL - 2 * pBC + pBR,
      );
      fallbackNoiseAbsSum += immerkaer;
      fallbackNoiseCount += 1;

      // Sobel gradient magnitude to isolate flat/low-texture patches for true sensor noise
      // and active edges for blur-sensitive optical acutance
      const gx = -pTL + pTR - 2 * pML + 2 * pMR - pBL + pBR;
      const gy = -pTL - 2 * pTC - pTR + pBL + 2 * pBC + pBR;
      const gradMag = Math.abs(gx) + Math.abs(gy);
      if (gradMag >= 0.1) {
        edgeAcutanceSum += lap / (gradMag * 0.5 + 0.06);
        edgePixelCount += 1;
      }
      if (gradMag < 0.22) {
        noiseAbsSum += immerkaer;
        noiseSmoothCount += 1;
      }
    }
  }

  // Normalized mean Laplacian (empirical sharp photo sits ~0.04–0.12)
  const rawLaplacian = lapCount > 0 ? lapAbsSum / lapCount : 0;
  const globalSharp = clamp01(rawLaplacian / 0.14);
  const edgeSharpness =
    edgePixelCount >= Math.max(16, pixelCount * 0.01)
      ? clamp01(globalSharp * 0.45 + clamp01(edgeAcutanceSum / edgePixelCount / 0.95) * 0.55)
      : globalSharp;

  // Immerkaer standard deviation estimate: sigma = sqrt(pi/2) / 6 * mean(|conv|)
  const useSmooth = noiseSmoothCount >= Math.max(24, pixelCount * 0.08);
  const rawImmerkaerMean = useSmooth
    ? noiseAbsSum / noiseSmoothCount
    : fallbackNoiseCount > 0
      ? fallbackNoiseAbsSum / fallbackNoiseCount
      : 0;
  const sigmaEstimate = (Math.sqrt(Math.PI / 2) / 6) * rawImmerkaerMean;
  // Ignore ultra-tiny quantization error (< 0.0025), normalize 0.0025..0.055 -> 0..1
  const noiseLevel = clamp01((sigmaEstimate - 0.0025) / 0.0525);

  return {
    meanLuma,
    medianLuma,
    p02Luma,
    p05Luma,
    p95Luma,
    p98Luma,
    dynamicRange,
    lumaStdDev,
    shadowRatio: shadowCount / pixelCount,
    highlightRatio: highlightCount / pixelCount,
    meanR,
    meanG,
    meanB,
    warmCoolBias,
    greenMagentaBias,
    whiteBalanceConfidence,
    meanSaturation,
    p90Saturation,
    edgeSharpness,
    noiseLevel,
  };
}

/**
 * Aggregates per-frame metrics using robust medians so fade-ins, black title cards,
 * or transient camera flashes never skew the automatic enhancement decision.
 */
export function aggregateFrameMetrics(
  frames: FrameVisualMetrics[],
  timestampsSec: number[],
): VideoVisualMetrics {
  if (frames.length === 0) {
    throw new Error('Cannot aggregate metrics from zero analyzed frames.');
  }

  const pick = (selector: (f: FrameVisualMetrics) => number): number =>
    median(frames.map(selector));

  return {
    sampleCount: frames.length,
    sampleTimestampsSec: [...timestampsSec],
    meanLuma: pick((f) => f.meanLuma),
    medianLuma: pick((f) => f.medianLuma),
    p02Luma: pick((f) => f.p02Luma),
    p05Luma: pick((f) => f.p05Luma),
    p95Luma: pick((f) => f.p95Luma),
    p98Luma: pick((f) => f.p98Luma),
    dynamicRange: pick((f) => f.dynamicRange),
    lumaStdDev: pick((f) => f.lumaStdDev),
    shadowRatio: pick((f) => f.shadowRatio),
    highlightRatio: pick((f) => f.highlightRatio),
    meanR: pick((f) => f.meanR),
    meanG: pick((f) => f.meanG),
    meanB: pick((f) => f.meanB),
    warmCoolBias: pick((f) => f.warmCoolBias),
    greenMagentaBias: pick((f) => f.greenMagentaBias),
    whiteBalanceConfidence: pick((f) => f.whiteBalanceConfidence),
    meanSaturation: pick((f) => f.meanSaturation),
    p90Saturation: pick((f) => f.p90Saturation),
    edgeSharpness: pick((f) => f.edgeSharpness),
    noiseLevel: pick((f) => f.noiseLevel),
  };
}
