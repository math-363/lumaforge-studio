import AVFoundation
import CoreImage
import Foundation
import Photos

public enum VideoExporterError: LocalizedError {
    case cannotCreateSession
    case exportFailed(String)
    case cancelled
    case photoLibraryDenied

    public var errorDescription: String? {
        switch self {
        case .cannotCreateSession: return "Could not initialize AVAssetExportSession."
        case .exportFailed(let msg): return "Export failed: \(msg)"
        case .cancelled: return "Export cancelled."
        case .photoLibraryDenied: return "Photo Library permission was denied. You can still share or save to Files."
        }
    }
}

public actor VideoExporter {
    private var activeSession: AVAssetExportSession?

    public func cancel() {
        activeSession?.cancelExport()
    }

    public func export(
        probe: VideoProbeInfo,
        recipe: EnhancementRecipe,
        codec: ExportCodec,
        quality: ExportQuality,
        upscale: UpscaleTarget,
        onProgress: @escaping @Sendable (Double) -> Void
    ) async throws -> URL {
        let asset = AVURLAsset(url: probe.url)
        let outDims = EnhancementRecipeSolver.computeOutputDimensions(
            sourceWidth: probe.width,
            sourceHeight: probe.height,
            upscale: upscale
        )
        let scaleFactor: CGFloat = outDims.didUpscale
            ? CGFloat(outDims.width) / CGFloat(max(1, probe.width))
            : 1.0

        let params = recipe.params
        let composition = try await AVMutableVideoComposition.videoComposition(
            with: asset,
            applyingCIFiltersWithHandler: { request in
                let source = request.sourceImage
                let output = CIFilterPipeline.apply(
                    to: source,
                    params: params,
                    upscaleScaleFactor: scaleFactor
                )
                request.finish(with: output, context: CIFilterPipeline.sharedContext)
            }
        )

        if outDims.didUpscale {
            composition.renderSize = CGSize(width: outDims.width, height: outDims.height)
        }

        let presetName = Self.selectExportPreset(codec: codec, quality: quality)
        guard let session = AVAssetExportSession(asset: asset, presetName: presetName) else {
            throw VideoExporterError.cannotCreateSession
        }

        let baseName = probe.url.deletingPathExtension().lastPathComponent
        let fileName = "\(baseName)_LumaForge.mp4"
        let outputURL = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
        if FileManager.default.fileExists(atPath: outputURL.path) {
            try? FileManager.default.removeItem(at: outputURL)
        }

        session.outputURL = outputURL
        session.outputFileType = .mp4
        session.videoComposition = composition
        session.shouldOptimizeForNetworkUse = true

        self.activeSession = session

        let progressTask = Task {
            while !Task.isCancelled {
                let p = Double(session.progress)
                onProgress(p)
                if session.status != .waiting && session.status != .exporting {
                    break
                }
                try? await Task.sleep(nanoseconds: 120_000_000)
            }
        }

        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            session.exportAsynchronously {
                continuation.resume()
            }
        }

        progressTask.cancel()
        self.activeSession = nil

        switch session.status {
        case .completed:
            onProgress(1.0)
            return outputURL
        case .cancelled:
            throw VideoExporterError.cancelled
        case .failed:
            throw VideoExporterError.exportFailed(session.error?.localizedDescription ?? "Unknown error")
        default:
            throw VideoExporterError.exportFailed("Unexpected export status \(session.status.rawValue)")
        }
    }

    public static func saveToPhotos(videoURL: URL) async throws {
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else {
            throw VideoExporterError.photoLibraryDenied
        }
        try await PHPhotoLibrary.shared().performChanges {
            PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: videoURL)
        }
    }

    private static func selectExportPreset(codec: ExportCodec, quality: ExportQuality) -> String {
        switch (codec, quality) {
        case (.hevc, .maximum), (.hevc, .balanced):
            return AVAssetExportPresetHEVCHighestQuality
        case (.hevc, .compact):
            return AVAssetExportPresetHEVC1920x1080
        case (.h264, .maximum):
            return AVAssetExportPresetHighestQuality
        case (.h264, .balanced):
            return AVAssetExportPreset1920x1080
        case (.h264, .compact):
            return AVAssetExportPreset1280x720
        }
    }
}
