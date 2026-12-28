import React from 'react';
import { FolderOpen, Monitor, Moon, Sun } from 'lucide-react';
import { formatDuration, formatResolutionLabel } from '../../shared/formats';
import type { ThemePreference, VideoProbeInfo } from '../../shared/types';

interface HeaderBarProps {
  probe: VideoProbeInfo | null;
  theme: ThemePreference;
  isMac: boolean;
  disabled: boolean;
  onOpenVideo: () => void;
  onThemeChange: (theme: ThemePreference) => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  probe,
  theme,
  isMac,
  disabled,
  onOpenVideo,
  onThemeChange,
}) => {
  return (
    <header className={`header-bar${isMac ? ' is-mac' : ''}`}>
      <div className="header-brand">
        <svg
          className="brand-mark"
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="lf-hdr-bg" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#242936" />
              <stop offset="100%" stopColor="#0f1116" />
            </linearGradient>
            <linearGradient id="lf-hdr-amber" x1="14" y1="20" x2="36" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f5c056" />
              <stop offset="100%" stopColor="#dfa02c" />
            </linearGradient>
            <linearGradient id="lf-hdr-cyan" x1="30" y1="24" x2="50" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6dd5ed" />
              <stop offset="100%" stopColor="#2c9ab7" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#lf-hdr-bg)" stroke="#384054" strokeWidth="2" />
          <circle cx="32" cy="32" r="19" stroke="#505a73" strokeWidth="2.5" />
          <polygon points="32,19 43.5,25.5 43.5,38.5 32,45 20.5,38.5 20.5,25.5" fill="#171b24" stroke="#8a96ad" strokeWidth="1.5" />
          <polygon points="32,19 32,45 20.5,38.5 20.5,25.5" fill="url(#lf-hdr-amber)" fillOpacity="0.82" />
          <polygon points="32,19 43.5,25.5 43.5,38.5 32,45" fill="url(#lf-hdr-cyan)" fillOpacity="0.78" />
          <polygon points="32,24 39,28 39,36 32,40 25,36 25,28" fill="#ffffff" fillOpacity="0.22" />
        </svg>
        <span className="brand-title">LumaForge Studio</span>
      </div>

      {probe && (
        <div className="header-file-pill" title={probe.filePath}>
          <span className="header-file-name">{probe.fileName}</span>
          <span className="header-file-meta">
            {formatResolutionLabel(probe.width, probe.height)} · {probe.videoCodec.toUpperCase()} ·{' '}
            {formatDuration(probe.durationSec)}
          </span>
        </div>
      )}

      <div className="header-actions">
        {probe && (
          <button
            type="button"
            className="btn"
            onClick={onOpenVideo}
            disabled={disabled}
            title="Open another video (⌘O)"
          >
            <FolderOpen size={14} aria-hidden="true" />
            <span>Open Video</span>
          </button>
        )}

        <div className="theme-toggle" role="group" aria-label="Color theme">
          <button
            type="button"
            className={theme === 'system' ? 'active' : ''}
            onClick={() => onThemeChange('system')}
            aria-label="Follow system theme"
            aria-pressed={theme === 'system'}
            title="System theme"
          >
            <Monitor size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={theme === 'dark' ? 'active' : ''}
            onClick={() => onThemeChange('dark')}
            aria-label="Dark theme"
            aria-pressed={theme === 'dark'}
            title="Dark theme"
          >
            <Moon size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={theme === 'light' ? 'active' : ''}
            onClick={() => onThemeChange('light')}
            aria-label="Light theme"
            aria-pressed={theme === 'light'}
            title="Light theme"
          >
            <Sun size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
};
