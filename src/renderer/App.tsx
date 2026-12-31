import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  DEFAULT_PRESET,
  DEFAULT_STRENGTH,
  createDefaultEnhancementSettings,
  solveEnhancementRecipe,
} from '../shared/enhancementRecipe';
import { isSupportedVideoFile, suggestEnhancedOutputPath } from '../shared/formats';
import type {
  EnhancementPillarKey,
  EnhancementPreset,
  ExportCodec,
  ExportProgressEvent,
  ExportQuality,
  ExportResult,
  HardwareAccelerationMode,
  MotionPreviewResult,
  PreviewFrameResult,
  ThemePreference,
  ToolStatusReport,
  UpscaleTarget,
  VideoProbeInfo,
  VideoVisualMetrics,
} from '../shared/types';
import { BeforeAfterStage } from './components/BeforeAfterStage';
import { ArCornerReticles, ArRadarScanner, MosaicSystemsMark } from './components/CyberGraphics';
import { DropZone } from './components/DropZone';
import { EnhancementDeck } from './components/EnhancementDeck';
import { ExportOverlay } from './components/ExportOverlay';
import { HeaderBar } from './components/HeaderBar';
import { ToastStack, type ToastMessage } from './components/ToastStack';

const DEFAULT_ENABLED_PILLARS: Record<EnhancementPillarKey, boolean> = {
  lighting: true,
  contrast: true,
  color: true,
  clarity: true,
  sharpness: true,
  denoise: true,
};

const FALLBACK_THEME_KEY = 'lumaforge-theme-v2';

export const App: React.FC = () => {
  const [theme, setTheme] = useState<ThemePreference>(() => {
    try {
      const saved = window.localStorage.getItem(FALLBACK_THEME_KEY);
      if (saved === 'dark' || saved === 'light' || saved === 'system') return saved;
    } catch {
      // Ignore storage failures
    }
    return 'dark';
  });

  const [toolStatus, setToolStatus] = useState<ToolStatusReport | null>(null);
  const [probe, setProbe] = useState<VideoProbeInfo | null>(null);
  const [metrics, setMetrics] = useState<VideoVisualMetrics | null>(null);
  const [preview, setPreview] = useState<PreviewFrameResult | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);

  const [strength, setStrength] = useState<number>(DEFAULT_STRENGTH);
  const [preset, setPreset] = useState<EnhancementPreset>(DEFAULT_PRESET);
  const [enabledPillars, setEnabledPillars] = useState<Record<EnhancementPillarKey, boolean>>(
    DEFAULT_ENABLED_PILLARS,
  );
  const [pillarBiases, setPillarBiases] = useState<Partial<Record<EnhancementPillarKey, number>>>({});
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const [codec, setCodec] = useState<ExportCodec>('h264');
  const [upscale, setUpscale] = useState<UpscaleTarget>('original');
  const [hardwareAcceleration, setHardwareAcceleration] =
    useState<HardwareAccelerationMode>('auto');
  const [preserveMetadata, setPreserveMetadata] = useState<boolean>(true);

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isUpdatingPreview, setIsUpdatingPreview] = useState<boolean>(false);
  const [motionPreview, setMotionPreview] = useState<MotionPreviewResult | null>(null);
  const [isRenderingMotion, setIsRenderingMotion] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<ExportProgressEvent | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dragDepthRef = useRef<number>(0);
  const previewReqIdRef = useRef<number>(0);
  const debounceTimerRef = useRef<number | null>(null);
  const skipNextAutoPreviewRef = useRef<boolean>(false);

  const isMac = window.lumaForge.getPlatform() === 'darwin';

  const pushToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    if (kind !== 'error') {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
    try {
      window.localStorage.setItem(FALLBACK_THEME_KEY, theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    window.lumaForge
      .getToolStatus()
      .then((status) => setToolStatus(status))
      .catch(() => undefined);
  }, []);

  const recipe = useMemo(() => {
    if (!metrics) return null;
    const settings = createDefaultEnhancementSettings(strength, preset);
    settings.overrides.enabled = enabledPillars;
    settings.overrides.bias = pillarBiases;
    return solveEnhancementRecipe(metrics, settings);
  }, [metrics, strength, preset, enabledPillars, pillarBiases]);

  const loadVideoFile = useCallback(
    async (
      filePath: string,
      initialPreset?: EnhancementPreset,
      initialUpscale?: UpscaleTarget,
    ) => {
      if (!filePath) return;
      if (!isSupportedVideoFile(filePath)) {
        pushToast(
          'error',
          'Unsupported file format. Please choose a video file (MP4, MOV, MKV, AVI, WebM, etc.).',
        );
        return;
      }

      const nextPreset = initialPreset ?? DEFAULT_PRESET;
      const nextUpscale = initialUpscale ?? 'original';

      setIsAnalyzing(true);
      setExportResult(null);
      setExportProgress(null);
      setMotionPreview(null);

      try {
        const analyzed = await window.lumaForge.analyzeVideo(filePath);
        skipNextAutoPreviewRef.current = nextPreset === DEFAULT_PRESET && nextUpscale === 'original';
        setProbe(analyzed.probe);
        setMetrics(analyzed.metrics);
        setPreview(analyzed.preview);
        setCurrentTimeSec(analyzed.preview.timestampSec);
        setStrength(DEFAULT_STRENGTH);
        setPreset(nextPreset);
        setUpscale(nextUpscale);
        setEnabledPillars({ ...DEFAULT_ENABLED_PILLARS });
        setPillarBiases({});
        if (analyzed.probe.isHdr) {
          pushToast(
            'info',
            'HDR source detected. Preview & export apply Hable tone-mapping when supported by FFmpeg.',
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        pushToast('error', `Could not open video: ${message}`);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [pushToast],
  );

  const handleOpenVideo = useCallback(
    async (initialPreset?: EnhancementPreset, initialUpscale?: UpscaleTarget) => {
      if (isAnalyzing || exportProgress) return;
      const selected = await window.lumaForge.openVideoDialog();
      if (selected) {
        await loadVideoFile(selected, initialPreset, initialUpscale);
      }
    },
    [isAnalyzing, exportProgress, loadVideoFile],
  );

  // Debounced live preview update whenever strength, look mode, enabled modules, biases, upscale, or scrubber timestamp change
  useEffect(() => {
    if (!probe || !recipe) return;

    if (skipNextAutoPreviewRef.current) {
      skipNextAutoPreviewRef.current = false;
      return;
    }

    setMotionPreview(null);

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      const reqId = ++previewReqIdRef.current;
      setIsUpdatingPreview(true);
      window.lumaForge
        .renderPreview(probe.filePath, currentTimeSec, recipe, upscale)
        .then((nextPreview) => {
          if (reqId === previewReqIdRef.current) {
            setPreview(nextPreview);
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (reqId === previewReqIdRef.current && !msg.includes('PREVIEW_SUPERSEDED')) {
            pushToast('error', `Preview error: ${msg}`);
          }
        })
        .finally(() => {
          if (reqId === previewReqIdRef.current) {
            setIsUpdatingPreview(false);
          }
        });
    }, 140);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [probe, recipe, currentTimeSec, upscale, pushToast]);

  const handleToggleMotionPreview = useCallback(async () => {
    if (!probe || !recipe) return;
    if (motionPreview) {
      setMotionPreview(null);
      return;
    }
    setIsRenderingMotion(true);
    try {
      const clip = await window.lumaForge.renderMotionPreview(
        probe.filePath,
        currentTimeSec,
        recipe,
      );
      setMotionPreview(clip);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushToast('error', `Motion preview error: ${msg}`);
    } finally {
      setIsRenderingMotion(false);
    }
  }, [probe, recipe, currentTimeSec, motionPreview, pushToast]);

  const handleExport = useCallback(async () => {
    if (!probe || !recipe || exportProgress) return;

    const defaultOut = suggestEnhancedOutputPath(probe.filePath, codec);
    const chosenOut = await window.lumaForge.saveVideoDialog(defaultOut, codec);
    if (!chosenOut) return;

    setExportResult(null);
    setExportProgress({
      percent: 0,
      currentTimeSec: 0,
      totalDurationSec: probe.durationSec,
      speed: null,
      etaSec: null,
      encoderLabel: 'Preparing encoder…',
      stage: 'preparing',
    });

    try {
      const result = await window.lumaForge.exportVideo({
        inputPath: probe.filePath,
        outputPath: chosenOut,
        probe,
        recipe,
        quality,
        codec,
        upscale,
        hardwareAcceleration,
        preserveMetadata,
      });
      setExportProgress(null);
      if (result.canceled) {
        pushToast('info', 'Export canceled.');
      } else {
        setExportResult(result);
      }
    } catch (err) {
      setExportProgress(null);
      const message = err instanceof Error ? err.message : String(err);
      pushToast('error', `Export failed: ${message}`);
    }
  }, [probe, recipe, codec, quality, upscale, hardwareAcceleration, preserveMetadata, exportProgress, pushToast]);

  const handleCancelExport = useCallback(async () => {
    await window.lumaForge.cancelExport();
  }, []);

  const handleTogglePillar = useCallback((pillar: EnhancementPillarKey) => {
    setEnabledPillars((prev) => ({ ...prev, [pillar]: !prev[pillar] }));
  }, []);

  const handlePillarBiasChange = useCallback((pillar: EnhancementPillarKey, bias: number) => {
    setPillarBiases((prev) => ({ ...prev, [pillar]: bias }));
  }, []);

  const handleResetAuto = useCallback(() => {
    setStrength(DEFAULT_STRENGTH);
    setPreset(DEFAULT_PRESET);
    setEnabledPillars({ ...DEFAULT_ENABLED_PILLARS });
    setPillarBiases({});
  }, []);

  const handleEnhanceAnother = useCallback(() => {
    setExportResult(null);
    setExportProgress(null);
    setMotionPreview(null);
    setProbe(null);
    setMetrics(null);
    setPreview(null);
    setCurrentTimeSec(0);
    setStrength(DEFAULT_STRENGTH);
    setPreset(DEFAULT_PRESET);
    setUpscale('original');
    setEnabledPillars({ ...DEFAULT_ENABLED_PILLARS });
    setPillarBiases({});
  }, []);

  // Subscribe to export progress and native menu shortcuts
  useEffect(() => {
    const offProgress = window.lumaForge.onExportProgress((event) => {
      setExportProgress(event);
    });
    const offOpen = window.lumaForge.onMenuOpenVideo(() => {
      void handleOpenVideo();
    });
    const offExport = window.lumaForge.onMenuExportVideo(() => {
      void handleExport();
    });
    return () => {
      offProgress();
      offOpen();
      offExport();
    };
  }, [handleOpenVideo, handleExport]);

  // Window-wide drag & drop support
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current += 1;
      if (dragDepthRef.current === 1) {
        setIsDragging(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDragging(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);
      if (exportProgress || isAnalyzing) return;

      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const filePath = window.lumaForge.getPathForFile(file);
      if (!filePath) {
        pushToast('error', 'Could not read dropped file path. Try "Choose Video File".');
        return;
      }
      void loadVideoFile(filePath);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [exportProgress, isAnalyzing, loadVideoFile, pushToast]);

  const canUseHardwareAccel = Boolean(
    toolStatus?.encoders.h264VideoToolbox || toolStatus?.encoders.hevcVideoToolbox,
  );

  return (
    <div className="app-shell">
      <HeaderBar
        probe={probe}
        theme={theme}
        isMac={isMac}
        hasHardwareAccel={canUseHardwareAccel}
        disabled={isAnalyzing || Boolean(exportProgress)}
        onOpenVideo={() => void handleOpenVideo()}
        onThemeChange={setTheme}
      />

      <main className="main-content">
        {isAnalyzing ? (
          <section className="analyzing-state" aria-live="polite">
            <div className="analyzing-card">
              <ArCornerReticles />
              <ArRadarScanner />
              <span className="analyzing-kicker">AR.SCAN // LUMAFORGE ENGINE v2.0</span>
              <h2 className="analyzing-title">Analyzing video picture quality…</h2>
              <p className="analyzing-subtitle">
                Measuring 1:1 optical sharpness, sensor noise, dynamic range, white balance,
                saturation, and exposure across sampled scenes.
              </p>
            </div>
          </section>
        ) : probe && metrics && recipe && preview ? (
          <div className="studio-workspace">
            <BeforeAfterStage
              probe={probe}
              preview={preview}
              motionPreview={motionPreview}
              isRenderingMotion={isRenderingMotion}
              currentTimeSec={currentTimeSec}
              sampleTimestampsSec={metrics.sampleTimestampsSec}
              isUpdating={isUpdatingPreview}
              onSeek={setCurrentTimeSec}
              onToggleMotionPreview={() => void handleToggleMotionPreview()}
            />
            <EnhancementDeck
              recipe={recipe}
              strength={strength}
              preset={preset}
              enabledPillars={enabledPillars}
              pillarBiases={pillarBiases}
              quality={quality}
              codec={codec}
              upscale={upscale}
              hardwareAcceleration={hardwareAcceleration}
              preserveMetadata={preserveMetadata}
              isExporting={Boolean(exportProgress)}
              canUseHardwareAccel={canUseHardwareAccel}
              onStrengthChange={setStrength}
              onPresetChange={setPreset}
              onResetAuto={handleResetAuto}
              onTogglePillar={handleTogglePillar}
              onPillarBiasChange={handlePillarBiasChange}
              onQualityChange={setQuality}
              onCodecChange={setCodec}
              onUpscaleChange={setUpscale}
              onHardwareAccelChange={setHardwareAcceleration}
              onPreserveMetadataChange={setPreserveMetadata}
              onExport={() => void handleExport()}
            />
          </div>
        ) : (
          <DropZone
            isDragging={isDragging}
            onChooseVideo={(nextPreset, nextUpscale) =>
              void handleOpenVideo(nextPreset, nextUpscale)
            }
          />
        )}
      </main>

      <footer className="app-footer">
        <span className="footer-left">
          <MosaicSystemsMark size={20} />
          <span>MOSAIC SYSTEMS // VISUAL ENHANCEMENT DIVISION</span>
        </span>
        <span className="footer-right">
          LUMAFORGE STUDIO v2.0 · 100% LOCAL · © 2026 MOSAIC SYSTEMS
        </span>
      </footer>

      {isDragging && probe && !exportProgress && (
        <div className="drag-overlay" aria-hidden="true">
          <div className="drag-overlay-card">
            <ArCornerReticles />
            <Upload size={32} color="var(--neon-yellow)" />
            <span>Drop video to replace and auto-enhance</span>
          </div>
        </div>
      )}

      {probe && (
        <ExportOverlay
          probe={probe}
          progress={exportProgress}
          result={exportResult}
          onCancel={() => void handleCancelExport()}
          onReveal={(filePath) => void window.lumaForge.revealInFileManager(filePath)}
          onCloseResult={() => setExportResult(null)}
          onEnhanceAnother={handleEnhanceAnother}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export default App;
