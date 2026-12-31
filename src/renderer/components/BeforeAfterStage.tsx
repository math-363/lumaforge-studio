import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Film, MoveHorizontal, Square } from 'lucide-react';
import { formatDuration, formatTimestampPrecise } from '../../shared/formats';
import type {
  MotionPreviewResult,
  PreviewFrameResult,
  VideoProbeInfo,
} from '../../shared/types';
import { ArCornerReticles } from './CyberGraphics';

export type PreviewViewMode = 'split' | 'side' | 'original';
type ZoomLevel = 1 | 2 | 3;

interface BeforeAfterStageProps {
  probe: VideoProbeInfo;
  preview: PreviewFrameResult;
  motionPreview: MotionPreviewResult | null;
  isRenderingMotion: boolean;
  currentTimeSec: number;
  sampleTimestampsSec: number[];
  isUpdating: boolean;
  onSeek: (timestampSec: number) => void;
  onToggleMotionPreview: () => void;
}

function formatDeltaPct(val: number): string {
  return val >= 0 ? `+${val}%` : `${val}%`;
}

export const BeforeAfterStage: React.FC<BeforeAfterStageProps> = ({
  probe,
  preview,
  motionPreview,
  isRenderingMotion,
  currentTimeSec,
  sampleTimestampsSec,
  isUpdating,
  onSeek,
  onToggleMotionPreview,
}) => {
  const [viewMode, setViewMode] = useState<PreviewViewMode>('split');
  const [splitPct, setSplitPct] = useState<number>(50);
  const [holdOriginal, setHoldOriginal] = useState<boolean>(false);
  const [zoom, setZoom] = useState<ZoomLevel>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const frameBoxRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef<boolean>(false);
  const draggingPanRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Reset pan when returning to 1x
  useEffect(() => {
    if (zoom === 1) {
      setPan({ x: 0, y: 0 });
    }
  }, [zoom]);

  // Keyboard Spacebar hold-to-flash-Original (unless focused in an input/select/button)
  useEffect(() => {
    const isInteractiveTag = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return (
        tag === 'input' ||
        tag === 'select' ||
        tag === 'textarea' ||
        tag === 'button' ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isInteractiveTag(e.target) && !motionPreview) {
        e.preventDefault();
        setHoldOriginal(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setHoldOriginal(false);
      }
    };
    const onBlur = () => setHoldOriginal(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [motionPreview]);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const rect = frameBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(2, Math.min(98, pct)));
  }, []);

  const handleHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== 'split') return;
    e.stopPropagation();
    draggingSplitRef.current = true;
    frameBoxRef.current?.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handleFramePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== 'split' || motionPreview) return;
    if (zoom > 1) {
      draggingPanRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    draggingSplitRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handleFramePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingSplitRef.current) {
      updateSplitFromClientX(e.clientX);
      return;
    }
    if (draggingPanRef.current && zoom > 1) {
      const rect = frameBoxRef.current?.getBoundingClientRect();
      const maxPanX = rect ? (rect.width * (zoom - 1)) / 2 : 300;
      const maxPanY = rect ? (rect.height * (zoom - 1)) / 2 : 200;
      const dx = e.clientX - draggingPanRef.current.startX;
      const dy = e.clientY - draggingPanRef.current.startY;
      setPan({
        x: Math.max(-maxPanX, Math.min(maxPanX, draggingPanRef.current.origX + dx)),
        y: Math.max(-maxPanY, Math.min(maxPanY, draggingPanRef.current.origY + dy)),
      });
    }
  };

  const handleFramePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingSplitRef.current || draggingPanRef.current) {
      draggingSplitRef.current = false;
      draggingPanRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleSliderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 3;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSplitPct((v) => Math.max(0, v - step));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSplitPct((v) => Math.min(100, v + step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSplitPct(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setSplitPct(100);
    }
  };

  const showOriginalOnly = viewMode === 'original' || holdOriginal;
  const maxDuration = Math.max(0.1, probe.durationSec);
  const delta = preview.deltaStats;
  const imgZoomStyle: React.CSSProperties =
    zoom > 1
      ? {
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
        }
      : {};

  return (
    <section className="stage-section" aria-label="Before and after video preview">
      <div className="stage-toolbar">
        <div className="stage-toolbar-left">
          <div className="segmented-control" role="tablist" aria-label="Comparison view">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'split' && !motionPreview}
              className={viewMode === 'split' && !motionPreview ? 'active' : ''}
              onClick={() => {
                if (motionPreview) onToggleMotionPreview();
                setViewMode('split');
              }}
            >
              Split
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'side' && !motionPreview}
              className={viewMode === 'side' && !motionPreview ? 'active' : ''}
              onClick={() => {
                if (motionPreview) onToggleMotionPreview();
                setViewMode('side');
              }}
            >
              Side by Side
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'original' && !motionPreview}
              className={viewMode === 'original' && !motionPreview ? 'active' : ''}
              onPointerDown={() => {
                if (!motionPreview) setHoldOriginal(true);
              }}
              onPointerUp={() => setHoldOriginal(false)}
              onPointerLeave={() => setHoldOriginal(false)}
              onClick={() => {
                if (motionPreview) onToggleMotionPreview();
                setViewMode(viewMode === 'original' ? 'split' : 'original');
              }}
            >
              {viewMode === 'original' ? 'Showing Original' : 'Original'}
            </button>
          </div>

          <div className="segmented-control zoom-control" role="group" aria-label="Pixel zoom">
            {([1, 2, 3] as ZoomLevel[]).map((level) => (
              <button
                key={level}
                type="button"
                className={zoom === level ? 'active' : ''}
                disabled={Boolean(motionPreview)}
                title={level === 1 ? 'Fit frame' : `Zoom ${level}× (drag frame to pan)`}
                onClick={() => setZoom(level)}
              >
                {level}×
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`motion-loop-btn${motionPreview ? ' active' : ''}`}
            disabled={isRenderingMotion}
            onClick={onToggleMotionPreview}
            title="Render and loop a 2.8s split-screen video preview at the current timestamp"
          >
            {isRenderingMotion ? (
              <>
                <span className="spinner spinner-sm" aria-hidden="true" />
                <span>Rendering…</span>
              </>
            ) : motionPreview ? (
              <>
                <Square size={11} aria-hidden="true" />
                <span>Stop Loop</span>
              </>
            ) : (
              <>
                <Film size={12} aria-hidden="true" />
                <span>▶ 3s Motion Loop</span>
              </>
            )}
          </button>
        </div>

        <div className="stage-status" aria-live="polite">
          {delta && !motionPreview && (
            <div className="delta-pills" aria-label="Measured enhancement gains">
              <span className="delta-pill pill-cyan">
                DETAIL {formatDeltaPct(delta.detailGainPct)}
              </span>
              <span className="delta-pill pill-yellow">
                CONTRAST {formatDeltaPct(delta.contrastGainPct)}
              </span>
              <span className="delta-pill pill-lime">
                COLOR {formatDeltaPct(delta.colorGainPct)}
              </span>
            </div>
          )}
          {probe.isHdr && (
            <span className="hdr-pill" title="HDR source detected — tone-mapped cleanly when supported">
              HDR
            </span>
          )}
          {isUpdating ? (
            <>
              <span className="spinner spinner-sm" aria-hidden="true" />
              <span>Updating…</span>
            </>
          ) : (
            <span>
              {motionPreview
                ? `LOOP ${motionPreview.durationSec.toFixed(1)}s · ${motionPreview.renderMs} ms`
                : `${preview.width}×${preview.height} · ${preview.renderMs} ms`}
            </span>
          )}
        </div>
      </div>

      <div className="stage-canvas">
        {motionPreview ? (
          <div className="split-frame-box motion-frame-box">
            <ArCornerReticles />
            <video
              src={motionPreview.videoDataUrl}
              className="preview-img preview-video"
              autoPlay
              loop
              muted
              playsInline
            />
            <span className="stage-corner-label left">RAW // ORIGINAL</span>
            <span className="stage-corner-label right">AR.OUT // ENHANCED</span>
          </div>
        ) : viewMode === 'side' ? (
          <div className="side-by-side-grid">
            <div className="side-panel">
              <img
                src={preview.originalDataUrl}
                alt="Original video frame"
                className="preview-img"
                style={imgZoomStyle}
                draggable={false}
              />
              <span className="stage-corner-label left">RAW // ORIGINAL</span>
            </div>
            <div className="side-panel">
              <img
                src={preview.enhancedDataUrl}
                alt="Enhanced video frame"
                className="preview-img"
                style={imgZoomStyle}
                draggable={false}
              />
              <span className="stage-corner-label right">AR.OUT // ENHANCED</span>
            </div>
          </div>
        ) : (
          <div
            ref={frameBoxRef}
            className={`split-frame-box${zoom > 1 ? ' is-zoomed' : ''}`}
            onPointerDown={handleFramePointerDown}
            onPointerMove={handleFramePointerMove}
            onPointerUp={handleFramePointerUp}
          >
            <ArCornerReticles />
            <img
              src={preview.originalDataUrl}
              alt="Original video frame"
              className="preview-img"
              style={imgZoomStyle}
              draggable={false}
            />

            {!showOriginalOnly && (
              <img
                src={preview.enhancedDataUrl}
                alt="Enhanced video frame"
                className="split-enhanced-layer"
                draggable={false}
                style={{
                  ...imgZoomStyle,
                  ...(viewMode === 'split'
                    ? { clipPath: `inset(0 0 0 ${splitPct}%)` }
                    : undefined),
                }}
              />
            )}

            {viewMode === 'split' && !holdOriginal && (
              <>
                <div
                  className="split-divider-line"
                  style={{ left: `${splitPct}%` }}
                  aria-hidden="true"
                />
                <div
                  className="split-handle"
                  style={{ left: `${splitPct}%` }}
                  role="slider"
                  tabIndex={0}
                  aria-label="Before and after split divider"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(splitPct)}
                  onPointerDown={handleHandlePointerDown}
                  onKeyDown={handleSliderKeyDown}
                >
                  <MoveHorizontal size={16} aria-hidden="true" />
                </div>
                <span className="stage-corner-label left">RAW // ORIGINAL</span>
                <span className="stage-corner-label right">AR.OUT // ENHANCED</span>
              </>
            )}

            {showOriginalOnly && (
              <span className="stage-corner-label left">
                RAW // ORIGINAL {holdOriginal ? '(HOLD)' : ''}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="scrubber-bar">
        <span className="timecode">{formatTimestampPrecise(currentTimeSec)}</span>
        <div className="scrubber-track-wrap">
          {sampleTimestampsSec.map((ts) => {
            const pct = Math.max(0, Math.min(100, (ts / maxDuration) * 100));
            return (
              <button
                key={ts}
                type="button"
                className="sample-dot"
                style={{ left: `${pct}%` }}
                title={`Jump to analyzed scene (${formatTimestampPrecise(ts)})`}
                aria-label={`Jump to analyzed scene at ${formatTimestampPrecise(ts)}`}
                onClick={() => onSeek(ts)}
              />
            );
          })}
          <input
            type="range"
            className="range-scrubber"
            min={0}
            max={maxDuration}
            step={0.1}
            value={Math.min(currentTimeSec, maxDuration)}
            aria-label="Preview timeline timestamp"
            onChange={(e) => onSeek(Number(e.target.value))}
          />
        </div>
        <span className="timecode right">{formatDuration(probe.durationSec)}</span>
      </div>
    </section>
  );
};
