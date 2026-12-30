import AVFoundation
import Foundation
import Observation
import PhotosUI
import SwiftUI
import UIKit
import UniformTypeIdentifiers

@MainActor
@Observable
public final class LumaForgeViewModel {
    public var theme: ThemePreference = .dark
    public var isAnalyzing = false
    public var errorMessage: String?

    public var probe: VideoProbeInfo?
    public var metrics: VideoVisualMetrics?
    public var settings: EnhancementSettings = EnhancementSettings()
    public var recipe: EnhancementRecipe?

    public var sampleImages: [(timestampSec: Double, image: CGImage)] = []
    public var selectedSampleIndex: Int = 0
    public var originalPreview: UIImage?
    public var enhancedPreview: UIImage?

    // Export state
    public var showExportSheet = false
    public var exportUpscale: UpscaleTarget = .original
    public var exportCodec: ExportCodec = .hevc
    public var exportQuality: ExportQuality = .balanced
    public var isExporting = false
    public var exportProgress: Double = 0
    public var exportedURL: URL?
    public var exportError: String?
    public var savedToPhotos = false

    private let exporter = VideoExporter()

    public var palette: CyberPalette {
        theme == .dark ? .dark : .light
    }

    public init() {}

    public func toggleTheme() {
        theme = theme == .dark ? .light : .dark
    }

    public func loadFromPhotosItem(_ item: PhotosPickerItem) async {
        isAnalyzing = true
        errorMessage = nil
        do {
            guard let movie = try await item.loadTransferable(type: PickedVideoFile.self) else {
                throw FrameAnalyzerError.unreadableVideo
            }
            await analyzeVideo(at: movie.url)
        } catch {
            isAnalyzing = false
            errorMessage = error.localizedDescription
        }
    }

    public func loadFromFileURL(_ url: URL) async {
        isAnalyzing = true
        errorMessage = nil
        let didStartAccessing = url.startAccessingSecurityScopedResource()
        defer {
            if didStartAccessing {
                url.stopAccessingSecurityScopedResource()
            }
        }

        do {
            let tempURL = FileManager.default.temporaryDirectory
                .appendingPathComponent(UUID().uuidString + "_" + url.lastPathComponent)
            if FileManager.default.fileExists(atPath: tempURL.path) {
                try FileManager.default.removeItem(at: tempURL)
            }
            try FileManager.default.copyItem(at: url, to: tempURL)
            await analyzeVideo(at: tempURL)
        } catch {
            isAnalyzing = false
            errorMessage = error.localizedDescription
        }
    }

    public func analyzeVideo(at url: URL) async {
        isAnalyzing = true
        errorMessage = nil
        exportedURL = nil
        savedToPhotos = false

        do {
            let output = try await FrameAnalyzer.analyze(videoURL: url)
            self.probe = output.probe
            self.metrics = output.metrics
            self.sampleImages = output.sampleImages
            self.selectedSampleIndex = min(output.sampleImages.count / 2, max(0, output.sampleImages.count - 1))
            self.settings = EnhancementSettings()
            recomputeRecipeAndPreview()
            isAnalyzing = false
        } catch {
            isAnalyzing = false
            errorMessage = error.localizedDescription
        }
    }

    public func selectPreset(_ preset: EnhancementPreset) {
        settings.preset = preset
        recomputeRecipeAndPreview()
    }

    public func updateStrength(_ strength: Double) {
        settings.strength = strength
        recomputeRecipeAndPreview()
    }

    public func togglePillar(_ pillar: EnhancementPillarKey) {
        let current = settings.overrides.enabled[pillar] ?? true
        settings.overrides.enabled[pillar] = !current
        recomputeRecipeAndPreview()
    }

    public func setPillarBias(_ pillar: EnhancementPillarKey, bias: Double) {
        settings.overrides.bias[pillar] = bias
        recomputeRecipeAndPreview()
    }

    public func selectSampleIndex(_ index: Int) {
        guard sampleImages.indices.contains(index) else { return }
        selectedSampleIndex = index
        renderCurrentPreview()
    }

    public func resetVideo() {
        probe = nil
        metrics = nil
        recipe = nil
        sampleImages = []
        originalPreview = nil
        enhancedPreview = nil
        exportedURL = nil
        exportError = nil
        savedToPhotos = false
    }

    private func recomputeRecipeAndPreview() {
        guard let metrics else { return }
        recipe = EnhancementRecipeSolver.solve(metrics: metrics, settings: settings)
        renderCurrentPreview()
    }

    private func renderCurrentPreview() {
        guard sampleImages.indices.contains(selectedSampleIndex), let recipe else { return }
        let cgImage = sampleImages[selectedSampleIndex].image
        originalPreview = UIImage(cgImage: cgImage)
        enhancedPreview = CIFilterPipeline.renderPreviewUIImage(from: cgImage, params: recipe.params)
    }

    public func startExport() async {
        guard let probe, let recipe else { return }
        isExporting = true
        exportProgress = 0
        exportError = nil
        exportedURL = nil
        savedToPhotos = false

        do {
            let url = try await exporter.export(
                probe: probe,
                recipe: recipe,
                codec: exportCodec,
                quality: exportQuality,
                upscale: exportUpscale
            ) { [weak self] progress in
                Task { @MainActor in
                    self?.exportProgress = progress
                }
            }
            self.exportedURL = url
            self.isExporting = false
        } catch {
            self.exportError = error.localizedDescription
            self.isExporting = false
        }
    }

    public func cancelExport() async {
        await exporter.cancel()
        isExporting = false
    }

    public func saveExportToPhotos() async {
        guard let exportedURL else { return }
        do {
            try await VideoExporter.saveToPhotos(videoURL: exportedURL)
            savedToPhotos = true
        } catch {
            exportError = error.localizedDescription
        }
    }
}

public struct PickedVideoFile: Transferable {
    public let url: URL

    public static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(contentType: .movie) { movie in
            SentTransferredFile(movie.url)
        } importing: { received in
            let copyURL = FileManager.default.temporaryDirectory
                .appendingPathComponent(UUID().uuidString + "_" + received.file.lastPathComponent)
            if FileManager.default.fileExists(atPath: copyURL.path) {
                try FileManager.default.removeItem(at: copyURL)
            }
            try FileManager.default.copyItem(at: received.file, to: copyURL)
            return Self(url: copyURL)
        }
    }
}
