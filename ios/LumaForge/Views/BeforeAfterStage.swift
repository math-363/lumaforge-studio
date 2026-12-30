import SwiftUI

public struct BeforeAfterStage: View {
    public let original: UIImage?
    public let enhanced: UIImage?
    public let sampleTimestamps: [Double]
    public let selectedIndex: Int
    public let palette: CyberPalette
    public let onSelectSample: (Int) -> Void

    @State private var splitRatio: CGFloat = 0.5

    public init(
        original: UIImage?,
        enhanced: UIImage?,
        sampleTimestamps: [Double],
        selectedIndex: Int,
        palette: CyberPalette,
        onSelectSample: @escaping (Int) -> Void
    ) {
        self.original = original
        self.enhanced = enhanced
        self.sampleTimestamps = sampleTimestamps
        self.selectedIndex = selectedIndex
        self.palette = palette
        self.onSelectSample = onSelectSample
    }

    public var body: some View {
        VStack(spacing: 10) {
            ZStack {
                palette.bgStage

                if let original, let enhanced {
                    GeometryReader { geo in
                        let w = geo.size.width
                        let h = geo.size.height
                        let splitX = max(12, min(w - 12, w * splitRatio))

                        ZStack {
                            Image(uiImage: enhanced)
                                .resizable()
                                .aspectRatio(contentMode: .fit)
                                .frame(width: w, height: h)

                            Image(uiImage: original)
                                .resizable()
                                .aspectRatio(contentMode: .fit)
                                .frame(width: w, height: h)
                                .mask(
                                    HStack(spacing: 0) {
                                        Rectangle().frame(width: splitX)
                                        Spacer(minLength: 0)
                                    }
                                )

                            // Split divider line & handle
                            Rectangle()
                                .fill(palette.neonCyan)
                                .frame(width: 2, height: h)
                                .position(x: splitX, y: h / 2)
                                .shadow(color: palette.neonCyan.opacity(0.8), radius: 6)

                            Circle()
                                .fill(palette.bgCanvas)
                                .frame(width: 28, height: 28)
                                .overlay(
                                    Circle().stroke(palette.neonYellow, lineWidth: 2)
                                )
                                .overlay(
                                    Image(systemName: "chevron.left.chevron.right")
                                        .font(.system(size: 10, weight: .bold))
                                        .foregroundStyle(palette.neonYellow)
                                )
                                .position(x: splitX, y: h / 2)
                        }
                        .contentShape(Rectangle())
                        .gesture(
                            DragGesture(minimumDistance: 0)
                                .onChanged { value in
                                    splitRatio = max(0.05, min(0.95, value.location.x / max(1, w)))
                                }
                        )
                    }
                } else {
                    ProgressView()
                        .tint(palette.neonCyan)
                }

                // HUD Corner Tags
                VStack {
                    HStack {
                        hudTag("ORIGINAL", color: palette.textSecondary)
                        Spacer()
                        hudTag("ENHANCED", color: palette.neonLime)
                    }
                    Spacer()
                }
                .padding(10)

                ArCornerReticles(color: palette.neonCyan)
                    .padding(4)
            }
            .frame(height: 240)
            .clipShape(ChamferShape(cut: 12))
            .overlay(
                ChamferShape(cut: 12)
                    .stroke(palette.borderStrong, lineWidth: 1)
            )

            if sampleTimestamps.count > 1 {
                HStack(spacing: 6) {
                    Text("FRAME")
                        .font(.system(size: 10, weight: .bold, design: .monospaced))
                        .foregroundStyle(palette.textMuted)

                    ForEach(Array(sampleTimestamps.enumerated()), id: \.offset) { idx, ts in
                        Button {
                            onSelectSample(idx)
                        } label: {
                            Text(String(format: "%.1fs", ts))
                                .font(.system(size: 11, weight: .semibold, design: .monospaced))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(
                                    idx == selectedIndex
                                        ? palette.neonCyan.opacity(0.2)
                                        : palette.bgElevated
                                )
                                .foregroundStyle(
                                    idx == selectedIndex ? palette.neonCyan : palette.textSecondary
                                )
                                .clipShape(ChamferShape(cut: 5))
                                .overlay(
                                    ChamferShape(cut: 5)
                                        .stroke(
                                            idx == selectedIndex ? palette.neonCyan : palette.borderSubtle,
                                            lineWidth: 1
                                        )
                                )
                        }
                    }
                    Spacer()
                }
            }
        }
    }

    private func hudTag(_ text: String, color: Color) -> some View {
        Text(text)
            .font(.system(size: 9, weight: .bold, design: .monospaced))
            .foregroundStyle(color)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(Color(hex: 0x05060B).opacity(0.78))
            .clipShape(ChamferShape(cut: 4))
            .overlay(
                ChamferShape(cut: 4)
                    .stroke(color.opacity(0.5), lineWidth: 1)
            )
    }
}
