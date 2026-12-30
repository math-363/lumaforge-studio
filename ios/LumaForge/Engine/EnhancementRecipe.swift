import Foundation

public enum EnhancementRecipeSolver {
    public static let defaultStrength: Double = 75
    public static let defaultPreset: EnhancementPreset = .supercharge

    private struct PresetProfile {
        let label: String
        let light: Double
        let contrast: Double
        let color: Double
        let clarity: Double
        let detail: Double
        let sharp: Double
        let denoise: Double
        let deband: Double
        let cinemaSplit: Double
    }

    private static let presetProfiles: [EnhancementPreset: PresetProfile] = [
        .supercharge: PresetProfile(
            label: "Supercharge",
            light: 1.25,
            contrast: 1.38,
            color: 1.35,
            clarity: 1.48,
            detail: 1.38,
            sharp: 1.42,
            denoise: 1.15,
            deband: 1.0,
            cinemaSplit: 0
        ),
        .natural: PresetProfile(
            label: "Natural Pro",
            light: 0.92,
            contrast: 0.9,
            color: 0.88,
            clarity: 0.72,
            detail: 0.65,
            sharp: 0.75,
            denoise: 0.95,
            deband: 0.6,
            cinemaSplit: 0
        ),
        .cinema: PresetProfile(
            label: "Cinema HDR",
            light: 1.08,
            contrast: 1.42,
            color: 1.25,
            clarity: 1.28,
            detail: 1.05,
            sharp: 1.18,
            denoise: 1.1,
            deband: 1.1,
            cinemaSplit: 1
        ),
        .lowlight: PresetProfile(
            label: "Low-Light Rescue",
            light: 1.65,
            contrast: 1.18,
            color: 1.18,
            clarity: 1.15,
            detail: 0.95,
            sharp: 1.05,
            denoise: 1.75,
            deband: 1.35,
            cinemaSplit: 0
        ),
    ]

    public static func clamp(_ v: Double, min minVal: Double, max maxVal: Double) -> Double {
        guard v.isFinite else { return minVal }
        return Swift.min(Swift.max(v, minVal), maxVal)
    }

    public static func lerp(_ a: Double, _ b: Double, _ t: Double) -> Double {
        a + (b - a) * t
    }

    private static func classifyMagnitude(_ score: Double) -> ImprovementMagnitude {
        if score <= 0.02 { return .none }
        if score < 0.25 { return .subtle }
        if score < 0.58 { return .moderate }
        return .strong
    }

    public static func sanitizeCurves(_ curves: CurveControlPoints) -> CurveControlPoints {
        let xBlack = clamp(curves.xBlack, min: 0, max: 0.14)
        let xWhite = clamp(curves.xWhite, min: 0.86, max: 1)
        let y22 = clamp(curves.y22, min: 0.04, max: 0.55)
        let y50 = clamp(Swift.max(y22 + 0.04, curves.y50), min: 0.18, max: 0.82)
        let y78 = clamp(Swift.max(y50 + 0.04, curves.y78), min: 0.45, max: 0.97)
        return CurveControlPoints(xBlack: xBlack, y22: y22, y50: y50, y78: y78, xWhite: xWhite)
    }

    public static func computeOutputDimensions(
        sourceWidth: Int,
        sourceHeight: Int,
        upscale: UpscaleTarget = .original
    ) -> OutputDimensions {
        let w = Swift.max(2, sourceWidth)
        let h = Swift.max(2, sourceHeight)

        if upscale == .original {
            return OutputDimensions(width: w, height: h, didUpscale: false)
        }

        let targetLong = upscale == .k4 ? 3840 : 1920
        if w >= h {
            if w >= targetLong {
                return OutputDimensions(width: w, height: h, didUpscale: false)
            }
            let factor = Double(targetLong) / Double(w)
            let evenH = Swift.max(2, Int((Double(h) * factor / 2.0).rounded()) * 2)
            return OutputDimensions(width: targetLong, height: evenH, didUpscale: true)
        }

        if h >= targetLong {
            return OutputDimensions(width: w, height: h, didUpscale: false)
        }
        let factor = Double(targetLong) / Double(h)
        let evenW = Swift.max(2, Int((Double(w) * factor / 2.0).rounded()) * 2)
        return OutputDimensions(width: evenW, height: targetLong, didUpscale: true)
    }

    private static func pillarScale(
        baseStrength: Double,
        settings: EnhancementSettings,
        key: EnhancementPillarKey
    ) -> Double {
        if baseStrength <= 0 { return 0 }
        guard settings.overrides.enabled[key] ?? true else { return 0 }
        let bias = clamp(settings.overrides.bias[key] ?? 0, min: -1, max: 1)
        return clamp(baseStrength * (1 + bias * 0.45), min: 0, max: 1.35)
    }

    public static func solve(
        metrics: VideoVisualMetrics,
        settings: EnhancementSettings
    ) -> EnhancementRecipe {
        let presetKey = settings.preset
        let profile = presetProfiles[presetKey] ?? presetProfiles[.supercharge]!
        let normalizedStrength = clamp(settings.strength, min: 0, max: 100) / 100.0
        var params = ComputedFilterParams.identity

        if normalizedStrength <= 0.001 {
            let badges: [ImprovementBadge] = [
                ImprovementBadge(pillar: .lighting, label: "Lighting", detail: "Original passthrough", magnitude: .none),
                ImprovementBadge(pillar: .contrast, label: "Contrast", detail: "Original passthrough", magnitude: .none),
                ImprovementBadge(pillar: .color, label: "Color", detail: "Original passthrough", magnitude: .none),
                ImprovementBadge(pillar: .clarity, label: "Clarity", detail: "Original passthrough", magnitude: .none),
                ImprovementBadge(pillar: .sharpness, label: "Sharpness", detail: "Original passthrough", magnitude: .none),
                ImprovementBadge(pillar: .denoise, label: "Denoise", detail: "Off", magnitude: .none),
            ]
            var zeroSettings = settings
            zeroSettings.strength = 0
            return EnhancementRecipe(
                settings: zeroSettings,
                params: params,
                badges: badges,
                summaryHeadline: "Showing original unmodified video (0% strength)."
            )
        }

        let hdrContrastBoost = metrics.isHdr ? 1.15 : 1.0
        let hdrVibranceBoost = metrics.isHdr ? 1.18 : 1.0

        let sLight = pillarScale(baseStrength: normalizedStrength, settings: settings, key: .lighting)
        let sContrast = pillarScale(baseStrength: normalizedStrength, settings: settings, key: .contrast)
        let sColor = pillarScale(baseStrength: normalizedStrength, settings: settings, key: .color)
        let sClarity = pillarScale(baseStrength: normalizedStrength, settings: settings, key: .clarity)
        let sSharp = pillarScale(baseStrength: normalizedStrength, settings: settings, key: .sharpness)
        let sDenoise = pillarScale(baseStrength: normalizedStrength, settings: settings, key: .denoise)

        var headlineNotes: [String] = []
        var badges: [ImprovementBadge] = []

        // 1. Lighting & Exposure
        var deltaY22 = 0.0
        var deltaY50 = 0.0
        var deltaY78 = 0.0
        var lightingDetail = "Off"
        var lightingMag = 0.0

        if sLight > 0 {
            let targetMid = presetKey == .cinema ? 0.45 : 0.48
            let isUnderexposed =
                metrics.medianLuma < 0.45 || metrics.shadowRatio > 0.25 || presetKey == .lowlight
            let isOverexposed =
                presetKey != .lowlight && (metrics.medianLuma > 0.6 || metrics.highlightRatio > 0.14)

            if isUnderexposed && !isOverexposed {
                let deficit = clamp((targetMid - metrics.medianLuma) / 0.34, min: 0, max: 1)
                let shadowPush = clamp((metrics.shadowRatio - 0.16) / 0.52, min: 0, max: 1)
                let baseLift = presetKey == .lowlight ? 0.28 : 0.14
                let liftAmt = clamp(deficit * 0.72 + shadowPush * 0.42, min: baseLift, max: 1)

                let gammaGain = liftAmt * 0.3 * profile.light * sLight
                params.eq.gamma = clamp(1 + gammaGain, min: 1, max: 1.56)
                params.eq.brightness = clamp(liftAmt * 0.052 * profile.light * sLight, min: 0, max: 0.085)
                deltaY22 += liftAmt * 0.072 * profile.light * sLight
                deltaY50 += liftAmt * 0.038 * profile.light * sLight
                deltaY78 -= metrics.highlightRatio > 0.06 ? 0.028 * sLight : 0

                let liftPct = Int(clamp(gammaGain * 100, min: 1, max: 65).rounded())
                lightingDetail = "Shadow lift +\(liftPct)%"
                lightingMag = clamp(liftAmt * profile.light * sLight, min: 0, max: 1)
                if lightingMag >= 0.25 { headlineNotes.append("lifted dark shadows") }
            } else if isOverexposed {
                let excess = clamp((metrics.medianLuma - 0.52) / 0.32, min: 0, max: 1)
                let hiPush = clamp((metrics.highlightRatio - 0.06) / 0.38, min: 0, max: 1)
                let pullAmt = clamp(excess * 0.72 + hiPush * 0.38, min: 0.14, max: 1)

                params.eq.gamma = clamp(1 - pullAmt * 0.18 * profile.light * sLight, min: 0.78, max: 0.98)
                params.eq.brightness = -clamp(pullAmt * 0.032 * profile.light * sLight, min: 0, max: 0.06)
                deltaY78 -= pullAmt * 0.065 * profile.light * sLight
                deltaY50 -= pullAmt * 0.025 * sLight

                let pullPct = Int((pullAmt * 26 * profile.light * sLight).rounded())
                lightingDetail = "Highlights −\(pullPct)%"
                lightingMag = clamp(pullAmt * profile.light * sLight, min: 0, max: 1)
                if lightingMag >= 0.22 { headlineNotes.append("recovered bright highlights") }
            } else {
                params.eq.gamma = clamp(1 + 0.032 * profile.light * sLight, min: 1, max: 1.09)
                deltaY22 += 0.015 * profile.light * sLight
                deltaY78 += 0.008 * sLight
                lightingDetail = "Balanced brilliance"
                lightingMag = clamp(0.24 * profile.light * sLight, min: 0, max: 1)
            }
        }
        badges.append(ImprovementBadge(
            pillar: .lighting,
            label: "Lighting",
            detail: lightingDetail,
            magnitude: sLight > 0 ? classifyMagnitude(lightingMag) : .none
        ))

        // 2. Contrast & True Black/White-Point Dehazing
        var xBlack = 0.0
        var xWhite = 1.0
        var contrastDetail = "Off"
        var contrastMag = 0.0

        if sContrast > 0 {
            let lowRangeDeficit = clamp((0.82 - metrics.dynamicRange) / 0.5, min: 0, max: 1)
            let flatStdDeficit = clamp((0.24 - metrics.lumaStdDev) / 0.15, min: 0, max: 1)
            let hazeBlacks = clamp((metrics.p02Luma - 0.025) / 0.24, min: 0, max: 1)
            let dullWhites = clamp((0.95 - metrics.p98Luma) / 0.28, min: 0, max: 1)

            let punchAmt = clamp(
                lowRangeDeficit * 0.52 + flatStdDeficit * 0.48 + hazeBlacks * 0.25,
                min: 0.2,
                max: 1
            )

            let cScale = sContrast * profile.contrast * hdrContrastBoost
            params.eq.contrast = clamp(1 + lerp(0.05, 0.22, punchAmt) * cScale, min: 1, max: 1.38)

            if hazeBlacks > 0.04 {
                xBlack = clamp(hazeBlacks * 0.12 * cScale, min: 0, max: 0.12)
                deltaY22 -= hazeBlacks * 0.042 * cScale
            } else {
                xBlack = clamp(0.01 * cScale, min: 0, max: 0.022)
                deltaY22 -= (presetKey == .cinema ? 0.028 : 0.016) * punchAmt * cScale
            }

            if dullWhites > 0.05 {
                xWhite = clamp(1 - dullWhites * 0.11 * cScale, min: 0.88, max: 1)
                deltaY78 += dullWhites * 0.042 * cScale
            } else {
                deltaY78 += (presetKey == .cinema ? 0.014 : 0.024) * punchAmt * cScale
            }

            contrastMag = clamp(punchAmt * cScale * 0.85, min: 0, max: 1)
            let contrastPct = Int(((params.eq.contrast - 1) * 100 + xBlack * 160).rounded())
            contrastDetail = hazeBlacks > 0.22
                ? "Dehazed +\(contrastPct)%"
                : presetKey == .cinema
                    ? "Filmic +\(contrastPct)%"
                    : "Punch +\(contrastPct)%"
            if contrastMag >= 0.3 {
                headlineNotes.append(
                    hazeBlacks > 0.22 ? "dehazed blacks and supercharged contrast" : "expanded dynamic contrast"
                )
            }
        }
        badges.append(ImprovementBadge(
            pillar: .contrast,
            label: "Contrast",
            detail: contrastDetail,
            magnitude: sContrast > 0 ? classifyMagnitude(contrastMag) : .none
        ))

        params.curves = sanitizeCurves(CurveControlPoints(
            xBlack: xBlack,
            y22: 0.22 + deltaY22,
            y50: 0.5 + deltaY50,
            y78: 0.78 + deltaY78,
            xWhite: xWhite
        ))

        // 3. Color, White Balance & Cinema Split-Tone
        var colorDetail = "Off"
        var colorMag = 0.0

        if sColor > 0 {
            let conf = metrics.whiteBalanceConfidence
            let wcDeadband = 0.032
            let gmDeadband = 0.022

            var rm = 0.0
            var bm = 0.0
            var gm = 0.0
            var wcCorr = 0.0
            var castLabel = ""

            if abs(metrics.warmCoolBias) > wcDeadband && conf > 0.18 {
                let sign = metrics.warmCoolBias >= 0 ? 1.0 : -1.0
                wcCorr = clamp(
                    (metrics.warmCoolBias - sign * wcDeadband) * 0.95 * conf * sColor,
                    min: -0.2,
                    max: 0.2
                )
                rm = -wcCorr
                bm = wcCorr
                if abs(wcCorr) >= 0.015 {
                    castLabel = metrics.warmCoolBias > 0 ? "Balanced warm cast" : "Warmed cool tone"
                }
            }

            if abs(metrics.greenMagentaBias) > gmDeadband && conf > 0.18 {
                let sign = metrics.greenMagentaBias >= 0 ? 1.0 : -1.0
                let gmCorr = clamp(
                    (metrics.greenMagentaBias - sign * gmDeadband) * 0.45 * conf * sColor,
                    min: -0.1,
                    max: 0.1
                )
                gm = -gmCorr
                rm += gmCorr * 0.45
                bm += gmCorr * 0.45
                if castLabel.isEmpty && abs(gmCorr) >= 0.012 {
                    castLabel = metrics.greenMagentaBias > 0 ? "Tamed green tint" : "Tamed magenta tint"
                }
            }

            if profile.cinemaSplit > 0 {
                let splitScale = profile.cinemaSplit * sColor
                params.colorbalance.rs = clamp(-0.025 * splitScale, min: -0.06, max: 0.06)
                params.colorbalance.bs = clamp(0.032 * splitScale, min: -0.06, max: 0.06)
                params.colorbalance.rh = clamp(rm * 0.6 + 0.026 * splitScale, min: -0.14, max: 0.14)
                params.colorbalance.bh = clamp(bm * 0.6 - 0.018 * splitScale, min: -0.14, max: 0.14)
            } else {
                params.colorbalance.rh = clamp(rm * 0.6, min: -0.12, max: 0.12)
                params.colorbalance.bh = clamp(bm * 0.6, min: -0.12, max: 0.12)
            }

            params.colorbalance.rm = clamp(rm, min: -0.2, max: 0.2)
            params.colorbalance.gm = clamp(gm, min: -0.1, max: 0.1)
            params.colorbalance.bm = clamp(bm, min: -0.2, max: 0.2)
            params.colorbalance.gh = clamp(gm * 0.6, min: -0.06, max: 0.06)

            let dullFactor = clamp((0.46 - metrics.meanSaturation) / 0.34, min: 0, max: 1)
            let vividGuard = metrics.p90Saturation > 0.8
                ? clamp(1 - (metrics.p90Saturation - 0.8) / 0.2, min: 0.42, max: 1)
                : 1.0
            let wbActive = abs(wcCorr) >= 0.03
            let wbSatDamp = wbActive ? 0.4 : 1.0
            let wbVibDamp = wbActive ? 0.5 : 1.0

            let cScale = sColor * profile.color * hdrVibranceBoost
            params.vibrance = clamp(
                lerp(0.11, 0.34, dullFactor) * vividGuard * wbVibDamp * cScale,
                min: 0,
                max: 0.52
            )
            params.eq.saturation = clamp(
                1 + lerp(0.035, 0.16, dullFactor) * vividGuard * wbSatDamp * cScale,
                min: 1,
                max: 1.26
            )

            let wbMagnitude = Swift.max(abs(params.colorbalance.rm), abs(params.colorbalance.bm)) / 0.12
            let satMagnitude = params.vibrance / 0.38
            colorMag = clamp(Swift.max(wbMagnitude, satMagnitude), min: 0, max: 1)

            let vibPct = Int((params.vibrance * 100).rounded())
            if !castLabel.isEmpty {
                colorDetail = castLabel
                headlineNotes.append(castLabel.lowercased())
            } else {
                colorDetail = profile.cinemaSplit > 0 ? "Cinema tone · +\(vibPct)%" : "Rich vibrance +\(vibPct)%"
                if satMagnitude >= 0.3 {
                    headlineNotes.append("vivid skin-safe color")
                }
            }
        }
        badges.append(ImprovementBadge(
            pillar: .color,
            label: "Color",
            detail: colorDetail,
            magnitude: sColor > 0 ? classifyMagnitude(colorMag) : .none
        ))

        // 4. Wide-Radius Clarity
        var clarityDetail = "Off"
        var clarityMag = 0.0

        if sClarity > 0 {
            let hazeNeed = clamp((0.82 - metrics.dynamicRange) / 0.48, min: 0, max: 1)
            let softnessNeed = clamp((0.6 - metrics.edgeSharpness) / 0.5, min: 0, max: 1)
            let noiseGuard = metrics.noiseLevel > 0.36
                ? clamp(1 - (metrics.noiseLevel - 0.36) / 0.52, min: 0.48, max: 1)
                : 1.0

            let rawClarity = lerp(0.18, 0.52, clamp(hazeNeed * 0.55 + softnessNeed * 0.45, min: 0, max: 1))
            params.clarity = clamp(rawClarity * noiseGuard * profile.clarity * sClarity, min: 0, max: 0.86)

            clarityMag = clamp(params.clarity / 0.62, min: 0, max: 1)
            clarityDetail = "Structure +\(Int((params.clarity * 100).rounded()))%"
            if clarityMag >= 0.35 && headlineNotes.count < 3 {
                headlineNotes.append("sculpted clarity")
            }
        }
        badges.append(ImprovementBadge(
            pillar: .clarity,
            label: "Clarity",
            detail: clarityDetail,
            magnitude: sClarity > 0 ? classifyMagnitude(clarityMag) : .none
        ))

        // 5. Multi-Scale Detail & Sharpness
        var sharpDetail = "Off"
        var sharpMag = 0.0

        if sSharp > 0 {
            let softnessNeed = clamp((0.72 - metrics.edgeSharpness) / 0.6, min: 0, max: 1)
            let noiseGuard = metrics.noiseLevel > 0.24
                ? clamp(1 - (metrics.noiseLevel - 0.24) / 0.65, min: 0.4, max: 1)
                : 1.0

            let rawMicro = lerp(0.12, 0.38, softnessNeed)
            params.microDetail = clamp(rawMicro * noiseGuard * profile.detail * sSharp, min: 0, max: 0.68)

            let rawSharp = lerp(0.22, 0.62, softnessNeed)
            params.sharpness = clamp(rawSharp * noiseGuard * profile.sharp * sSharp, min: 0, max: 0.86)

            sharpMag = clamp(params.sharpness / 0.68, min: 0, max: 1)
            sharpDetail = "Crisp detail +\(Int((params.sharpness * 100).rounded()))%"
            if sharpMag >= 0.35 && headlineNotes.count < 4 {
                headlineNotes.append("razor-sharp detail")
            }
        }
        badges.append(ImprovementBadge(
            pillar: .sharpness,
            label: "Sharpness",
            detail: sharpDetail,
            magnitude: sSharp > 0 ? classifyMagnitude(sharpMag) : .none
        ))

        // 6. Adaptive Denoise
        var denoiseDetail = "Off"
        var denoiseMag = 0.0

        if sDenoise > 0 {
            let forceCleanup = presetKey == .lowlight
            if metrics.noiseLevel > 0.06 || forceCleanup {
                let nAmt = clamp((metrics.noiseLevel - 0.06) / 0.7, min: forceCleanup ? 0.24 : 0.12, max: 1)
                params.denoise.lumaSpatial = clamp(lerp(0.55, 3.1, nAmt) * profile.denoise * sDenoise, min: 0, max: 5.2)
                params.denoise.chromaSpatial = clamp(lerp(0.45, 2.4, nAmt) * profile.denoise * sDenoise, min: 0, max: 4.0)
                params.denoise.lumaTemporal = clamp(lerp(0.75, 3.8, nAmt) * profile.denoise * sDenoise, min: 0, max: 6.2)
                params.denoise.chromaTemporal = clamp(lerp(0.55, 2.8, nAmt) * profile.denoise * sDenoise, min: 0, max: 4.6)

                params.deband = clamp(lerp(0.011, 0.022, nAmt) * profile.deband * sDenoise, min: 0.008, max: 0.026)

                denoiseMag = clamp(nAmt * profile.denoise * sDenoise, min: 0, max: 1)
                denoiseDetail = nAmt > 0.55
                    ? "Strong denoise + deband"
                    : nAmt > 0.25
                        ? "Denoise + deband"
                        : "Light cleanup + deband"
                if denoiseMag >= 0.32 && headlineNotes.count < 4 {
                    headlineNotes.append("cleaned grain & banding")
                }
            } else {
                params.deband = clamp(0.011 * profile.deband * sDenoise, min: 0.006, max: 0.018)
                denoiseDetail = "Sky/gradient deband"
                denoiseMag = clamp(0.18 * profile.deband * sDenoise, min: 0, max: 1)
            }
        }
        badges.append(ImprovementBadge(
            pillar: .denoise,
            label: "Denoise",
            detail: denoiseDetail,
            magnitude: sDenoise > 0 ? classifyMagnitude(denoiseMag) : .none
        ))

        let summaryHeadline = formatHeadline(
            presetLabel: profile.label,
            notes: headlineNotes,
            strength: settings.strength
        )

        var clampedSettings = settings
        clampedSettings.strength = clamp(settings.strength, min: 0, max: 100)

        return EnhancementRecipe(
            settings: clampedSettings,
            params: params,
            badges: badges,
            summaryHeadline: summaryHeadline
        )
    }

    private static func formatHeadline(presetLabel: String, notes: [String], strength: Double) -> String {
        let pct = Int(clamp(strength, min: 0, max: 100).rounded())
        if notes.isEmpty {
            return "\(presetLabel) look applied at \(pct)% strength across tone, color, clarity, and detail."
        }
        if notes.count == 1 {
            let first = notes[0].prefix(1).uppercased() + notes[0].dropFirst()
            return "\(presetLabel): \(first) at \(pct)% strength."
        }
        let head = notes.dropLast().joined(separator: ", ")
        let tail = notes.last!
        let sentence = "\(head), and \(tail)"
        let cap = sentence.prefix(1).uppercased() + sentence.dropFirst()
        return "\(presetLabel): \(cap)."
    }
}
