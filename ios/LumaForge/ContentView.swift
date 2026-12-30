import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

public struct ContentView: View {
    @State private var vm = LumaForgeViewModel()
    @State private var pickedItem: PhotosPickerItem?
    @State private var showFileImporter = false

    public init() {}

    public var body: some View {
        let palette = vm.palette

        ZStack {
            CyberGridBackground(palette: palette)

            VStack(spacing: 0) {
                headerBar(palette: palette)

                if vm.isAnalyzing {
                    analyzingView(palette: palette)
                } else if let probe = vm.probe, let recipe = vm.recipe {
                    studioWorkspace(probe: probe, recipe: recipe, palette: palette)
                } else {
                    landingView(palette: palette)
                }

                mosaicFooter(palette: palette)
            }
        }
        .preferredColorScheme(vm.theme == .dark ? .dark : .light)
        .onChange(of: pickedItem) { _, newItem in
            guard let newItem else { return }
            Task {
                await vm.loadFromPhotosItem(newItem)
                pickedItem = nil
            }
        }
        .fileImporter(
            isPresented: $showFileImporter,
            allowedContentTypes: [.movie, .mpeg4Movie, .quickTimeMovie],
            allowsMultipleSelection: false
        ) { result in
            if case .success(let urls) = result, let url = urls.first {
                Task {
                    await vm.loadFromFileURL(url)
                }
            }
        }
        .sheet(isPresented: $vm.showExportSheet) {
            ExportSheetView(vm: vm)
        }
    }

    private func headerBar(palette: CyberPalette) -> some View {
        HStack(spacing: 10) {
            LumaBrandEmblem(size: 28)

            VStack(alignment: .leading, spacing: 1) {
                Text("LUMAFORGE STUDIO")
                    .font(.system(size: 13, weight: .heavy, design: .monospaced))
                    .foregroundStyle(palette.textPrimary)
                HStack(spacing: 4) {
                    Circle()
                        .fill(palette.neonLime)
                        .frame(width: 6, height: 6)
                    Text("SYS.ONLINE // IOS")
                        .font(.system(size: 9, weight: .bold, design: .monospaced))
                        .foregroundStyle(palette.neonCyan)
                }
            }

            Spacer()

            if vm.probe != nil {
                Button {
                    vm.resetVideo()
                } label: {
                    Image(systemName: "arrow.counterclockwise")
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(palette.neonPink)
                        .padding(7)
                        .background(palette.bgElevated)
                        .clipShape(ChamferShape(cut: 6))
                        .overlay(ChamferShape(cut: 6).stroke(palette.borderSubtle, lineWidth: 1))
                }
            }

            Button {
                vm.toggleTheme()
            } label: {
                Image(systemName: vm.theme == .dark ? "sun.max.fill" : "moon.fill")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(palette.neonYellow)
                    .padding(7)
                    .background(palette.bgElevated)
                    .clipShape(ChamferShape(cut: 6))
                    .overlay(ChamferShape(cut: 6).stroke(palette.borderSubtle, lineWidth: 1))
            }

            MosaicSystemsMark(size: 20)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(palette.bgSurface.opacity(0.92))
        .overlay(alignment: .bottom) {
            Rectangle()
                .fill(palette.neonCyan.opacity(0.3))
                .frame(height: 1)
        }
    }

    private func landingView(palette: CyberPalette) -> some View {
        ScrollView {
            VStack(spacing: 18) {
                // Telemetry strip
                HStack(spacing: 8) {
                    telemetryPill("CORE IMAGE", color: palette.neonCyan, palette: palette)
                    telemetryPill("6-STAGE", color: palette.neonYellow, palette: palette)
                    telemetryPill("HEVC / H.264", color: palette.neonLime, palette: palette)
                }
                .padding(.top, 8)

                // Hero Card
                VStack(spacing: 14) {
                    LumaBotMascot(palette: palette)

                    Text("SUPERCHARGE YOUR VIDEO")
                        .font(.system(size: 20, weight: .heavy, design: .monospaced))
                        .foregroundStyle(palette.textPrimary)
                        .multilineTextAlignment(.center)

                    Text("Automatic color, lighting, dehaze, clarity, and edge-sharpness enhancement powered by Mosaic Systems.")
                        .font(.system(size: 13))
                        .foregroundStyle(palette.textSecondary)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 8)

                    PhotosPicker(selection: $pickedItem, matching: .videos) {
                        HStack(spacing: 8) {
                            Image(systemName: "photo.on.rectangle.angled")
                            Text("SELECT VIDEO FROM PHOTOS")
                                .font(.system(size: 12, weight: .heavy, design: .monospaced))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(palette.neonYellow)
                        .foregroundStyle(palette.inkOnNeon)
                        .clipShape(ChamferShape(cut: 10))
                    }

                    Button {
                        showFileImporter = true
                    } label: {
                        HStack(spacing: 8) {
                            Image(systemName: "folder.fill")
                            Text("BROWSE FILES")
                                .font(.system(size: 12, weight: .bold, design: .monospaced))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(palette.bgElevated)
                        .foregroundStyle(palette.neonCyan)
                        .clipShape(ChamferShape(cut: 10))
                        .overlay(
                            ChamferShape(cut: 10)
                                .stroke(palette.neonCyan.opacity(0.6), lineWidth: 1)
                        )
                    }
                }
                .padding(18)
                .background(palette.bgSurface)
                .clipShape(ChamferShape(cut: 14))
                .overlay(
                    ChamferShape(cut: 14)
                        .stroke(palette.borderStrong, lineWidth: 1)
                )

                if let errorMessage = vm.errorMessage {
                    Text(errorMessage)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(palette.statusDanger)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(palette.statusDanger.opacity(0.14))
                        .clipShape(ChamferShape(cut: 8))
                }

                // 3 Quick-Launch Feature Cards
                VStack(spacing: 10) {
                    featureCard(
                        icon: "bolt.circle.fill",
                        title: "SUPERCHARGE ENGINE",
                        desc: "6-point levels, white balance, skin-safe vibrance & dual-radius clarity.",
                        accent: palette.neonYellow,
                        palette: palette
                    )
                    featureCard(
                        icon: "moon.stars.fill",
                        title: "LOW-LIGHT RESCUE",
                        desc: "Adaptive shadow lift and Core Image noise reduction for dark clips.",
                        accent: palette.neonCyan,
                        palette: palette
                    )
                    featureCard(
                        icon: "arrow.up.left.and.arrow.down.right",
                        title: "4K LANCZOS UPSCALE",
                        desc: "Hardware-accelerated HEVC & H.264 export up to 4K UHD.",
                        accent: palette.neonLime,
                        palette: palette
                    )
                }
            }
            .padding(16)
        }
    }

    private func analyzingView(palette: CyberPalette) -> some View {
        VStack(spacing: 16) {
            Spacer()
            ArRadarScanner(palette: palette)
            Text("ANALYZING LUMA, COLOR & NOISE...")
                .font(.system(size: 12, weight: .bold, design: .monospaced))
                .foregroundStyle(palette.neonCyan)
            Spacer()
        }
        .frame(maxWidth: .infinity)
    }

    private func studioWorkspace(
        probe: VideoProbeInfo,
        recipe: EnhancementRecipe,
        palette: CyberPalette
    ) -> some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    // File Telemetry Header
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(probe.fileName)
                                .font(.system(size: 12, weight: .bold, design: .monospaced))
                                .foregroundStyle(palette.textPrimary)
                                .lineLimit(1)
                            Text("\(probe.width)×\(probe.height) · \(String(format: "%.1fs", probe.durationSec)) · \(Int(probe.fps.rounded())) fps\(probe.isHdr ? " · HDR" : "")")
                                .font(.system(size: 10, design: .monospaced))
                                .foregroundStyle(palette.textMuted)
                        }
                        Spacer()
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(palette.bgSurface)
                    .clipShape(ChamferShape(cut: 8))
                    .overlay(ChamferShape(cut: 8).stroke(palette.borderSubtle, lineWidth: 1))

                    BeforeAfterStage(
                        original: vm.originalPreview,
                        enhanced: vm.enhancedPreview,
                        sampleTimestamps: vm.sampleImages.map { $0.timestampSec },
                        selectedIndex: vm.selectedSampleIndex,
                        palette: palette,
                        onSelectSample: { vm.selectSampleIndex($0) }
                    )

                    EnhancementDeck(
                        settings: vm.settings,
                        recipe: recipe,
                        palette: palette,
                        onSelectPreset: { vm.selectPreset($0) },
                        onStrengthChange: { vm.updateStrength($0) },
                        onTogglePillar: { vm.togglePillar($0) },
                        onBiasChange: { vm.setPillarBias($0, bias: $1) }
                    )
                }
                .padding(14)
            }

            // Sticky Export Bar
            VStack(spacing: 0) {
                Rectangle()
                    .fill(palette.borderSubtle)
                    .frame(height: 1)

                Button {
                    vm.showExportSheet = true
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "wand.and.stars")
                        Text("EXPORT ENHANCED VIDEO")
                            .font(.system(size: 13, weight: .heavy, design: .monospaced))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 13)
                    .background(palette.neonYellow)
                    .foregroundStyle(palette.inkOnNeon)
                    .clipShape(ChamferShape(cut: 10))
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(palette.bgSurface)
            }
        }
    }

    private func mosaicFooter(palette: CyberPalette) -> some View {
        HStack(spacing: 6) {
            MosaicSystemsMark(size: 16)
            Text("Engineered by Mosaic Systems · © 2026 Mosaic Systems")
                .font(.system(size: 10, weight: .medium, design: .monospaced))
                .foregroundStyle(palette.textMuted)
        }
        .frame(maxWidth: .infinity)
        .frame(height: 30)
        .background(palette.bgSurface)
        .overlay(alignment: .top) {
            Rectangle()
                .fill(palette.borderSubtle)
                .frame(height: 1)
        }
    }

    private func telemetryPill(_ text: String, color: Color, palette: CyberPalette) -> some View {
        Text(text)
            .font(.system(size: 9, weight: .bold, design: .monospaced))
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(palette.bgSurface)
            .clipShape(ChamferShape(cut: 5))
            .overlay(ChamferShape(cut: 5).stroke(color.opacity(0.45), lineWidth: 1))
    }

    private func featureCard(
        icon: String,
        title: String,
        desc: String,
        accent: Color,
        palette: CyberPalette
    ) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 20))
                .foregroundStyle(accent)
                .frame(width: 34)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.system(size: 11, weight: .bold, design: .monospaced))
                    .foregroundStyle(palette.textPrimary)
                Text(desc)
                    .font(.system(size: 11))
                    .foregroundStyle(palette.textSecondary)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(palette.bgSurface)
        .clipShape(ChamferShape(cut: 10))
        .overlay(ChamferShape(cut: 10).stroke(palette.borderSubtle, lineWidth: 1))
    }
}
