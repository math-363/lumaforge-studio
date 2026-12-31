import React from 'react';
import { Film, FolderOpen, Maximize2, ShieldCheck, Zap } from 'lucide-react';
import type { EnhancementPreset, UpscaleTarget } from '../../shared/types';
import { ArCornerReticles, LumaBotMascot, MosaicSystemsMark } from './CyberGraphics';

interface DropZoneProps {
  isDragging: boolean;
  onChooseVideo: (preset?: EnhancementPreset, upscale?: UpscaleTarget) => void;
}

const FEATURED_FORMATS = ['MP4', 'MOV', 'MKV', 'AVI', 'WebM', 'M4V', 'MTS', 'TS'];

export const DropZone: React.FC<DropZoneProps> = ({ isDragging, onChooseVideo }) => {
  return (
    <section
      className={`dropzone-wrapper${isDragging ? ' is-dragging' : ''}`}
      aria-label="Upload video"
    >
      <div className="dropzone-inner">
        <div className="telemetry-strip" aria-label="Engine telemetry">
          <span>NET.AR // LUMAFORGE-BOT v2.0</span>
          <span>ENGINE: 3D-CLARITY + DEBAND + CAS + LANCZOS</span>
          <span className="telemetry-brand telemetry-accent-pink">
            <MosaicSystemsMark size={18} />
            <span>BY MOSAIC SYSTEMS</span>
          </span>
        </div>

        <div className="hero-grid">
          <div className="hero-copy">
            <h1 className="dropzone-title">
              Enhance clips. Boost clarity. Export clean.
              <span className="retro-cursor" aria-hidden="true">_</span>
            </h1>
            <p className="dropzone-subtitle">
              Drop any <span className="code-pill">MP4</span>,{' '}
              <span className="code-pill">MOV</span>, or{' '}
              <span className="code-pill">10-bit HDR</span> clip. LumaForge Studio v2.0
              automatically calibrates lighting, levels contrast, color balance,
              3D local contrast, debanding, micro-detail, and sharpness — 100% locally on your Mac.
            </p>
            <div className="hero-cta-row">
              <div className="btn-primary-wrap">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => onChooseVideo()}
                >
                  <FolderOpen size={17} aria-hidden="true" />
                  <span>Choose Video File</span>
                </button>
              </div>
              <span className="hero-drop-hint">or drag &amp; drop anywhere in window</span>
            </div>
          </div>

          <LumaBotMascot />
        </div>

        <div className="launcher-grid" role="group" aria-label="Quick launch enhancement modes">
          <button
            type="button"
            className="launcher-card card-yellow"
            onClick={() => onChooseVideo('supercharge', 'original')}
          >
            <ArCornerReticles />
            <div className="launcher-card-head">
              <span className="launcher-index">[01] SUPERCHARGE_V2</span>
              <Zap size={18} className="launcher-icon" aria-hidden="true" />
            </div>
            <span className="launcher-title">Supercharge Auto-Grade</span>
            <p className="launcher-desc">
              Bold dehaze, 6-point levels curve, wide-radius 3D clarity, deband, and halo-free CAS sharpness.
            </p>
          </button>

          <button
            type="button"
            className="launcher-card card-cyan"
            onClick={() => onChooseVideo('cinema', 'original')}
          >
            <ArCornerReticles />
            <div className="launcher-card-head">
              <span className="launcher-index">[02] CINEMA_HDR</span>
              <Film size={18} className="launcher-icon" aria-hidden="true" />
            </div>
            <span className="launcher-title">Cinema &amp; 10-Bit HDR</span>
            <p className="launcher-desc">
              Deep contrast, rich vibrance, cool-shadow / warm-highlight split tone, and safe Hable HDR tone mapping.
            </p>
          </button>

          <button
            type="button"
            className="launcher-card card-pink"
            onClick={() => onChooseVideo('ultra', '1080p')}
          >
            <ArCornerReticles />
            <div className="launcher-card-head">
              <span className="launcher-index">[03] ULTRA_UPSCALE</span>
              <Maximize2 size={18} className="launcher-icon" aria-hidden="true" />
            </div>
            <span className="launcher-title">Ultra Crisp + 1080p/4K</span>
            <p className="launcher-desc">
              Maximum optical punch with pre-scale cleanup and smart Lanczos upscale to 1080p HD or 4K UHD.
            </p>
          </button>
        </div>

        <div className="dropzone-footer-bar">
          <div className="dropzone-formats" aria-label="Supported formats">
            {FEATURED_FORMATS.map((ext) => (
              <span key={ext} className="format-chip">
                {ext}
              </span>
            ))}
          </div>
          <div className="privacy-note">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>100% ON-DEVICE · NO UPLOADS · ORIGINAL FILE UNTOUCHED · MOSAIC SYSTEMS</span>
          </div>
        </div>
      </div>
    </section>
  );
};
