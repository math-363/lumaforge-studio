import React from 'react';
import { CheckCircle2, FolderOpen, RefreshCw, Sparkles } from 'lucide-react';
import { formatBytes, formatDuration } from '../../shared/formats';
import type { ExportProgressEvent, ExportResult, VideoProbeInfo } from '../../shared/types';
import { ArCornerReticles, ArRadarScanner, MosaicSystemsMark } from './CyberGraphics';

interface ExportOverlayProps {
  probe: VideoProbeInfo;
  progress: ExportProgressEvent | null;
  result: ExportResult | null;
  onCancel: () => void;
  onReveal: (filePath: string) => void;
  onCloseResult: () => void;
  onEnhanceAnother: () => void;
}

export const ExportOverlay: React.FC<ExportOverlayProps> = ({
  probe,
  progress,
  result,
  onCancel,
  onReveal,
  onCloseResult,
  onEnhanceAnother,
}) => {
  if (!progress && !result) return null;

  if (result && result.outputPath) {
    const elapsedSec = result.durationMs ? result.durationMs / 1000 : 0;
    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-done-title">
        <div className="modal-card is-complete">
          <ArCornerReticles />
          <h2 id="export-done-title" className="modal-title">
            <CheckCircle2 size={21} color="var(--status-success)" aria-hidden="true" />
            <span>Enhanced video saved</span>
          </h2>
          <p className="modal-subtitle">
            Finished in {elapsedSec.toFixed(1)}s using {result.encoderUsed ?? 'FFmpeg'}
            {result.usedHardwareFallback ? ' (automatic CPU fallback)' : ''}.
          </p>

          <div className="success-summary">
            <div>
              <strong>Output size:</strong> {formatBytes(result.outputSizeBytes ?? 0)}{' '}
              <span style={{ color: 'var(--text-muted)' }}>
                (original {formatBytes(probe.fileSizeBytes)})
              </span>
            </div>
            <div className="success-path">{result.outputPath}</div>
            <div className="success-attribution">
              <MosaicSystemsMark size={16} />
              <span>Processed locally by LumaForge Studio · Mosaic Systems</span>
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onCloseResult}>
              Back to Preview
            </button>
            <button type="button" className="btn" onClick={onEnhanceAnother}>
              <RefreshCw size={14} aria-hidden="true" />
              <span>Enhance Another</span>
            </button>
            <div className="btn-primary-wrap">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onReveal(result.outputPath!)}
              >
                <FolderOpen size={14} aria-hidden="true" />
                <span>Show in Finder</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!progress) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-prog-title">
      <div className="modal-card">
        <ArCornerReticles />
        <div className="modal-progress-head">
          <ArRadarScanner compact />
          <div style={{ minWidth: 0 }}>
            <h2 id="export-prog-title" className="modal-title">
              <Sparkles size={18} color="var(--neon-yellow)" aria-hidden="true" />
              <span>
                {progress.stage === 'preparing'
                  ? 'Preparing enhancement…'
                  : progress.stage === 'finalizing'
                    ? 'Finalizing video…'
                    : 'Enhancing video…'}
              </span>
            </h2>
            <p className="modal-subtitle">
              {probe.fileName} · {progress.encoderLabel}
            </p>
          </div>
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={Math.round(progress.percent)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
        </div>

        <div className="progress-stats">
          <span>{Math.round(progress.percent)}%</span>
          <span>
            {progress.speed ? `${progress.speed.toFixed(1)}×` : '—'}
            {progress.etaSec !== null && progress.etaSec > 0
              ? ` · ETA ${formatDuration(progress.etaSec)}`
              : ''}
          </span>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel Export
          </button>
        </div>
      </div>
    </div>
  );
};
