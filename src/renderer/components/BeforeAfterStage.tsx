import React, { useCallback, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { formatDuration, formatTimestampPrecise } from '../../shared/formats';
import type { PreviewFrameResult, VideoProbeInfo } from '../../shared/types';
import { ArCornerReticles } from './CyberGraphics';

export type PreviewViewMode = 'split' | 'side' | 'original';

interface BeforeAfterStageProps {
  probe: VideoProbeInfo;
  preview: PreviewFrameResult;
  currentTimeSec: number;
  sampleTimestampsSec: number[];
  isUpdating: boolean;
  onSeek: (timestampSec: number) => void;
}

export const BeforeAfterStage: React.FC<BeforeAfterStageProps> = ({
  probe,
  preview,
  currentTimeSec,
  sampleTimestampsSec,
  isUpdating,
  onSeek,
}) => {
  const [viewMode, setViewMode] = useState<PreviewViewMode>('split');
  const [splitPct, setSplitPct] = useState<number>(50);
  const [holdOriginal, setHoldOriginal] = useState<boolean>(false);
  const frameBoxRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const rect = frameBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(2, Math.min(98, pct)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== 'split') return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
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

  return (
    <section className="stage-section" aria-label="Before and after video preview">
      <div className="stage-toolbar">
        <div className="segmented-control" role="tablist" aria-label="Comparison view">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'split'}
            className={viewMode === 'split' ? 'active' : ''}
            onClick={() => setViewMode('split')}
          >
            Split
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'side'}
            className={viewMode === 'side' ? 'active' : ''}
            onClick={() => setViewMode('side')}
          >
            Side by Side
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'original'}
            className={viewMode === 'original' ? 'active' : ''}
            onPointerDown={() => setHoldOriginal(true)}
            onPointerUp={() => setHoldOriginal(false)}
            onPointerLeave={() => setHoldOriginal(false)}
            onClick={() => setViewMode(viewMode === 'original' ? 'split' : 'original')}
          >
            {viewMode === 'original' ? 'Showing Original' : 'Original'}
          </button>
        </div>

        <div className="stage-status" aria-live="polite">
          {probe.isHdr && (
            <span className="hdr-pill" title="HDR source detected — output exports in SDR Rec.709">
              HDR → SDR
            </span>
          )}
          {isUpdating ? (
            <>
              <span className="spinner spinner-sm" aria-hidden="true" />
              <span>Updating preview…</span>
            </>
          ) : (
            <span>
              {probe.width}×{probe.height} · {preview.renderMs} ms
            </span>
          )}
        </div>
      </div>

      <div className="stage-canvas">
        {viewMode === 'side' ? (
          <div className="side-by-side-grid">
            <div className="side-panel">
              <img
                src={preview.originalDataUrl}
                alt="Original video frame"
                className="preview-img"
                draggable={false}
              />
              <span className="stage-corner-label left">RAW // ORIGINAL</span>
            </div>
            <div className="side-panel">
              <img
                src={preview.enhancedDataUrl}
                alt="Enhanced video frame"
                className="preview-img"
                draggable={false}
              />
              <span className="stage-corner-label right">AR.OUT // ENHANCED</span>
            </div>
          </div>
        ) : (
          <div
            ref={frameBoxRef}
            className="split-frame-box"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            <ArCornerReticles />
            <img
              src={preview.originalDataUrl}
              alt="Original video frame"
              className="preview-img"
              draggable={false}
            />

            {!showOriginalOnly && (
              <img
                src={preview.enhancedDataUrl}
                alt="Enhanced video frame"
                className="split-enhanced-layer"
                draggable={false}
                style={
                  viewMode === 'split'
                    ? { clipPath: `inset(0 0 0 ${splitPct}%)` }
                    : undefined
                }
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
                  onKeyDown={handleSliderKeyDown}
                >
                  <MoveHorizontal size={16} aria-hidden="true" />
                </div>
                <span className="stage-corner-label left">RAW // ORIGINAL</span>
                <span className="stage-corner-label right">AR.OUT // ENHANCED</span>
              </>
            )}

            {showOriginalOnly && (
              <span className="stage-corner-label left">RAW // ORIGINAL</span>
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
