import React from 'react';
import { ChevronRight, Download, Sparkles } from 'lucide-react';
import { DEFAULT_STRENGTH } from '../../shared/enhancementRecipe';
import type {
  EnhancementPillarKey,
  EnhancementRecipe,
  ExportCodec,
  ExportQuality,
  HardwareAccelerationMode,
} from '../../shared/types';

interface EnhancementDeckProps {
  recipe: EnhancementRecipe;
  strength: number;
  enabledPillars: Record<EnhancementPillarKey, boolean>;
  quality: ExportQuality;
  codec: ExportCodec;
  hardwareAcceleration: HardwareAccelerationMode;
  preserveMetadata: boolean;
  isExporting: boolean;
  canUseHardwareAccel: boolean;
  onStrengthChange: (strength: number) => void;
  onResetAuto: () => void;
  onTogglePillar: (pillar: EnhancementPillarKey) => void;
  onQualityChange: (quality: ExportQuality) => void;
  onCodecChange: (codec: ExportCodec) => void;
  onHardwareAccelChange: (mode: HardwareAccelerationMode) => void;
  onPreserveMetadataChange: (preserve: boolean) => void;
  onExport: () => void;
}

const PILLAR_LABELS: Array<{ key: EnhancementPillarKey; label: string }> = [
  { key: 'lighting', label: 'Lighting' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'color', label: 'Color' },
  { key: 'clarity', label: 'Clarity' },
  { key: 'sharpness', label: 'Sharpness' },
  { key: 'denoise', label: 'Denoise' },
];

export const EnhancementDeck: React.FC<EnhancementDeckProps> = ({
  recipe,
  strength,
  enabledPillars,
  quality,
  codec,
  hardwareAcceleration,
  preserveMetadata,
  isExporting,
  canUseHardwareAccel,
  onStrengthChange,
  onResetAuto,
  onTogglePillar,
  onQualityChange,
  onCodecChange,
  onHardwareAccelChange,
  onPreserveMetadataChange,
  onExport,
}) => {
  const anyDisabled = PILLAR_LABELS.some((p) => !enabledPillars[p.key]);
  const isModified = strength !== DEFAULT_STRENGTH || anyDisabled;

  return (
    <section className="enhancement-deck" aria-label="Enhancement controls">
      <div className="deck-summary-row">
        <div className="deck-headline-group">
          <div className="deck-headline">
            <Sparkles size={15} className="deck-headline-icon" aria-hidden="true" />
            <span>{recipe.summaryHeadline}</span>
          </div>
          <div className="badge-strip" aria-label="Automatic enhancements applied">
            {recipe.badges.map((badge) => (
              <span
                key={badge.pillar}
                className={`auto-badge mag-${badge.magnitude}`}
              >
                <span className="auto-badge-dot" aria-hidden="true" />
                <strong>{badge.label}:</strong> {badge.detail}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="deck-main-row">
        <div className="strength-control">
          <div className="strength-header">
            <label htmlFor="enhancement-strength-slider" className="strength-label">
              Enhancement Strength
            </label>
            <div className="strength-value-group">
              {isModified && (
                <button
                  type="button"
                  className="reset-link"
                  onClick={onResetAuto}
                >
                  Reset to Auto
                </button>
              )}
              <output
                htmlFor="enhancement-strength-slider"
                className="strength-readout"
              >
                {Math.round(strength)}%
              </output>
            </div>
          </div>

          <input
            id="enhancement-strength-slider"
            type="range"
            className="strength-slider"
            min={0}
            max={100}
            step={1}
            value={strength}
            style={{ '--fill-pct': `${strength}%` } as React.CSSProperties}
            onChange={(e) => onStrengthChange(Number(e.target.value))}
          />

          <div className="strength-ticks" aria-hidden="true">
            <span>0% Original</span>
            <span>40% Subtle</span>
            <span>75% Auto</span>
            <span>100% Max</span>
          </div>
        </div>

        <div className="export-cta-group">
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={onExport}
            disabled={isExporting}
          >
            <Download size={17} aria-hidden="true" />
            <span>Export Enhanced Video</span>
          </button>
          <span className="export-meta-caption">
            MP4 · {codec === 'hevc' ? 'HEVC (H.265)' : 'H.264'} ·{' '}
            {quality === 'compact' ? 'Compact' : quality === 'maximum' ? 'Maximum' : 'Balanced'}
          </span>
        </div>
      </div>

      <details className="options-drawer">
        <summary className="options-summary">
          <ChevronRight size={14} className="options-chevron" aria-hidden="true" />
          <span>Fine-Tune &amp; Export Options</span>
        </summary>

        <div className="options-body">
          <div>
            <div className="options-block-title">Enhancement Modules</div>
            <div className="pillar-pills">
              {PILLAR_LABELS.map(({ key, label }) => {
                const active = enabledPillars[key];
                return (
                  <button
                    key={key}
                    type="button"
                    className={`pillar-pill${active ? ' active' : ''}`}
                    aria-pressed={active}
                    onClick={() => onTogglePillar(key)}
                  >
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="options-block-title">Output Settings</div>
            <div className="export-fields-grid">
              <label className="field-label">
                Quality
                <select
                  className="field-select"
                  value={quality}
                  onChange={(e) => onQualityChange(e.target.value as ExportQuality)}
                >
                  <option value="compact">Compact</option>
                  <option value="balanced">Balanced (Recommended)</option>
                  <option value="maximum">Maximum Quality</option>
                </select>
              </label>

              <label className="field-label">
                Codec
                <select
                  className="field-select"
                  value={codec}
                  onChange={(e) => onCodecChange(e.target.value as ExportCodec)}
                >
                  <option value="h264">H.264 (Best Compatibility)</option>
                  <option value="hevc">HEVC / H.265 (Smaller Files)</option>
                </select>
              </label>

              <label className="field-label">
                Encoder
                <select
                  className="field-select"
                  value={hardwareAcceleration}
                  onChange={(e) =>
                    onHardwareAccelChange(e.target.value as HardwareAccelerationMode)
                  }
                >
                  <option value="auto">
                    {canUseHardwareAccel ? 'Auto (VideoToolbox)' : 'Auto'}
                  </option>
                  <option value="software">Software CPU (x264/x265)</option>
                </select>
              </label>
            </div>

            <label className="field-checkbox">
              <input
                type="checkbox"
                checked={preserveMetadata}
                onChange={(e) => onPreserveMetadataChange(e.target.checked)}
              />
              <span>Preserve original video metadata tags</span>
            </label>
          </div>
        </div>
      </details>
    </section>
  );
};
