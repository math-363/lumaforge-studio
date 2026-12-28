import React from 'react';
import { FolderOpen, ShieldCheck, Sparkles } from 'lucide-react';

interface DropZoneProps {
  isDragging: boolean;
  onChooseVideo: () => void;
}

const FEATURED_FORMATS = ['MP4', 'MOV', 'MKV', 'AVI', 'WebM', 'M4V', 'MTS', 'TS'];

export const DropZone: React.FC<DropZoneProps> = ({ isDragging, onChooseVideo }) => {
  return (
    <section className="dropzone-wrapper" aria-label="Upload video">
      <div className={`dropzone-card${isDragging ? ' dragging' : ''}`}>
        <div className="dropzone-icon-ring" aria-hidden="true">
          <Sparkles size={30} strokeWidth={1.8} />
        </div>

        <h1 className="dropzone-title">Drop a video to enhance automatically</h1>
        <p className="dropzone-subtitle">
          LumaForge Studio analyzes every clip and balances lighting, contrast, color,
          clarity, sharpness, and noise reduction in one click — right on your Mac.
        </p>

        <button
          type="button"
          className="btn btn-primary btn-lg"
          onClick={onChooseVideo}
        >
          <FolderOpen size={17} aria-hidden="true" />
          <span>Choose Video File</span>
        </button>

        <div className="dropzone-formats" aria-label="Supported formats">
          {FEATURED_FORMATS.map((ext) => (
            <span key={ext} className="format-chip">
              {ext}
            </span>
          ))}
        </div>

        <div className="privacy-note">
          <ShieldCheck size={14} aria-hidden="true" />
          <span>100% on-device processing · No uploads · Original file untouched</span>
        </div>
      </div>
    </section>
  );
};
