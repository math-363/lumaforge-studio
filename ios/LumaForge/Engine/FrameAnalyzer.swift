import AVFoundation
import CoreGraphics
import Foundation

public enum FrameAnalyzerError: LocalizedError {
    case unreadableVideo
    case noVideoTrack
    case noFramesDecoded

    public var errorDescription: String? {
        switch self {
        case .unreadableVideo: return "Could not open the selected video."
        case .noVideoTrack: return "The selected file has no video track."
        case .noFramesDecoded: return "Could not decode sample frames from the video."
        }
    }
}

public enum FrameAnalyzer {
    public struct AnalysisOutput: Sendable {
        public let probe: VideoProbeInfo
        public let metrics: VideoVisualMetrics
        public let previewTimestampSec: Double
        public let sampleImages: [(timestampSec: Double, image: CGImage)]
    }

    public static func analyze(videoURL: URL) async throws -> AnalysisOutput {
        let asset = AVURLAsset(url: videoURL)
        let videoTracks = try await asset.loadTracks(withMediaType: .video)
        guard let videoTrack = videoTracks.first else {
            throw FrameAnalyzerError.noVideoTrack
        }
        let audioTracks = try await asset.loadTracks(withMediaType: .audio)
        let duration = try await asset.load(.duration)
        let naturalSize = try await videoTrack.load(.naturalSize)
        let preferredTransform = try await videoTrack.load(.preferredTransform)
        let nominalFrameRate = try await videoTrack.load(.nominalFrameRate)
        let hasHDR = videoTrack.hasMediaCharacteristic(.containsHDRVideo)

        let transformedSize = naturalSize.applying(preferredTransform)
        let width = max(2, Int(abs(transformedSize.width).rounded()))
        let height = max(2, Int(abs(transformedSize.height).rounded()))
        let durationSec = max(0.0, CMTimeGetSeconds(duration))
        let fps = nominalFrameRate > 0 ? Double(nominalFrameRate) : 30.0

        let fileSize = (try? FileManager.default.attributesOfItem(atPath: videoURL.path)[.size] as? NSNumber)?.int64Value ?? 0

        let probe = VideoProbeInfo(
            url: videoURL,
            fileName: videoURL.lastPathComponent,
            fileSizeBytes: fileSize,
            durationSec: durationSec,
            width: width,
            height: height,
            fps: fps,
            isHdr: hasHDR,
            hasAudio: !audioTracks.isEmpty
        )

        let timestamps = pickSampleTimestamps(durationSec: durationSec)
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.requestedTimeToleranceBefore = CMTime(seconds: 0.25, preferredTimescale: 600)
        generator.requestedTimeToleranceAfter = CMTime(seconds: 0.25, preferredTimescale: 600)
        generator.maximumSize = CGSize(width: 960, height: 960)

        var decodedFrames: [(Double, CGImage)] = []
        var frameMetrics: [FrameVisualMetrics] = []
        var usedTimestamps: [Double] = []

        for ts in timestamps {
            let cmTime = CMTime(seconds: ts, preferredTimescale: 600)
            if let result = try? await generator.image(at: cmTime) {
                let cgImage = result.image
                decodedFrames.append((ts, cgImage))
                if let metrics = try? analyzeCGImage(cgImage) {
                    frameMetrics.append(metrics)
                    usedTimestamps.append(ts)
                }
            }
        }

        guard !frameMetrics.isEmpty, let firstFrame = decodedFrames.first else {
            throw FrameAnalyzerError.noFramesDecoded
        }

        var aggregated = aggregateFrameMetrics(frames: frameMetrics, timestampsSec: usedTimestamps)
        aggregated.isHdr = hasHDR

        let midIndex = decodedFrames.count / 2
        let previewTimestamp = decodedFrames[midIndex].0

        return AnalysisOutput(
            probe: probe,
            metrics: aggregated,
            previewTimestampSec: previewTimestamp,
            sampleImages: decodedFrames.isEmpty ? [(0, firstFrame.1)] : decodedFrames
        )
    }

    public static func pickSampleTimestamps(durationSec: Double) -> [Double] {
        guard durationSec > 0.4 else { return [0.0] }
        let fractions: [Double] = durationSec < 3.0 ? [0.2, 0.5, 0.8] : [0.12, 0.32, 0.5, 0.68, 0.86]
        return fractions.map { max(0.05, min(durationSec - 0.05, durationSec * $0)) }
    }

    public static func analyzeCGImage(_ image: CGImage) throws -> FrameVisualMetrics {
        let maxDim = 320
        let srcW = image.width
        let srcH = image.height
        let scale = min(1.0, Double(maxDim) / Double(max(srcW, srcH)))
        let w = max(4, Int((Double(srcW) * scale).rounded()))
        let h = max(4, Int((Double(srcH) * scale).rounded()))

        var rgba = [UInt8](repeating: 0, count: w * h * 4)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        let bitmapInfo = CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue

        guard let ctx = CGContext(
            data: &rgba,
            width: w,
            height: h,
            bitsPerComponent: 8,
            bytesPerRow: w * 4,
            space: colorSpace,
            bitmapInfo: bitmapInfo
        ) else {
            throw FrameAnalyzerError.noFramesDecoded
        }

        ctx.interpolationQuality = .medium
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        return analyzeRgbaFrame(rgba, width: w, height: h)
    }

    public static func analyzeRgbaFrame(_ buffer: [UInt8], width: Int, height: Int) -> FrameVisualMetrics {
        let pixelCount = width * height
        var lumaHist = [Int](repeating: 0, count: 256)
        var satHist = [Int](repeating: 0, count: 256)
        var lumaPlane = [Double](repeating: 0, count: pixelCount)

        var sumLuma = 0.0
        var sumLumaSq = 0.0
        var shadowCount = 0
        var highlightCount = 0

        var midR = 0.0
        var midG = 0.0
        var midB = 0.0
        var midCount = 0

        var satSum = 0.0
        var satCount = 0

        for i in 0..<pixelCount {
            let offset = i * 4
            let r = Double(buffer[offset]) / 255.0
            let g = Double(buffer[offset + 1]) / 255.0
            let b = Double(buffer[offset + 2]) / 255.0

            let y = 0.2126 * r + 0.7152 * g + 0.0722 * b
            lumaPlane[i] = y
            let yBin = min(255, max(0, Int((y * 255.0).rounded())))
            lumaHist[yBin] += 1

            sumLuma += y
            sumLumaSq += y * y
            if y < 0.15 { shadowCount += 1 }
            if y > 0.90 { highlightCount += 1 }

            let maxC = max(r, max(g, b))
            let minC = min(r, min(g, b))

            if y >= 0.12 && y <= 0.88 {
                midR += r
                midG += g
                midB += b
                midCount += 1
            }

            if maxC > 12.0 / 255.0 {
                let sat = (maxC - minC) / maxC
                satSum += sat
                satCount += 1
                let sBin = min(255, max(0, Int((sat * 255.0).rounded())))
                satHist[sBin] += 1
            }
        }

        let meanLuma = sumLuma / Double(pixelCount)
        let variance = max(0.0, sumLumaSq / Double(pixelCount) - meanLuma * meanLuma)
        let lumaStdDev = sqrt(variance)

        let p02Luma = percentileFromHistogram(lumaHist, total: pixelCount, p: 0.02)
        let p05Luma = percentileFromHistogram(lumaHist, total: pixelCount, p: 0.05)
        let medianLuma = percentileFromHistogram(lumaHist, total: pixelCount, p: 0.5)
        let p95Luma = percentileFromHistogram(lumaHist, total: pixelCount, p: 0.95)
        let p98Luma = percentileFromHistogram(lumaHist, total: pixelCount, p: 0.98)
        let dynamicRange = max(0.0, p98Luma - p02Luma)

        let meanR = midCount > 0 ? midR / Double(midCount) : meanLuma
        let meanG = midCount > 0 ? midG / Double(midCount) : meanLuma
        let meanB = midCount > 0 ? midB / Double(midCount) : meanLuma
        let avgRGB = (meanR + meanG + meanB) / 3.0

        let warmCoolBias = avgRGB > 0.04 ? (meanR - meanB) / avgRGB : 0.0
        let greenMagentaBias = avgRGB > 0.04 ? (meanG - 0.5 * (meanR + meanB)) / avgRGB : 0.0

        let meanSaturation = satCount > 0 ? satSum / Double(satCount) : 0.0
        let p90Saturation = satCount > 0 ? percentileFromHistogram(satHist, total: satCount, p: 0.9) : 0.0

        let midCoverage = min(1.0, Double(midCount) / (Double(pixelCount) * 0.45))
        let extremeSatDamp = meanSaturation > 0.48
            ? EnhancementRecipeSolver.clamp(1.0 - (meanSaturation - 0.48) / 0.35, min: 0, max: 1)
            : 1.0
        let darkDamp = avgRGB < 0.14
            ? EnhancementRecipeSolver.clamp((avgRGB - 0.04) / 0.1, min: 0, max: 1)
            : 1.0
        let whiteBalanceConfidence = EnhancementRecipeSolver.clamp(midCoverage * extremeSatDamp * darkDamp, min: 0, max: 1)

        var lapAbsSum = 0.0
        var lapCount = 0
        var noiseAbsSum = 0.0
        var noiseSmoothCount = 0
        var fallbackNoiseAbsSum = 0.0
        var fallbackNoiseCount = 0

        if height > 2 && width > 2 {
            for y in 1..<(height - 1) {
                let rowUp = (y - 1) * width
                let row = y * width
                let rowDn = (y + 1) * width

                for x in 1..<(width - 1) {
                    let pTL = lumaPlane[rowUp + x - 1]
                    let pTC = lumaPlane[rowUp + x]
                    let pTR = lumaPlane[rowUp + x + 1]
                    let pML = lumaPlane[row + x - 1]
                    let pMC = lumaPlane[row + x]
                    let pMR = lumaPlane[row + x + 1]
                    let pBL = lumaPlane[rowDn + x - 1]
                    let pBC = lumaPlane[rowDn + x]
                    let pBR = lumaPlane[rowDn + x + 1]

                    let lap = abs(4.0 * pMC - pTC - pBC - pML - pMR)
                    lapAbsSum += lap
                    lapCount += 1

                    let immerkaer = abs(
                        pTL - 2.0 * pTC + pTR - 2.0 * pML + 4.0 * pMC - 2.0 * pMR + pBL - 2.0 * pBC + pBR
                    )
                    fallbackNoiseAbsSum += immerkaer
                    fallbackNoiseCount += 1

                    let gx = -pTL + pTR - 2.0 * pML + 2.0 * pMR - pBL + pBR
                    let gy = -pTL - 2.0 * pTC - pTR + pBL + 2.0 * pBC + pBR
                    let gradMag = abs(gx) + abs(gy)
                    if gradMag < 0.22 {
                        noiseAbsSum += immerkaer
                        noiseSmoothCount += 1
                    }
                }
            }
        }

        let rawLaplacian = lapCount > 0 ? lapAbsSum / Double(lapCount) : 0.0
        let edgeSharpness = EnhancementRecipeSolver.clamp(rawLaplacian / 0.14, min: 0, max: 1)

        let useSmooth = noiseSmoothCount >= max(24, Int(Double(pixelCount) * 0.08))
        let rawImmerkaerMean = useSmooth
            ? noiseAbsSum / Double(noiseSmoothCount)
            : fallbackNoiseCount > 0 ? fallbackNoiseAbsSum / Double(fallbackNoiseCount) : 0.0
        let sigmaEstimate = (sqrt(Double.pi / 2.0) / 6.0) * rawImmerkaerMean
        let noiseLevel = EnhancementRecipeSolver.clamp((sigmaEstimate - 0.0025) / 0.0525, min: 0, max: 1)

        return FrameVisualMetrics(
            meanLuma: meanLuma,
            medianLuma: medianLuma,
            p02Luma: p02Luma,
            p05Luma: p05Luma,
            p95Luma: p95Luma,
            p98Luma: p98Luma,
            dynamicRange: dynamicRange,
            lumaStdDev: lumaStdDev,
            shadowRatio: Double(shadowCount) / Double(pixelCount),
            highlightRatio: Double(highlightCount) / Double(pixelCount),
            meanR: meanR,
            meanG: meanG,
            meanB: meanB,
            warmCoolBias: warmCoolBias,
            greenMagentaBias: greenMagentaBias,
            whiteBalanceConfidence: whiteBalanceConfidence,
            meanSaturation: meanSaturation,
            p90Saturation: p90Saturation,
            edgeSharpness: edgeSharpness,
            noiseLevel: noiseLevel
        )
    }

    public static func aggregateFrameMetrics(
        frames: [FrameVisualMetrics],
        timestampsSec: [Double]
    ) -> VideoVisualMetrics {
        func med(_ sel: (FrameVisualMetrics) -> Double) -> Double {
            let sorted = frames.map(sel).sorted()
            guard !sorted.isEmpty else { return 0 }
            let mid = sorted.count / 2
            if sorted.count % 2 == 1 { return sorted[mid] }
            return (sorted[mid - 1] + sorted[mid]) * 0.5
        }

        return VideoVisualMetrics(
            sampleCount: frames.count,
            sampleTimestampsSec: timestampsSec,
            isHdr: false,
            meanLuma: med { $0.meanLuma },
            medianLuma: med { $0.medianLuma },
            p02Luma: med { $0.p02Luma },
            p05Luma: med { $0.p05Luma },
            p95Luma: med { $0.p95Luma },
            p98Luma: med { $0.p98Luma },
            dynamicRange: med { $0.dynamicRange },
            lumaStdDev: med { $0.lumaStdDev },
            shadowRatio: med { $0.shadowRatio },
            highlightRatio: med { $0.highlightRatio },
            meanR: med { $0.meanR },
            meanG: med { $0.meanG },
            meanB: med { $0.meanB },
            warmCoolBias: med { $0.warmCoolBias },
            greenMagentaBias: med { $0.greenMagentaBias },
            whiteBalanceConfidence: med { $0.whiteBalanceConfidence },
            meanSaturation: med { $0.meanSaturation },
            p90Saturation: med { $0.p90Saturation },
            edgeSharpness: med { $0.edgeSharpness },
            noiseLevel: med { $0.noiseLevel }
        )
    }

    private static func percentileFromHistogram(_ hist: [Int], total: Int, p: Double) -> Double {
        guard total > 0 else { return 0 }
        let target = EnhancementRecipeSolver.clamp(p, min: 0, max: 1) * Double(total)
        var cumulative = 0
        for i in 0..<256 {
            cumulative += hist[i]
            if Double(cumulative) >= target {
                return Double(i) / 255.0
            }
        }
        return 1.0
    }
}
