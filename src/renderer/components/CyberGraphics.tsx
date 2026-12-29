import React, { useEffect, useRef, useState } from 'react';

const BOT_QUIPS = [
  'LUMA-BOT // OPTICS LOCKED',
  'SUPERCHARGE CORE // 100%',
  'MOSAIC ENGINE // OVERCLOCKED',
  'ZERO BANDING // 4K READY',
] as const;

export const LumaBrandEmblem: React.FC = () => (
  <svg
    className="brand-mark"
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="lf-cy-bg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#111626" />
        <stop offset="100%" stopColor="#05060b" />
      </linearGradient>
      <linearGradient id="lf-cy-ring" x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#00f0ff" />
        <stop offset="100%" stopColor="#ff0055" />
      </linearGradient>
      <linearGradient id="lf-cy-yellow" x1="18" y1="18" x2="32" y2="46" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#fff44f" />
        <stop offset="100%" stopColor="#fcee0a" />
      </linearGradient>
      <linearGradient id="lf-cy-cyan" x1="32" y1="18" x2="46" y2="46" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#72f8ff" />
        <stop offset="100%" stopColor="#00f0ff" />
      </linearGradient>
    </defs>
    <rect
      x="2.5"
      y="2.5"
      width="59"
      height="59"
      rx="13"
      fill="url(#lf-cy-bg)"
      stroke="#00f0ff"
      strokeWidth="2.2"
    />
    <circle
      cx="32"
      cy="32"
      r="20"
      stroke="url(#lf-cy-ring)"
      strokeWidth="2.6"
      strokeDasharray="18 5"
    />
    <polygon
      points="32,17 45,24.5 45,39.5 32,47 19,39.5 19,24.5"
      fill="#0b0e18"
      stroke="#2e4066"
      strokeWidth="1.5"
    />
    <polygon
      points="32,17 32,47 19,39.5 19,24.5"
      fill="url(#lf-cy-yellow)"
      fillOpacity="0.92"
    />
    <polygon
      points="32,17 45,24.5 45,39.5 32,47"
      fill="url(#lf-cy-cyan)"
      fillOpacity="0.88"
    />
    <polygon
      points="32,24 38.5,32 32,40 25.5,32"
      fill="#05060b"
      fillOpacity="0.45"
      stroke="#39ff14"
      strokeWidth="1.6"
    />
  </svg>
);

export const LumaBotMascot: React.FC = () => {
  const [booped, setBooped] = useState(false);
  const [quipIndex, setQuipIndex] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleBoop = () => {
    setBooped(true);
    setQuipIndex((prev) => (prev + 1) % BOT_QUIPS.length);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setBooped(false);
      timerRef.current = null;
    }, 550);
  };

  return (
    <button
      type="button"
      className={`mascot-stage${booped ? ' is-booped' : ''}`}
      onClick={handleBoop}
      aria-label="Boop Luma-Bot"
      title="Click to ping Luma-Bot telemetry"
    >
      <svg
        className="mascot-svg"
        viewBox="0 0 156 140"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="luma-bot-visor" x1="38" y1="36" x2="118" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#121a2d" />
            <stop offset="100%" stopColor="#070a12" />
          </linearGradient>
          <linearGradient id="luma-bot-gem" x1="78" y1="98" x2="78" y2="124" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fcee0a" />
            <stop offset="100%" stopColor="#39ff14" />
          </linearGradient>
        </defs>

        {/* Orbiting cinema frame & neon spark */}
        <g className="bot-orbit">
          <g transform="translate(18 48) rotate(-14)">
            <rect x="0" y="0" width="20" height="16" rx="2" fill="#0b0e18" stroke="#ff0055" strokeWidth="1.8" />
            <rect x="3" y="3" width="3" height="2.5" fill="#ff0055" />
            <rect x="14" y="3" width="3" height="2.5" fill="#ff0055" />
            <rect x="3" y="10.5" width="3" height="2.5" fill="#ff0055" />
            <rect x="14" y="10.5" width="3" height="2.5" fill="#ff0055" />
            <polygon points="8.5,5.5 13,8 8.5,10.5" fill="#fcee0a" />
          </g>
          <g transform="translate(120 46) rotate(12)">
            <polygon points="10,0 18,8 10,16 2,8" fill="#0b0e18" stroke="#00f0ff" strokeWidth="1.8" />
            <path d="M10 3.5V12.5M5.5 8H14.5" stroke="#00f0ff" strokeWidth="1.5" strokeLinecap="round" />
          </g>
        </g>

        {/* Twinkling 4-point stars */}
        <path
          className="bot-twinkle bot-twinkle-a"
          d="M28 96 L30 90 L32 96 L38 98 L32 100 L30 106 L28 100 L22 98 Z"
          fill="#fcee0a"
        />
        <path
          className="bot-twinkle bot-twinkle-b"
          d="M126 98 L127.5 93.5 L129 98 L133.5 99.5 L129 101 L127.5 105.5 L126 101 L121.5 99.5 Z"
          fill="#39ff14"
        />
        <path
          className="bot-twinkle bot-twinkle-c"
          d="M120 22 L121.5 18 L123 22 L127 23.5 L123 25 L121.5 29 L120 25 L116 23.5 Z"
          fill="#00f0ff"
        />

        {/* Floating bot chassis */}
        <g className="bot-float">
          {/* Dual antennas */}
          <line x1="62" y1="34" x2="54" y2="18" stroke="#00f0ff" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="53" cy="16" r="4.5" fill="#00f0ff" />
          <line x1="94" y1="34" x2="102" y2="18" stroke="#ff0055" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="103" cy="16" r="4.5" fill="#ff0055" />

          {/* Side audio/optic pods */}
          <rect x="33" y="52" width="7" height="18" rx="3" fill="#ff0055" />
          <rect x="116" y="52" width="7" height="18" rx="3" fill="#00f0ff" />

          {/* Chamfered helmet */}
          <polygon
            points="46,34 110,34 118,42 118,78 110,86 46,86 38,78 38,42"
            fill="#0b0e18"
            stroke="#00f0ff"
            strokeWidth="2.8"
          />
          {/* Visor screen */}
          <polygon
            points="50,41 106,41 112,47 112,73 106,79 50,79 44,73 44,47"
            fill="url(#luma-bot-visor)"
            stroke="#1f2b45"
            strokeWidth="1.5"
          />

          {/* Blinking aperture eyes */}
          <g className="bot-eyes">
            <circle cx="64" cy="57" r="7.5" fill="#05060b" stroke="#00f0ff" strokeWidth="2.4" />
            <circle cx="64" cy="57" r="2.8" fill="#00f0ff" />
            <circle cx="66" cy="55" r="1.2" fill="#f3f7ff" />

            <circle cx="92" cy="57" r="7.5" fill="#05060b" stroke="#00f0ff" strokeWidth="2.4" />
            <circle cx="92" cy="57" r="2.8" fill="#00f0ff" />
            <circle cx="94" cy="55" r="1.2" fill="#f3f7ff" />
          </g>

          {/* Neon-yellow smile bar */}
          <path
            d="M66 70 Q78 76 90 70"
            stroke="#fcee0a"
            strokeWidth="2.6"
            strokeLinecap="round"
            fill="none"
          />

          {/* Collar bar */}
          <rect x="61" y="90" width="34" height="6" rx="2" fill="#fcee0a" />
          <rect x="68" y="92" width="20" height="2" fill="#05060b" />

          {/* Diamond prism core */}
          <polygon
            points="78,99 91,111 78,123 65,111"
            fill="url(#luma-bot-gem)"
            stroke="#05060b"
            strokeWidth="1.6"
          />
          <polygon
            points="78,104 84,111 78,118 72,111"
            fill="#05060b"
            fillOpacity="0.32"
          />
        </g>
      </svg>
      <span className="mascot-quip" aria-live="polite">
        {BOT_QUIPS[quipIndex]}
      </span>
    </button>
  );
};

export const ArCornerReticles: React.FC = () => (
  <div className="ar-corners" aria-hidden="true">
    <span className="ar-corner tl" />
    <span className="ar-corner tr" />
    <span className="ar-corner bl" />
    <span className="ar-corner br" />
  </div>
);

interface ArRadarScannerProps {
  compact?: boolean;
}

export const ArRadarScanner: React.FC<ArRadarScannerProps> = ({ compact = false }) => (
  <svg
    className={`ar-radar${compact ? ' is-compact' : ''}`}
    viewBox="0 0 120 120"
    fill="none"
    aria-hidden="true"
  >
    {/* Outer dashed cyan ring */}
    <g className="radar-ring-outer">
      <circle
        cx="60"
        cy="60"
        r="52"
        stroke="#00f0ff"
        strokeWidth="2"
        strokeDasharray="12 7 4 7"
        strokeOpacity="0.88"
      />
    </g>

    {/* Inner pink/yellow segmented ring */}
    <g className="radar-ring-inner">
      <circle
        cx="60"
        cy="60"
        r="39"
        stroke="#ff0055"
        strokeWidth="2.4"
        strokeDasharray="24 14 10 14"
        strokeOpacity="0.85"
      />
      <circle
        cx="60"
        cy="60"
        r="32"
        stroke="#fcee0a"
        strokeWidth="1.2"
        strokeDasharray="6 10"
        strokeOpacity="0.7"
      />
    </g>

    {/* Rotating radar sweep wedge */}
    <g className="radar-sweep">
      <path
        d="M60 60 L60 12 A48 48 0 0 1 102 36 Z"
        fill="#00f0ff"
        fillOpacity="0.16"
      />
      <line x1="60" y1="60" x2="60" y2="12" stroke="#00f0ff" strokeWidth="1.8" strokeOpacity="0.85" />
    </g>

    {/* Crosshair ticks */}
    <g className="radar-crosshair" stroke="#fcee0a" strokeWidth="1.4" strokeOpacity="0.75">
      <line x1="60" y1="16" x2="60" y2="25" />
      <line x1="60" y1="95" x2="60" y2="104" />
      <line x1="16" y1="60" x2="25" y2="60" />
      <line x1="95" y1="60" x2="104" y2="60" />
    </g>

    {/* Core dark aperture & 5 animated equalizer/histogram bars */}
    <circle cx="60" cy="60" r="22" fill="#05060b" stroke="#2e4066" strokeWidth="1.4" />
    <g className="radar-eq">
      <rect className="eq-bar eq-1" x="45" y="52" width="4" height="16" rx="1" fill="#00f0ff" />
      <rect className="eq-bar eq-2" x="51.5" y="48" width="4" height="24" rx="1" fill="#fcee0a" />
      <rect className="eq-bar eq-3" x="58" y="44" width="4" height="32" rx="1" fill="#39ff14" />
      <rect className="eq-bar eq-4" x="64.5" y="49" width="4" height="22" rx="1" fill="#ff0055" />
      <rect className="eq-bar eq-5" x="71" y="53" width="4" height="14" rx="1" fill="#00f0ff" />
    </g>
  </svg>
);

interface MosaicSystemsMarkProps {
  size?: number;
}

export const MosaicSystemsMark: React.FC<MosaicSystemsMarkProps> = ({ size = 18 }) => (
  <svg
    className="mosaic-mark"
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
  >
    <polygon
      points="61.50,32.00 46.75,57.55 17.25,57.55 2.50,32.00 17.25,6.45 46.75,6.45"
      fill="#05060b"
      stroke="#00f0ff"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <polygon
      points="47.80,24.00 54.73,28.00 54.73,36.00 47.80,40.00 40.87,36.00 40.87,28.00"
      fill="#162138"
      stroke="#00f0ff"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <polygon
      points="39.90,37.68 46.83,41.68 46.83,49.68 39.90,53.68 32.97,49.68 32.97,41.68"
      fill="#111a2e"
      stroke="#00f0ff"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <polygon
      points="24.10,37.68 31.03,41.68 31.03,49.68 24.10,53.68 17.17,49.68 17.17,41.68"
      fill="#162138"
      stroke="#00f0ff"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <polygon
      points="16.20,24.00 23.13,28.00 23.13,36.00 16.20,40.00 9.27,36.00 9.27,28.00"
      fill="#111a2e"
      stroke="#00f0ff"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <polygon
      points="24.10,10.32 31.03,14.32 31.03,22.32 24.10,26.32 17.17,22.32 17.17,14.32"
      fill="#162138"
      stroke="#00f0ff"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <polygon
      points="39.90,10.32 46.83,14.32 46.83,22.32 39.90,26.32 32.97,22.32 32.97,14.32"
      fill="#111a2e"
      stroke="#00f0ff"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <polygon
      points="32.00,24.00 38.93,28.00 38.93,36.00 32.00,40.00 25.07,36.00 25.07,28.00"
      fill="#fcee0a"
      stroke="#fff44f"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);
