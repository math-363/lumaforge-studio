import { describe, expect, it } from 'vitest';
import {
  aggregateFrameMetrics,
  analyzeRgb24Frame,
  parsePpmRgb24,
} from '../src/shared/imageMetrics';

function makeSolidFrame(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
): Uint8Array {
  const buf = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    buf[i * 3] = r;
    buf[i * 3 + 1] = g;
    buf[i * 3 + 2] = b;
  }
  return buf;
}

function makePatternFrame(
  width: number,
  height: number,
  fn: (x: number, y: number) => [number, number, number],
): Uint8Array {
  const buf = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fn(x, y);
      const offset = (y * width + x) * 3;
      buf[offset] = Math.max(0, Math.min(255, Math.round(r)));
      buf[offset + 1] = Math.max(0, Math.min(255, Math.round(g)));
      buf[offset + 2] = Math.max(0, Math.min(255, Math.round(b)));
    }
  }
  return buf;
}

describe('parsePpmRgb24', () => {
  it('parses binary P6 PPM buffers including comments', () => {
    const header = Buffer.from('P6\n# LumaForge test\n2 2\n255\n', 'ascii');
    const pixels = Buffer.from([
      255, 0, 0, 0, 255, 0,
      0, 0, 255, 255, 255, 255,
    ]);
    const decoded = parsePpmRgb24(Buffer.concat([header, pixels]));
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(2);
    expect(decoded.pixels.length).toBe(12);
    expect(decoded.pixels[0]).toBe(255);
    expect(decoded.pixels[4]).toBe(255);
    expect(decoded.pixels[8]).toBe(255);
  });

  it('downsamples 16-bit big-endian P6 PPM buffers (maxVal 65535) to 8-bit RGB24', () => {
    const header = Buffer.from('P6\n1 1\n65535\n', 'ascii');
    const pixels = Buffer.from([
      0xff, 0xff, // 65535 -> 255
      0x00, 0x00, // 0 -> 0
      0x80, 0x00, // 32768 -> 128
    ]);
    const decoded = parsePpmRgb24(Buffer.concat([header, pixels]));
    expect(decoded.width).toBe(1);
    expect(decoded.height).toBe(1);
    expect(Array.from(decoded.pixels)).toEqual([255, 0, 128]);
  });

  it('rejects unsupported PPM magic headers', () => {
    expect(() => parsePpmRgb24(Buffer.from('P3\n1 1\n255\n0 0 0\n'))).toThrow(/P6/);
  });
});

describe('analyzeRgb24Frame', () => {
  it('detects dark underexposed frames', () => {
    const frame = makeSolidFrame(48, 36, 26, 28, 30);
    const m = analyzeRgb24Frame(frame, 48, 36);
    expect(m.meanLuma).toBeLessThan(0.2);
    expect(m.shadowRatio).toBeGreaterThan(0.95);
    expect(m.highlightRatio).toBe(0);
  });

  it('detects washed-out low-contrast hazy frames', () => {
    const frame = makePatternFrame(64, 48, (x) => {
      const v = 90 + (x / 63) * 40; // compressed dynamic range ~0.16
      return [v, v, v];
    });
    const m = analyzeRgb24Frame(frame, 64, 48);
    expect(m.p02Luma).toBeGreaterThan(0.25);
    expect(m.p98Luma).toBeLessThan(0.6);
    expect(m.dynamicRange).toBeLessThan(0.22);
  });

  it('detects warm vs cool white-balance color casts', () => {
    const warm = makeSolidFrame(48, 36, 165, 130, 95);
    const cool = makeSolidFrame(48, 36, 95, 130, 165);
    const mWarm = analyzeRgb24Frame(warm, 48, 36);
    const mCool = analyzeRgb24Frame(cool, 48, 36);
    expect(mWarm.warmCoolBias).toBeGreaterThan(0.15);
    expect(mCool.warmCoolBias).toBeLessThan(-0.15);
    expect(mWarm.whiteBalanceConfidence).toBeGreaterThan(0.5);
  });

  it('distinguishes sharp high-contrast edges from smooth soft gradients', () => {
    const soft = makePatternFrame(64, 48, (x) => {
      const v = 60 + (x / 63) * 130;
      return [v, v, v];
    });
    const sharp = makePatternFrame(64, 48, (x, y) => {
      const checker = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
      const v = checker ? 220 : 30;
      return [v, v, v];
    });
    const mSoft = analyzeRgb24Frame(soft, 64, 48);
    const mSharp = analyzeRgb24Frame(sharp, 64, 48);
    expect(mSharp.edgeSharpness).toBeGreaterThan(mSoft.edgeSharpness * 3);
  });

  it('distinguishes noisy frames from clean smooth gradients', () => {
    const clean = makePatternFrame(64, 64, (x) => {
      const v = 100 + (x / 63) * 40;
      return [v, v, v];
    });
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };
    const noisy = makePatternFrame(64, 64, (x) => {
      const base = 100 + (x / 63) * 40;
      const grain = rand() * 14;
      return [base + grain, base + grain, base + grain];
    });
    const mClean = analyzeRgb24Frame(clean, 64, 64);
    const mNoisy = analyzeRgb24Frame(noisy, 64, 64);
    expect(mClean.noiseLevel).toBeLessThan(0.05);
    expect(mNoisy.noiseLevel).toBeGreaterThan(mClean.noiseLevel + 0.1);
  });
});

describe('aggregateFrameMetrics', () => {
  it('uses robust medians so a black fade-in outlier does not skew video analysis', () => {
    const black = analyzeRgb24Frame(makeSolidFrame(32, 32, 2, 2, 2), 32, 32);
    const mid = analyzeRgb24Frame(makeSolidFrame(32, 32, 130, 130, 130), 32, 32);
    const agg = aggregateFrameMetrics([black, mid, mid, mid, mid], [0.5, 1, 2, 3, 4]);
    expect(agg.sampleCount).toBe(5);
    expect(agg.medianLuma).toBeGreaterThan(0.45);
    expect(agg.shadowRatio).toBe(0);
  });
});
