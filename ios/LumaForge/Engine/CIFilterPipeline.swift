import CoreImage
import CoreImage.CIFilterBuiltins
import Foundation
import UIKit

public enum CIFilterPipeline {
    public static let sharedContext: CIContext = {
        CIContext(options: [
            .workingColorSpace: CGColorSpace(name: CGColorSpace.extendedSRGB) as Any,
            .useSoftwareRenderer: false,
        ])
    }()

    public static func apply(
        to sourceImage: CIImage,
        params: ComputedFilterParams,
        upscaleScaleFactor: CGFloat = 1.0
    ) -> CIImage {
        var current = sourceImage
        var targetExtent = sourceImage.extent

        // 1. Adaptive Denoise (CINoiseReduction)
        if params.denoise.lumaSpatial > 0.05 {
            let nr = CIFilter.noiseReduction()
            nr.inputImage = current.clampedToExtent()
            nr.noiseLevel = Float(EnhancementRecipeSolver.clamp(params.denoise.lumaSpatial / 80.0, min: 0.005, max: 0.08))
            nr.sharpness = Float(EnhancementRecipeSolver.clamp(0.45 - params.denoise.lumaSpatial * 0.04, min: 0.15, max: 0.5))
            if let out = nr.outputImage?.cropped(to: targetExtent) {
                current = out
            }
        }

        // 2. Optional Lanczos Upscale
        if upscaleScaleFactor > 1.001 {
            let lanczos = CIFilter.lanczosScaleTransform()
            lanczos.inputImage = current
            lanczos.scale = Float(upscaleScaleFactor)
            lanczos.aspectRatio = 1.0
            if let out = lanczos.outputImage {
                current = out
                targetExtent = out.extent
            }
        }

        // 3. Brightness, Contrast, Saturation (CIColorControls)
        let hasColorControls =
            abs(params.eq.brightness) > 0.002 ||
            abs(params.eq.contrast - 1.0) > 0.004 ||
            abs(params.eq.saturation - 1.0) > 0.004

        if hasColorControls {
            let cc = CIFilter.colorControls()
            cc.inputImage = current
            cc.brightness = Float(EnhancementRecipeSolver.clamp(params.eq.brightness, min: -0.35, max: 0.35))
            cc.contrast = Float(EnhancementRecipeSolver.clamp(params.eq.contrast, min: 0.5, max: 1.9))
            cc.saturation = Float(EnhancementRecipeSolver.clamp(params.eq.saturation, min: 0.2, max: 2.0))
            if let out = cc.outputImage {
                current = out
            }
        }

        // 4. Gamma (CIGammaAdjust: power < 1 brightens midtones like FFmpeg eq gamma > 1)
        if abs(params.eq.gamma - 1.0) > 0.004 {
            let gamma = CIFilter.gammaAdjust()
            gamma.inputImage = current
            let safeGamma = EnhancementRecipeSolver.clamp(params.eq.gamma, min: 0.5, max: 2.2)
            gamma.power = Float(1.0 / safeGamma)
            if let out = gamma.outputImage {
                current = out
            }
        }

        // 5. 5-Point Tone Curve (CIToneCurve)
        let c = EnhancementRecipeSolver.sanitizeCurves(params.curves)
        let isCurveIdentity =
            c.xBlack < 0.003 &&
            abs(c.xWhite - 1.0) < 0.003 &&
            abs(c.y22 - 0.22) < 0.003 &&
            abs(c.y50 - 0.50) < 0.003 &&
            abs(c.y78 - 0.78) < 0.003

        if !isCurveIdentity {
            let tone = CIFilter.toneCurve()
            tone.inputImage = current
            tone.point0 = CGPoint(x: c.xBlack, y: 0.0)
            tone.point1 = CGPoint(x: 0.22, y: c.y22)
            tone.point2 = CGPoint(x: 0.50, y: c.y50)
            tone.point3 = CGPoint(x: 0.78, y: c.y78)
            tone.point4 = CGPoint(x: c.xWhite, y: 1.0)
            if let out = tone.outputImage {
                current = out
            }
        }

        // 6. 3-Way Color Balance (CIColorMatrix)
        let cb = params.colorbalance
        let hasBalance =
            abs(cb.rs) > 0.002 || abs(cb.gs) > 0.002 || abs(cb.bs) > 0.002 ||
            abs(cb.rm) > 0.002 || abs(cb.gm) > 0.002 || abs(cb.bm) > 0.002 ||
            abs(cb.rh) > 0.002 || abs(cb.gh) > 0.002 || abs(cb.bh) > 0.002

        if hasBalance {
            let matrix = CIFilter.colorMatrix()
            matrix.inputImage = current
            let rGain = 1.0 + cb.rm * 0.45 + cb.rh * 0.25
            let gGain = 1.0 + cb.gm * 0.45 + cb.gh * 0.25
            let bGain = 1.0 + cb.bm * 0.45 + cb.bh * 0.25
            matrix.rVector = CIVector(x: rGain, y: 0, z: 0, w: 0)
            matrix.gVector = CIVector(x: 0, y: gGain, z: 0, w: 0)
            matrix.bVector = CIVector(x: 0, y: 0, z: bGain, w: 0)
            matrix.aVector = CIVector(x: 0, y: 0, z: 0, w: 1)
            matrix.biasVector = CIVector(x: cb.rs * 0.15, y: cb.gs * 0.15, z: cb.bs * 0.15, w: 0)
            if let out = matrix.outputImage {
                current = out
            }
        }

        // 7. Skin-Safe Vibrance (CIVibrance)
        if abs(params.vibrance) > 0.004 {
            let vib = CIFilter.vibrance()
            vib.inputImage = current
            vib.amount = Float(EnhancementRecipeSolver.clamp(params.vibrance * 1.4, min: -0.8, max: 1.0))
            if let out = vib.outputImage {
                current = out
            }
        }

        // 8. Wide-Radius Clarity (CIUnsharpMask radius 6.5)
        if abs(params.clarity) > 0.01 {
            let clarity = CIFilter.unsharpMask()
            clarity.inputImage = current.clampedToExtent()
            clarity.radius = 6.5
            clarity.intensity = Float(EnhancementRecipeSolver.clamp(params.clarity * 0.72, min: 0, max: 0.9))
            if let out = clarity.outputImage?.cropped(to: targetExtent) {
                current = out
            }
        }

        // 9. Micro-Detail (CIUnsharpMask radius 2.0)
        if params.microDetail > 0.01 {
            let detail = CIFilter.unsharpMask()
            detail.inputImage = current.clampedToExtent()
            detail.radius = 2.0
            detail.intensity = Float(EnhancementRecipeSolver.clamp(params.microDetail * 0.65, min: 0, max: 0.75))
            if let out = detail.outputImage?.cropped(to: targetExtent) {
                current = out
            }
        }

        // 10. Edge Sharpness (CISharpenLuminance)
        if params.sharpness > 0.01 {
            let sharp = CIFilter.sharpenLuminance()
            sharp.inputImage = current.clampedToExtent()
            sharp.sharpness = Float(EnhancementRecipeSolver.clamp(params.sharpness * 0.85, min: 0, max: 1.0))
            sharp.radius = 1.6
            if let out = sharp.outputImage?.cropped(to: targetExtent) {
                current = out
            }
        }

        return current
    }

    public static func renderPreviewUIImage(
        from cgImage: CGImage,
        params: ComputedFilterParams
    ) -> UIImage {
        let ciInput = CIImage(cgImage: cgImage)
        let filtered = apply(to: ciInput, params: params, upscaleScaleFactor: 1.0)
        guard let outputCG = sharedContext.createCGImage(filtered, from: ciInput.extent) else {
            return UIImage(cgImage: cgImage)
        }
        return UIImage(cgImage: outputCG)
    }
}
