import React from 'react';
import { ChevronRight, Download, Flame, Sparkles, Zap } from 'lucide-react';
import {
  DEFAULT_PRESET,
  DEFAULT_STRENGTH,
  ENHANCEMENT_PRESETS,
  MAX_STRENGTH,
} from '../../shared/enhancementRecipe';
import type {
  EnhancementPillarKey,
  EnhancementPreset,
  EnhancementRecipe,
  ExportCodec,
  ExportQuality,
  HardwareAccelerationMode,
  UpscaleTarget,
} from '../../shared/types';

interface EnhancementDeckProps {
  recipe: EnhancementRecipe;
  strength: number;
  preset: EnhancementPreset;
  enabledPillars: Record<EnhancementPillarKey, boolean>;
  pillarBiases: Partial<Record<EnhancementPillarKey, number>>;
  quality: ExportQuality;
  codec: ExportCodec;
  upscale: UpscaleTarget;
  hardwareAcceleration: HardwareAccelerationMode;
  preserveMetadata: boolean;
  isExporting: boolean;
  canUseHardwareAccel: boolean;
  onStrengthChange: (strength: number) => void;
  onPresetChange: (preset: EnhancementPreset) => void;
  onResetAuto: () => void;
  onTogglePillar: (pillar: EnhancementPillarKey) => void;
  onPillarBiasChange: (pillar: EnhancementPillarKey, bias: number) => void;
  onQualityChange: (quality: ExportQuality) => void;
  onCodecChange: (codec: ExportCodec) => void;
  onUpscaleChange: (upscale: UpscaleTarget) => void;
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
  preset,
  enabledPillars,
  pillarBiases,
  quality,
  codec,
  upscale,
  hardwareAcceleration,
  preserveMetadata,
  isExporting,
  canUseHardwareAccel,
  onStrengthChange,
  onPresetChange,
  onResetAuto,
  onTogglePillar,
  onPillarBiasChange,
  onQualityChange,
  onCodecChange,
  onUpscaleChange,
  onHardwareAccelChange,
  onPreserveMetadataChange,
  onExport,
}) => {
  const anyDisabled = PILLAR_LABELS.some((p) => !enabledPillars[p.key]);
  const anyBiased = PILLAR_LABELS.some((p) => Math.abs(pillarBiases[p.key] ?? 0) > 0.01);
  const isModified =
    strength !== DEFAULT_STRENGTH || preset !== DEFAULT_PRESET || anyDisabled || anyBiased;

  const upscaleSuffix =
    upscale === '4k' ? ' · 4K Upscale' : upscale === '1080p' ? ' · 1080p Upscale' : '';
  const fillPct = Math.max(0, Math.min(100, (strength / MAX_STRENGTH) * 100));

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

      <div className="preset-strip" role="group" aria-label="Enhancement look modes">
        {ENHANCEMENT_PRESETS.map((item) => {
          const active = preset === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={`preset-chip preset-${item.key}${active ? ' active' : ''}${item.key === 'supercharge' ? ' is-supercharge' : ''}`}
              aria-pressed={active}
              title={item.shortDesc}
              onClick={() => onPresetChange(item.key)}
            >
              {item.key === 'supercharge' && <Zap size={12} aria-hidden="true" />}
              {item.key === 'ultra' && <Flame size={12} aria-hidden="true" />}
              <span>{item.label}</span>
            </button>
          );
        })}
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
            max={MAX_STRENGTH}
            step={1}
            value={strength}
            style={{ '--fill-pct': `${fillPct}%` } as React.CSSProperties}
            onChange={(e) => onStrengthChange(Number(e.target.value))}
          />

          <div className="strength-ticks" aria-hidden="true">
            <span>0% Original</span>
            <span>50% Subtle</span>
            <span>80% Auto</span>
            <span>100% Bold</span>
            <span>125% Overdrive</span>
          </div>
        </div>

        <div className="export-cta-group">
          <div className="btn-primary-wrap">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={onExport}
              disabled={isExporting}
            >
              <Download size={17} aria-hidden="true" />
              <span>Export Enhanced Video</span>
            </button>
          </div>
          <span className="export-meta-caption">
            MP4 · {codec === 'hevc' ? 'HEVC (H.265)' : 'H.264'} ·{' '}
            {quality === 'compact' ? 'Compact' : quality === 'maximum' ? 'Maximum' : 'Balanced'}
            {upscaleSuffix}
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
            <div className="options-block-title">Enhancement Modules &amp; Bias</div>
            <div className="pillar-sliders-grid">
              {PILLAR_LABELS.map(({ key, label }) => {
                const active = enabledPillars[key];
                const bias = pillarBiases[key] ?? 0;
                const biasPct = Math.round(bias * 100);
                return (
                  <div key={key} className={`pillar-control-row${active ? '' : ' is-disabled'}`}>
                    <button
                      type="button"
                      className={`pillar-pill${active ? ' active' : ''}`}
                      aria-pressed={active}
                      onClick={() => onTogglePillar(key)}
                    >
                      <span>{label}</span>
                    </button>
                    <input
                      type="range"
                      className="pillar-bias-slider"
                      aria-label={`${label} fine-tune bias`}
                      min={-1}
                      max={1}
                      step={0.05}
                      value={bias}
                      disabled={!active}
                      onChange={(e) => onPillarBiasChange(key, Number(e.target.value))}
                    />
                    <span className="pillar-bias-readout">
                      {biasPct >= 0 ? `+${biasPct}%` : `${biasPct}%`}
                    </span>
                  </div>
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
                Upscale
                <select
                  className="field-select"
                  value={upscale}
                  onChange={(e) => onUpscaleChange(e.target.value as UpscaleTarget)}
                >
                  <option value="original">Original Size</option>
                  <option value="1080p">1080p HD (Lanczos)</option>
                  <option value="4k">4K UHD (Lanczos)</option>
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
