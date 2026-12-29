import React from 'react';
import { FolderOpen, Monitor, Moon, Sun } from 'lucide-react';
import { formatDuration, formatResolutionLabel } from '../../shared/formats';
import type { ThemePreference, VideoProbeInfo } from '../../shared/types';
import { LumaBrandEmblem, MosaicSystemsMark } from './CyberGraphics';

interface HeaderBarProps {
  probe: VideoProbeInfo | null;
  theme: ThemePreference;
  isMac: boolean;
  hasHardwareAccel?: boolean;
  disabled: boolean;
  onOpenVideo: () => void;
  onThemeChange: (theme: ThemePreference) => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  probe,
  theme,
  isMac,
  hasHardwareAccel = false,
  disabled,
  onOpenVideo,
  onThemeChange,
}) => {
  return (
    <header className={`header-bar${isMac ? ' is-mac' : ''}`}>
      <div className="header-brand">
        <LumaBrandEmblem />
        <div className="brand-text-group">
          <span className="brand-title glitch-text" data-text="LUMAFORGE">
            LUMAFORGE
          </span>
          <span className="brand-hud-sub">
            <span>AR.HUD // VIDEO ENHANCE ·</span>
            <MosaicSystemsMark size={16} />
            <span>MOSAIC SYSTEMS</span>
          </span>
        </div>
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
        <span
          className="hud-live-pill"
          title={
            hasHardwareAccel
              ? 'Engine online — Apple VideoToolbox hardware acceleration available'
              : 'Engine online — Local CPU FFmpeg pipeline ready'
          }
        >
          <span className="hud-dot" aria-hidden="true" />
          <span>SYS.ONLINE</span>
        </span>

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
            className={theme === 'dark' ? 'active' : ''}
            onClick={() => onThemeChange('dark')}
            aria-label="Cyberpunk dark theme"
            aria-pressed={theme === 'dark'}
            title="Cyberpunk Dark (Default)"
          >
            <Moon size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={theme === 'light' ? 'active' : ''}
            onClick={() => onThemeChange('light')}
            aria-label="Light AR theme"
            aria-pressed={theme === 'light'}
            title="Light AR"
          >
            <Sun size={13} aria-hidden="true" />
          </button>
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
        </div>
      </div>
    </header>
  );
};
