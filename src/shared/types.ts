export type EnhancementPillarKey =
  | 'lighting'
  | 'contrast'
  | 'color'
  | 'clarity'
  | 'sharpness'
  | 'denoise';

export type EnhancementPreset = 'supercharge' | 'ultra' | 'cinema' | 'lowlight' | 'natural';
export type UpscaleTarget = 'original' | '1080p' | '4k';

export type ExportQuality = 'compact' | 'balanced' | 'maximum';
export type ExportCodec = 'h264' | 'hevc';
export type HardwareAccelerationMode = 'auto' | 'software';
export type ThemePreference = 'system' | 'dark' | 'light';

export interface VideoProbeInfo {
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  containerFormat: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  pixelFormat: string;
  bitrateBps: number | null;
  colorSpace: string | null;
  colorTransfer: string | null;
  colorPrimaries: string | null;
  colorRange: string | null;
  isHdr: boolean;
  hasAudio: boolean;
  audioCodec: string | null;
  audioSampleRate: number | null;
  audioChannels: number | null;
}

export interface FrameVisualMetrics {
  meanLuma: number;
  medianLuma: number;
  p02Luma: number;
  p05Luma: number;
  p95Luma: number;
  p98Luma: number;
  dynamicRange: number;
  lumaStdDev: number;
  shadowRatio: number;
  highlightRatio: number;
  meanR: number;
  meanG: number;
  meanB: number;
  warmCoolBias: number;
  greenMagentaBias: number;
  whiteBalanceConfidence: number;
  meanSaturation: number;
  p90Saturation: number;
  edgeSharpness: number;
  noiseLevel: number;
}

export interface VideoVisualMetrics extends FrameVisualMetrics {
  sampleCount: number;
  sampleTimestampsSec: number[];
  isHdr?: boolean;
}

export interface EnhancementOverrides {
  enabled: Record<EnhancementPillarKey, boolean>;
  bias?: Partial<Record<EnhancementPillarKey, number>>;
}

export interface EnhancementSettings {
  /** Overall enhancement intensity from 0 (original passthrough) to 100 (maximum). */
  strength: number;
  preset: EnhancementPreset;
  overrides: EnhancementOverrides;
}

export interface CurveControlPoints {
  xBlack: number;
  y22: number;
  y50: number;
  y78: number;
  xWhite: number;
}

export interface ComputedFilterParams {
  denoise: {
    lumaSpatial: number;
    chromaSpatial: number;
    lumaTemporal: number;
    chromaTemporal: number;
  };
  deband: number;
  eq: {
    brightness: number;
    contrast: number;
    gamma: number;
    saturation: number;
  };
  curves: CurveControlPoints;
  colorbalance: {
    rs: number;
    gs: number;
    bs: number;
    rm: number;
    gm: number;
    bm: number;
    rh: number;
    gh: number;
    bh: number;
  };
  vibrance: number;
  localContrast: number;
  clarity: number;
  microDetail: number;
  sharpness: number;
}

export type ImprovementMagnitude = 'none' | 'subtle' | 'moderate' | 'strong';

export interface ImprovementBadge {
  pillar: EnhancementPillarKey;
  label: string;
  detail: string;
  magnitude: ImprovementMagnitude;
}

export interface EnhancementRecipe {
  settings: EnhancementSettings;
  params: ComputedFilterParams;
  filterChain: string;
  badges: ImprovementBadge[];
  summaryHeadline: string;
}

export interface PreviewDeltaStats {
  lumaDeltaPct: number;
  contrastGainPct: number;
  colorGainPct: number;
  detailGainPct: number;
}

export interface PreviewFrameResult {
  timestampSec: number;
  originalDataUrl: string;
  enhancedDataUrl: string;
  renderMs: number;
  width: number;
  height: number;
  deltaStats?: PreviewDeltaStats;
}

export interface MotionPreviewResult {
  videoDataUrl: string;
  durationSec: number;
  renderMs: number;
}

export interface AnalyzeVideoResult {
  probe: VideoProbeInfo;
  metrics: VideoVisualMetrics;
  recipe: EnhancementRecipe;
  preview: PreviewFrameResult;
  suggestedOutputPath: string;
}

export interface ExportRequest {
  inputPath: string;
  outputPath: string;
  probe: VideoProbeInfo;
  recipe: EnhancementRecipe;
  quality: ExportQuality;
  codec: ExportCodec;
  upscale: UpscaleTarget;
  hardwareAcceleration: HardwareAccelerationMode;
  preserveMetadata: boolean;
}

export interface ExportProgressEvent {
  percent: number;
  currentTimeSec: number;
  totalDurationSec: number;
  speed: number | null;
  etaSec: number | null;
  encoderLabel: string;
  stage: 'preparing' | 'encoding' | 'finalizing';
}

export interface ExportResult {
  canceled?: boolean;
  outputPath?: string;
  outputSizeBytes?: number;
  durationMs?: number;
  encoderUsed?: string;
  usedHardwareFallback?: boolean;
}

export interface ToolBinaryStatus {
  available: boolean;
  path?: string;
  source?: 'npm' | 'bundled' | 'system';
  version?: string;
}

export interface EncoderAvailability {
  h264VideoToolbox: boolean;
  hevcVideoToolbox: boolean;
  libx264: boolean;
  libx265: boolean;
}

export interface ToolStatusReport {
  platform: string;
  arch: string;
  ffmpeg: ToolBinaryStatus;
  ffprobe: ToolBinaryStatus;
  encoders: EncoderAvailability;
}

export interface LumaForgeApi {
  getToolStatus: () => Promise<ToolStatusReport>;
  openVideoDialog: () => Promise<string | null>;
  saveVideoDialog: (defaultPath: string, codec: ExportCodec) => Promise<string | null>;
  analyzeVideo: (filePath: string) => Promise<AnalyzeVideoResult>;
  renderPreview: (
    filePath: string,
    timestampSec: number,
    recipe: EnhancementRecipe,
    upscale?: UpscaleTarget,
  ) => Promise<PreviewFrameResult>;
  renderMotionPreview: (
    filePath: string,
    timestampSec: number,
    recipe: EnhancementRecipe,
  ) => Promise<MotionPreviewResult>;
  exportVideo: (request: ExportRequest) => Promise<ExportResult>;
  cancelExport: () => Promise<boolean>;
  revealInFileManager: (filePath: string) => Promise<void>;
  getPlatform: () => string;
  getPathForFile: (file: File) => string;
  onExportProgress: (callback: (event: ExportProgressEvent) => void) => () => void;
  onMenuOpenVideo: (callback: () => void) => () => void;
  onMenuExportVideo: (callback: () => void) => () => void;
}
