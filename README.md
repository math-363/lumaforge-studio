# LumaForge Studio

One-click automatic video picture quality enhancer for **macOS** (**Intel x64** and **Apple Silicon arm64**). Drop any video onto LumaForge Studio to automatically analyze its picture and enhance **lighting, contrast, color balance, clarity, sharpness, and noise reduction** — 100% locally on your Mac with no uploads.

## How Automatic Enhancement Works

When you drop or open a video, LumaForge Studio samples frames across the clip (using robust medians so fade-ins and black title cards never skew the analysis), extracts objective metrics, and builds a tailored, artifact-free FFmpeg filtergraph:

| Pillar | What It Detects & Improves | FFmpeg Engine Stage |
| --- | --- | --- |
| **Denoise** | Sensor grain measured on low-gradient smooth regions via Immerkaer 3×3 estimation | `hqdn3d` (applied first before sharpening) |
| **Lighting & Exposure** | Underexposed shadows, crushed darks, or hot highlights | `eq` gamma/brightness + highlight-safe `curves` lift |
| **Contrast & Haze** | Washed-out blacks (`p02`), dull whites (`p98`), and narrow dynamic range | Filmic S-curve `curves` + adaptive `eq` contrast |
| **Color & White Balance** | Warm/cool & green/magenta casts (damped on intentionally saturated scenes) + dull saturation | `colorbalance` + skin-safe `vibrance` + gentle `eq` saturation |
| **Clarity** | Flat, hazy midtone micro-contrast | Wide-radius `unsharp` (`11×11`) |
| **Sharpness** | Softness measured by 2D discrete Laplacian edge energy (noise-guarded) | Contrast-Adaptive Sharpening (`cas`) |

## Simple One-Click Workflow

1. **Drop a video** (`MP4`, `MOV`, `MKV`, `AVI`, `WebM`, `M4V`, `MTS`, `TS`, and more) anywhere into the window.
2. **Preview Before & After** with the interactive split-screen divider, Side-by-Side view, or timeline scrubber.
3. **Adjust Enhancement Strength** (`0%` Original → `75%` Auto → `100%` Max).
4. Click **Export Enhanced Video** to save a fresh enhanced MP4 (your original file is never overwritten).

Open the optional **Fine-Tune & Export Options** drawer whenever you want to toggle individual modules, switch between **H.264** and **HEVC (H.265)**, choose **Compact / Balanced / Maximum** quality, or control Apple **VideoToolbox** hardware acceleration (with automatic CPU fallback).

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

Automated tests, Intel (`x64`) + Apple Silicon (`arm64`) packaging, architecture & bundled FFmpeg verification, code-signature checks, `hdiutil` DMG verification, and release publishing are configured in `.github/workflows/build-release.yml`.

## Copyright

Copyright © 2026 **Mosaic Systems**. All rights reserved. See [LICENSE](./LICENSE).
