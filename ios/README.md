# LumaForge Studio (iOS — iPhone)

Native SwiftUI + Core Image / AVFoundation port of **LumaForge Studio**, engineered by **Mosaic Systems**.

## Features
- **Photos & Files Import**: Load videos directly from Photos (`PhotosPicker`) or Files.
- **6-Stage Adaptive Enhancement Engine**: Exact Swift port of the LumaForge `solveEnhancementRecipe` solver (`Supercharge`, `Natural Pro`, `Cinema HDR`, `Low-Light Rescue`), strength slider (`0–100%`), and per-pillar Fine-Tune drawer.
- **Interactive Before/After Split Stage**: Drag the cyan/yellow divider across sampled frames.
- **Hardware-Accelerated Export**: Core Image pipeline (`CINoiseReduction`, `CILanczosScaleTransform`, `CIColorControls`, `CIGammaAdjust`, `CIToneCurve`, `CIColorMatrix`, `CIVibrance`, dual-radius `CIUnsharpMask`, `CISharpenLuminance`) via `AVAssetExportSession` with HEVC/H.264 and up to 4K UHD upscale, plus Save to Photos or Share.
- **Squish Cyberpunk AR.HUD Theme**: Dark & Light AR modes with chamfered geometry and the Mosaic Systems nested-hexagon mark.

## Running on Your iPhone (Personal Apple ID)
Because CI builds are unsigned (`CODE_SIGNING_ALLOWED=NO`), install on your iPhone using Xcode:

1. Install [XcodeGen](https://github.com/yonaskolb/XcodeGen) if you don't have it:
   ```bash
   brew install xcodegen
   ```
2. Generate the Xcode project:
   ```bash
   cd ios
   xcodegen generate
   open LumaForge.xcodeproj
   ```
3. In Xcode, select the **LumaForge** target → **Signing & Capabilities** → check **Automatically manage signing**, choose your **Personal Team** (Apple ID), and change the Bundle Identifier if needed.
4. Connect your iPhone and press **Run (`Cmd+R`)**.

---
Copyright © 2026 Mosaic Systems. All rights reserved.
