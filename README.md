# LumaForge Studio

One-click automatic video picture quality enhancer for **macOS** (**Intel x64** and **Apple Silicon arm64**) engineered by **Mosaic Systems**. Drop any video onto LumaForge Studio to automatically analyze its picture and enhance **lighting, dynamic range, color balance, wide-radius 3D clarity, debanding, micro-detail, sharpness, and noise reduction** — 100% locally on your Mac with no uploads.

## v2.0.0 Mastering Engine

LumaForge Studio v2.0.0 rebuilds the analysis, enhancement, preview, and Intel Mac (`x64`) export pipeline for unmistakably sharper, punchier, richer results on real-world HD/4K footage:

| Pillar | What It Detects & Improves | FFmpeg Engine Stage |
| --- | --- | --- |
| **1:1 Optical Analysis** | Measures sensor noise and edge acutance on full-frame `512px` bicubic + native `480×360` 1:1 center crops | `crop` + active-edge acutance + Immerkaer 3×3 |
| **Denoise & Deband** | Sensor grain, H.264 mosquito noise, and sky/shadow banding (cleaned pre-upscale) | `hqdn3d` + `deband` (`range=12:blur=true`) |
| **Smart Upscale** | Optional aspect-preserving upscale without ever downscaling | `scale=...:flags=lanczos+accurate_rnd+full_chroma_int` (`Original` / `1080p` / `4K`) |
| **Lighting & Exposure** | Underexposed shadows, hot highlights, and dynamic tone lift on balanced clips | `eq` gamma/brightness + highlight-safe levels lift |
| **Contrast & Haze** | Washed-out blacks (`p02`/`p05`), dull whites (`p98`/`p95`), and narrow dynamic range | 6-point levels-anchored filmic S-curve `curves` + adaptive `eq` contrast |
| **Color & White Balance** | Warm/cool & green/magenta casts + lush skin-safe vibrance (with HDR compensation) | 3-way shadow/mid/highlight `colorbalance` + `vibrance` + `eq` saturation |
| **Dual-Scale 3D Clarity** | Flat midtones and soft optical depth | Wide-radius `gblur=sigma=22` high-pass `blend` overlay + `unsharp=13:13` |
| **Micro-Detail & Sharpness** | Fine textures and soft edges (noise-guarded) | `unsharp=5:5` + Contrast-Adaptive Sharpening (`cas`) |
| **Safe HDR Tone Mapping** | 10-bit/HDR sources (`smpte2084` / `arib-std-b67` / `bt2020`) | Hable `zscale` + `tonemap` when supported (never falsifies BT.709 tags) |

### 5 One-Click Look Modes
- **Supercharge** (default, `80%`): Bold dehaze, 3D clarity, rich color, micro-detail, and crisp sharpening.
- **Ultra Crisp**: Maximum optical punch, deep contrast, and edge crispness.
- **Cinema HDR**: Deep contrast, lush color, and cool-shadow / warm-highlight split tone.
- **Low-Light Rescue**: Strong shadow lift, heavier `hqdn3d` denoise, and stronger debanding.
- **Natural Pro**: Clean, faithful studio polish.

## Studio Preview & Controls
- **1920px Full-HD 4:4:4 JPEG Previews** with **Measured Gain Telemetry** (`DETAIL`, `CONTRAST`, `COLOR` %) and live upscale previewing.
- **1× / 2× / 3× Pixel Zoom** with drag-to-pan and **`Space`** hold-to-flash Original comparison.
- **`▶ 3s Motion Loop`** renders a looping split-screen H.264 preview clip at the current timestamp.
- **0–125% Strength Slider** (`80%` Auto → `125%` Overdrive) plus **Per-Pillar Bias Sliders** (`-100%` to `+100%`) inside the Fine-Tune drawer.
- **High-Bitrate Intel Mac (`x64`) Export**: Higher bitrate floors with `-profile:v high` for `h264_videotoolbox` and `libx264` so sharpened detail isn't crushed away.

## Cyberpunk AR.HUD Interface

Styled to match the **Squish AR.HUD** aesthetic with chamfered neon geometry, dual themes (**Cyberpunk Dark** default and **Light AR** + System follow), animated Luma-Bot mascot, AR Corner Reticles & Radar Scanner, and full attribution to **Mosaic Systems**.

## Installing from GitHub Releases

- **Intel Mac (`x64`)**: Download `LumaForge-Studio-2.0.0-mac-x64.dmg` (or `.zip`) and drag **LumaForge Studio.app** to **Applications**.
- **Apple Silicon Mac (`arm64`)**: Download `LumaForge-Studio-2.0.0-mac-arm64.dmg` (or `.zip`) and drag **LumaForge Studio.app** to **Applications**.
- **First Launch**: Because GitHub CI builds are ad-hoc signed rather than Apple-notarized, macOS Gatekeeper may ask before opening the first time. Open **System Settings → Privacy & Security → Open Anyway**, or run:

```bash
xattr -cr "/Applications/LumaForge Studio.app"
```

## Development & Verification

```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
```

Automated tests, Intel (`x64`) + Apple Silicon (`arm64`) packaging, architecture & bundled FFmpeg verification (14 required filters including `gblur`, `blend`, `split`, `crop`, `overlay`, `drawbox`), code-signature checks, `hdiutil` DMG verification, and release publishing are configured in `.github/workflows/build-release.yml` and `.github/workflows/publish-from-run.yml`.

## Copyright & Attribution

Engineered by **Mosaic Systems**.  
Copyright © 2026 **Mosaic Systems**. All rights reserved. See [LICENSE](./LICENSE).
