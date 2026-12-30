import CoreImage
import XCTest
@testable import LumaForge_Studio

final class EnhancementRecipeTests: XCTestCase {
    private func makeMetrics(
        meanLuma: Double = 0.45,
        medianLuma: Double = 0.45,
        p02Luma: Double = 0.04,
        p98Luma: Double = 0.92,
        dynamicRange: Double = 0.88,
        lumaStdDev: Double = 0.22,
        shadowRatio: Double = 0.14,
        highlightRatio: Double = 0.04,
        warmCoolBias: Double = 0,
        whiteBalanceConfidence: Double = 0.9,
        meanSaturation: Double = 0.3,
        p90Saturation: Double = 0.62,
        edgeSharpness: Double = 0.42,
        noiseLevel: Double = 0.04,
        isHdr: Bool = false
    ) -> VideoVisualMetrics {
        VideoVisualMetrics(
            sampleCount: 5,
            sampleTimestampsSec: [1, 2, 3, 4, 5],
            isHdr: isHdr,
            meanLuma: meanLuma,
            medianLuma: medianLuma,
            p02Luma: p02Luma,
            p05Luma: 0.08,
            p95Luma: 0.86,
            p98Luma: p98Luma,
            dynamicRange: dynamicRange,
            lumaStdDev: lumaStdDev,
            shadowRatio: shadowRatio,
            highlightRatio: highlightRatio,
            meanR: 0.45,
            meanG: 0.45,
            meanB: 0.45,
            warmCoolBias: warmCoolBias,
            greenMagentaBias: 0,
            whiteBalanceConfidence: whiteBalanceConfidence,
            meanSaturation: meanSaturation,
            p90Saturation: p90Saturation,
            edgeSharpness: edgeSharpness,
            noiseLevel: noiseLevel
        )
    }

    func testZeroStrengthReturnsIdentity() {
        XCTAssertEqual(EnhancementRecipeSolver.defaultPreset, .supercharge)
        let metrics = makeMetrics(medianLuma: 0.18, shadowRatio: 0.7)
        let recipe = EnhancementRecipeSolver.solve(
            metrics: metrics,
            settings: EnhancementSettings(strength: 0)
        )
        XCTAssertEqual(recipe.params.eq.gamma, 1.0, accuracy: 1e-6)
        XCTAssertEqual(recipe.params.eq.contrast, 1.0, accuracy: 1e-6)
        XCTAssertEqual(recipe.params.sharpness, 0.0, accuracy: 1e-6)
        XCTAssertEqual(recipe.params.clarity, 0.0, accuracy: 1e-6)
    }

    func testUnderexposedLiftsShadowsAndGamma() {
        let dark = makeMetrics(
            meanLuma: 0.2,
            medianLuma: 0.18,
            p98Luma: 0.65,
            dynamicRange: 0.6,
            shadowRatio: 0.72
        )
        let recipe = EnhancementRecipeSolver.solve(metrics: dark, settings: EnhancementSettings())
        XCTAssertGreaterThan(recipe.params.eq.gamma, 1.15)
        XCTAssertGreaterThan(recipe.params.curves.y22, 0.24)
        let lightingBadge = recipe.badges.first { $0.pillar == .lighting }
        XCTAssertTrue(lightingBadge?.detail.contains("Shadow lift") ?? false)
    }

    func testHazyAnchorsBlackAndWhitePoints() {
        let hazy = makeMetrics(p02Luma: 0.26, p98Luma: 0.68, dynamicRange: 0.42, lumaStdDev: 0.1)
        let recipe = EnhancementRecipeSolver.solve(
            metrics: hazy,
            settings: EnhancementSettings(strength: 80)
        )
        XCTAssertGreaterThan(recipe.params.curves.xBlack, 0.03)
        XCTAssertLessThan(recipe.params.curves.xWhite, 0.95)
        XCTAssertGreaterThan(recipe.params.eq.contrast, 1.15)
    }

    func testWarmCastNeutralization() {
        let warm = makeMetrics(warmCoolBias: 0.24, whiteBalanceConfidence: 0.9)
        let recipe = EnhancementRecipeSolver.solve(metrics: warm, settings: EnhancementSettings(strength: 75))
        XCTAssertLessThan(recipe.params.colorbalance.rm, 0)
        XCTAssertGreaterThan(recipe.params.colorbalance.bm, 0)
    }

    func testMonotonicScaling() {
        let m = makeMetrics(
            medianLuma: 0.28,
            dynamicRange: 0.52,
            shadowRatio: 0.45,
            meanSaturation: 0.18,
            edgeSharpness: 0.22
        )
        let r25 = EnhancementRecipeSolver.solve(metrics: m, settings: EnhancementSettings(strength: 25))
        let r75 = EnhancementRecipeSolver.solve(metrics: m, settings: EnhancementSettings(strength: 75))
        let r100 = EnhancementRecipeSolver.solve(metrics: m, settings: EnhancementSettings(strength: 100))

        XCTAssertGreaterThan(r75.params.eq.gamma, r25.params.eq.gamma)
        XCTAssertGreaterThan(r100.params.eq.gamma, r75.params.eq.gamma)
        XCTAssertGreaterThan(r75.params.sharpness, r25.params.sharpness)
        XCTAssertGreaterThan(r100.params.sharpness, r75.params.sharpness)
        XCTAssertGreaterThan(r75.params.vibrance, r25.params.vibrance)
        XCTAssertGreaterThan(r100.params.vibrance, r75.params.vibrance)
    }

    func testSanitizeCurvesKeepsMonotonicOrder() {
        let sanitized = EnhancementRecipeSolver.sanitizeCurves(
            CurveControlPoints(xBlack: 0.2, y22: 0.45, y50: 0.4, y78: 0.3, xWhite: 0.7)
        )
        XCTAssertLessThanOrEqual(sanitized.xBlack, 0.14)
        XCTAssertGreaterThanOrEqual(sanitized.xWhite, 0.86)
        XCTAssertGreaterThan(sanitized.y50, sanitized.y22)
        XCTAssertGreaterThan(sanitized.y78, sanitized.y50)
    }

    func testComputeOutputDimensionsNeverDownscales() {
        let hd = EnhancementRecipeSolver.computeOutputDimensions(sourceWidth: 1280, sourceHeight: 720, upscale: .p1080)
        XCTAssertEqual(hd, OutputDimensions(width: 1920, height: 1080, didUpscale: true))

        let already4k = EnhancementRecipeSolver.computeOutputDimensions(sourceWidth: 3840, sourceHeight: 2160, upscale: .p1080)
        XCTAssertEqual(already4k, OutputDimensions(width: 3840, height: 2160, didUpscale: false))

        let portrait = EnhancementRecipeSolver.computeOutputDimensions(sourceWidth: 720, sourceHeight: 1280, upscale: .p1080)
        XCTAssertEqual(portrait, OutputDimensions(width: 1080, height: 1920, didUpscale: true))
    }

    func testCoreImagePipelineProducesOutputImage() {
        let input = CIImage(color: CIColor(red: 0.25, green: 0.3, blue: 0.35, alpha: 1.0))
            .cropped(to: CGRect(x: 0, y: 0, width: 64, height: 64))
        let recipe = EnhancementRecipeSolver.solve(metrics: makeMetrics(medianLuma: 0.25), settings: EnhancementSettings())
        let output = CIFilterPipeline.apply(to: input, params: recipe.params)
        XCTAssertEqual(output.extent.size, input.extent.size)
    }
}
