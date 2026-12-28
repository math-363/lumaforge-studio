# LumaForge Studio

One-click automatic video picture quality enhancer for **macOS** (**Intel x64** and **Apple Silicon arm64**) engineered by **Mosaic Systems**. Drop any video onto LumaForge Studio to automatically analyze its picture and enhance **lighting, dynamic range, color balance, debanding, clarity, micro-detail, sharpness, and noise reduction** — 100% locally on your Mac with no uploads.

## v1.1.0 Enhancement Engine

When you drop or open a video, LumaForge Studio samples frames across the clip (using robust medians so fade-ins and black title cards never skew analysis), supports **8-bit and 10-bit/12-bit/16-bit HDR & ProRes** sources, and builds a tailored, artifact-free FFmpeg filtergraph:

| Pillar | What It Detects & Improves | FFmpeg Engine Stage |
| --- | --- | --- |
| **Denoise & Deband** | Sensor grain (Immerkaer 3×3 estimation) and compressed sky/shadow banding (cleaned pre-upscale) | `hqdn3d` + `deband` (`range=12:blur=true`) |
| **Smart Upscale** | Optional aspect-preserving upscale without ever downscaling | `scale=...:flags=lanczos+accurate_rnd+full_chroma_int` (`Original` / `1080p` / `4K`) |
| **Lighting & Exposure** | Underexposed shadows, crushed darks, or hot highlights | `eq` gamma/brightness + highlight-safe levels lift |
| **Contrast & Haze** | Washed-out blacks (`p02`), dull whites (`p98`), and narrow dynamic range | 6-point levels-anchored filmic S-curve `curves` + adaptive `eq` contrast |
| **Color & White Balance** | Warm/cool & green/magenta casts + dull saturation (with HDR compensation) | 3-way shadow/mid/highlight `colorbalance` + skin-safe `vibrance` + `eq` saturation |
| **Clarity & Micro-Detail** | Flat midtones and soft optical textures | Wide-radius `unsharp` (`19×19`) + fine `unsharp` (`5×5`) |
| **Sharpness** | Edge softness (noise-guarded) | Contrast-Adaptive Sharpening (`cas`) |

### 4 One-Click Look Modes
- **Supercharge** (default): Bold dehaze, contrast pop, clarity, micro-detail, and crisp sharpening.
- **Natural Pro**: Clean, faithful studio polish.
- **Cinema HDR**: Deep contrast, lush color, and cool-shadow / warm-highlight split tone.
- **Low-Light Rescue**: Strong shadow lift, heavier `hqdn3d` denoise, and stronger debanding.

## Cyberpunk AR.HUD Interface

Styled to match the **Squish AR.HUD** aesthetic with chamfered neon geometry, dual themes (**Cyberpunk Dark** default and **Light AR** + System follow), and integrated animated SVG graphics:
- **Interactive Luma-Bot mascot** with blinking aperture eyes, orbiting film frame, and clickable telemetry status readout.
- **AR Corner Reticles & Radar Scanner** during video analysis, preview grading, and export progress.
- **3 Quick-Launch AR Cards** (`Supercharge Auto-Grade`, `Cinema & 10-Bit HDR`, `Supercharge + 1080p/4K`).
- **On-device attribution**: Branded throughout and in the About panel to **Mosaic Systems**.

## Simple One-Click Workflow

1. **Drop a video** (`MP4`, `MOV`, `MKV`, `AVI`, `WebM`, `M4V`, `MTS`, `TS`, and more) anywhere into the window, or pick a quick-launch AR card.
2. **Preview Before & After** with the interactive split-screen divider, Side-by-Side view, or timeline scrubber.
3. **Choose a Look Mode & Strength** (`0%` Original → `75%` Auto → `100%` Max).
4. Click **Export Enhanced Video** to save a fresh enhanced MP4 (your original file is never overwritten).

Open the optional **Fine-Tune & Export Options** drawer whenever you want to toggle individual modules, switch between **H.264** and **HEVC (H.265)**, choose **Compact / Balanced / Maximum** quality, enable **1080p / 4K Lanczos Upscale**, or control Apple **VideoToolbox** hardware acceleration (with automatic CPU fallback).

## Installing from GitHub Releases

- **Intel Mac (`x64`)**: Download `LumaForge-Studio-*-mac-x64.dmg` (or `.zip`) and drag **LumaForge Studio.app** to **Applications**.
- **Apple Silicon Mac (`arm64`)**: Download `LumaForge-Studio-*-mac-arm64.dmg` (or `.zip`) and drag **LumaForge Studio.app** to **Applications**.
- **First Launch**: Because GitHub CI builds are ad-hoc signed rather than Apple-notarized, macOS Gatekeeper may ask before opening the first time. Open **System Settings → Privacy & Security → Open Anyway**, or run:

```bash
xattr -cr "/Applications/LumaForge Studio.app"
```

## Development

```bash
npm install
npm run dev
```

## Verification & Packaging

```bash
npm run typecheck
npm test
npm run build

# Native macOS builds (run on matching architecture)
npm run package:mac:x64
npm run package:mac:arm64
```

Automated tests, Intel (`x64`) + Apple Silicon (`arm64`) packaging, architecture & bundled FFmpeg verification (8 required filters including `deband`), code-signature checks, `hdiutil` DMG verification, and release publishing are configured in `.github/workflows/build-release.yml` and `.github/workflows/publish-from-run.yml`.

## Copyright & Attribution

Engineered by **Mosaic Systems**.  
Copyright © 2026 **Mosaic Systems**. All rights reserved. See [LICENSE](./LICENSE).
