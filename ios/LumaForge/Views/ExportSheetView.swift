import SwiftUI

public struct ExportSheetView: View {
    @Bindable var vm: LumaForgeViewModel
    @Environment(\.dismiss) private var dismiss
    @State private var showShareSheet = false

    public init(vm: LumaForgeViewModel) {
        self.vm = vm
    }

    public var body: some View {
        let palette = vm.palette
        NavigationStack {
            ZStack {
                CyberGridBackground(palette: palette)

                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if vm.isExporting {
                            exportProgressCard(palette: palette)
                        } else if let exportedURL = vm.exportedURL {
                            exportCompleteCard(url: exportedURL, palette: palette)
                        } else {
                            exportOptionsForm(palette: palette)
                        }

                        if let err = vm.exportError {
                            Text(err)
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(palette.statusDanger)
                                .padding(10)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(palette.statusDanger.opacity(0.15))
                                .clipShape(ChamferShape(cut: 8))
                        }
                    }
                    .padding(16)
                }
            }
            .navigationTitle("EXPORT ENHANCED VIDEO")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Close") {
                        dismiss()
                    }
                    .foregroundStyle(palette.neonCyan)
                }
            }
            .sheet(isPresented: $showShareSheet) {
                if let url = vm.exportedURL {
                    ActivityShareSheet(activityItems: [url])
                }
            }
        }
    }

    private func exportOptionsForm(palette: CyberPalette) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            optionSection(title: "UPSCALE TARGET", palette: palette) {
                Picker("Upscale", selection: $vm.exportUpscale) {
                    ForEach(UpscaleTarget.allCases) { target in
                        Text(target.label).tag(target)
                    }
                }
                .pickerStyle(.segmented)
            }

            optionSection(title: "VIDEO CODEC", palette: palette) {
                Picker("Codec", selection: $vm.exportCodec) {
                    ForEach(ExportCodec.allCases) { codec in
                        Text(codec.label).tag(codec)
                    }
                }
                .pickerStyle(.segmented)
            }

            optionSection(title: "QUALITY PROFILE", palette: palette) {
                Picker("Quality", selection: $vm.exportQuality) {
                    ForEach(ExportQuality.allCases) { q in
                        Text(q.label).tag(q)
                    }
                }
                .pickerStyle(.segmented)
            }

            Button {
                Task {
                    await vm.startExport()
                }
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "bolt.fill")
                    Text("START HARDWARE RENDER")
                        .font(.system(size: 13, weight: .heavy, design: .monospaced))
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(palette.neonYellow)
                .foregroundStyle(palette.inkOnNeon)
                .clipShape(ChamferShape(cut: 10))
            }
            .padding(.top, 6)
        }
    }

    private func exportProgressCard(palette: CyberPalette) -> some View {
        VStack(spacing: 16) {
            ArRadarScanner(palette: palette)

            Text("RENDERING CORE IMAGE PIPELINE...")
                .font(.system(size: 12, weight: .bold, design: .monospaced))
                .foregroundStyle(palette.neonCyan)

            ProgressView(value: vm.exportProgress)
                .tint(palette.neonYellow)

            Text("\(Int((vm.exportProgress * 100).rounded()))%")
                .font(.system(size: 20, weight: .heavy, design: .monospaced))
                .foregroundStyle(palette.neonYellow)

            Button {
                Task { await vm.cancelExport() }
            } label: {
                Text("ABORT RENDER")
                    .font(.system(size: 12, weight: .bold, design: .monospaced))
                    .foregroundStyle(palette.statusDanger)
                    .padding(.horizontal, 18)
                    .padding(.vertical, 10)
                    .overlay(
                        ChamferShape(cut: 8)
                            .stroke(palette.statusDanger, lineWidth: 1)
                    )
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .background(palette.bgSurface)
        .clipShape(ChamferShape(cut: 12))
        .overlay(
            ChamferShape(cut: 12)
                .stroke(palette.borderStrong, lineWidth: 1)
        )
    }

    private func exportCompleteCard(url: URL, palette: CyberPalette) -> some View {
        VStack(spacing: 14) {
            Image(systemName: "checkmark.seal.fill")
                .font(.system(size: 40))
                .foregroundStyle(palette.neonLime)

            Text("ENHANCEMENT COMPLETE")
                .font(.system(size: 14, weight: .heavy, design: .monospaced))
                .foregroundStyle(palette.neonLime)

            Text(url.lastPathComponent)
                .font(.system(size: 12, design: .monospaced))
                .foregroundStyle(palette.textSecondary)

            Button {
                Task { await vm.saveExportToPhotos() }
            } label: {
                HStack {
                    Image(systemName: vm.savedToPhotos ? "checkmark" : "photo.on.rectangle")
                    Text(vm.savedToPhotos ? "SAVED TO PHOTOS" : "SAVE TO PHOTOS")
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(vm.savedToPhotos ? palette.neonLime : palette.neonYellow)
                .foregroundStyle(palette.inkOnNeon)
                .clipShape(ChamferShape(cut: 8))
            }
            .disabled(vm.savedToPhotos)

            Button {
                showShareSheet = true
            } label: {
                HStack {
                    Image(systemName: "square.and.arrow.up")
                    Text("SHARE / SAVE TO FILES")
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(palette.bgElevated)
                .foregroundStyle(palette.neonCyan)
                .clipShape(ChamferShape(cut: 8))
                .overlay(
                    ChamferShape(cut: 8)
                        .stroke(palette.neonCyan, lineWidth: 1)
                )
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity)
        .background(palette.bgSurface)
        .clipShape(ChamferShape(cut: 12))
        .overlay(
            ChamferShape(cut: 12)
                .stroke(palette.neonLime.opacity(0.6), lineWidth: 1)
        )
    }

    private func optionSection<Content: View>(
        title: String,
        palette: CyberPalette,
        @ViewBuilder content: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.system(size: 11, weight: .bold, design: .monospaced))
                .foregroundStyle(palette.neonCyan)
            content()
        }
        .padding(12)
        .background(palette.bgSurface)
        .clipShape(ChamferShape(cut: 10))
        .overlay(
            ChamferShape(cut: 10)
                .stroke(palette.borderSubtle, lineWidth: 1)
        )
    }
}

private struct ActivityShareSheet: UIViewControllerRepresentable {
    let activityItems: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
