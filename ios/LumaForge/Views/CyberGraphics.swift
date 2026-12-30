import SwiftUI

/// Placeholder Mosaic Systems nested-hexagon emblem (64x64 coordinate space)
/// Outer flat-top hexagon, 6 surrounding tiles, and central #FCEE0A yellow tile.
public struct MosaicSystemsMark: View {
    public var size: CGFloat = 18

    public init(size: CGFloat = 18) {
        self.size = size
    }

    public var body: some View {
        Canvas { ctx, canvasSize in
            let s = min(canvasSize.width, canvasSize.height) / 64.0
            func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
                CGPoint(x: x * s, y: y * s)
            }
            func hexPath(_ coords: [(CGFloat, CGFloat)]) -> Path {
                var p = Path()
                guard let first = coords.first else { return p }
                p.move(to: pt(first.0, first.1))
                for c in coords.dropFirst() {
                    p.addLine(to: pt(c.0, c.1))
                }
                p.closeSubpath()
                return p
            }

            let outer = hexPath([
                (61.50, 32.00), (46.75, 57.55), (17.25, 57.55),
                (2.50, 32.00), (17.25, 6.45), (46.75, 6.45),
            ])
            ctx.fill(outer, with: .color(Color(hex: 0x05060B)))
            ctx.stroke(outer, with: .color(Color(hex: 0x00F0FF)), lineWidth: 2.4 * s)

            let tiles: [([(CGFloat, CGFloat)], UInt32)] = [
                ([(47.80, 24.00), (54.73, 28.00), (54.73, 36.00), (47.80, 40.00), (40.87, 36.00), (40.87, 28.00)], 0x162138),
                ([(39.90, 37.68), (46.83, 41.68), (46.83, 49.68), (39.90, 53.68), (32.97, 49.68), (32.97, 41.68)], 0x111A2E),
                ([(24.10, 37.68), (31.03, 41.68), (31.03, 49.68), (24.10, 53.68), (17.17, 49.68), (17.17, 41.68)], 0x162138),
                ([(16.20, 24.00), (23.13, 28.00), (23.13, 36.00), (16.20, 40.00), (9.27, 36.00), (9.27, 28.00)], 0x111A2E),
                ([(24.10, 10.32), (31.03, 14.32), (31.03, 22.32), (24.10, 26.32), (17.17, 22.32), (17.17, 14.32)], 0x162138),
                ([(39.90, 10.32), (46.83, 14.32), (46.83, 22.32), (39.90, 26.32), (32.97, 22.32), (32.97, 14.32)], 0x111A2E),
            ]

            for (coords, fillHex) in tiles {
                let p = hexPath(coords)
                ctx.fill(p, with: .color(Color(hex: fillHex)))
                ctx.stroke(p, with: .color(Color(hex: 0x00F0FF).opacity(0.65)), lineWidth: 1.4 * s)
            }

            let centerTile = hexPath([
                (32.00, 24.00), (38.93, 28.00), (38.93, 36.00),
                (32.00, 40.00), (25.07, 36.00), (25.07, 28.00),
            ])
            ctx.fill(centerTile, with: .color(Color(hex: 0xFCEE0A)))
            ctx.stroke(centerTile, with: .color(Color(hex: 0xFFF44F)), lineWidth: 1.4 * s)
        }
        .frame(width: size, height: size)
    }
}

public struct LumaBrandEmblem: View {
    public var size: CGFloat = 28

    public init(size: CGFloat = 28) {
        self.size = size
    }

    public var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.22, style: .continuous)
                .fill(Color(hex: 0x0B0E18))
                .overlay(
                    RoundedRectangle(cornerRadius: size * 0.22, style: .continuous)
                        .stroke(Color(hex: 0x00F0FF), lineWidth: 1.5)
                )
            Image(systemName: "camera.aperture")
                .font(.system(size: size * 0.56, weight: .bold))
                .foregroundStyle(
                    LinearGradient(
                        colors: [Color(hex: 0xFCEE0A), Color(hex: 0x00F0FF)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
        }
        .frame(width: size, height: size)
        .shadow(color: Color(hex: 0x00F0FF).opacity(0.35), radius: 6)
    }
}

public struct LumaBotMascot: View {
    public let palette: CyberPalette
    @State private var pulse = false

    public init(palette: CyberPalette) {
        self.palette = palette
    }

    public var body: some View {
        ZStack {
            Circle()
                .stroke(palette.neonCyan.opacity(pulse ? 0.45 : 0.15), lineWidth: 1.5)
                .frame(width: 84, height: 84)
                .scaleEffect(pulse ? 1.08 : 0.96)

            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(palette.bgElevated)
                .frame(width: 64, height: 52)
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(palette.neonCyan, lineWidth: 1.6)
                )

            HStack(spacing: 12) {
                Circle()
                    .fill(palette.neonYellow)
                    .frame(width: 9, height: 9)
                    .shadow(color: palette.neonYellow.opacity(0.8), radius: 4)
                Circle()
                    .fill(palette.neonCyan)
                    .frame(width: 9, height: 9)
                    .shadow(color: palette.neonCyan.opacity(0.8), radius: 4)
            }
            .offset(y: -3)

            Rectangle()
                .fill(palette.neonLime)
                .frame(width: 22, height: 2.5)
                .offset(y: 12)
        }
        .onAppear {
            withAnimation(.easeInOut(duration: 1.8).repeatForever(autoreverses: true)) {
                pulse = true
            }
        }
    }
}

public struct ArCornerReticles: View {
    public let color: Color

    public init(color: Color = Color(hex: 0x00F0FF)) {
        self.color = color
    }

    public var body: some View {
        GeometryReader { geo in
            let len: CGFloat = 14
            let w = geo.size.width
            let h = geo.size.height
            Path { p in
                // Top-left
                p.move(to: CGPoint(x: 0, y: len))
                p.addLine(to: .zero)
                p.addLine(to: CGPoint(x: len, y: 0))
                // Top-right
                p.move(to: CGPoint(x: w - len, y: 0))
                p.addLine(to: CGPoint(x: w, y: 0))
                p.addLine(to: CGPoint(x: w, y: len))
                // Bottom-left
                p.move(to: CGPoint(x: 0, y: h - len))
                p.addLine(to: CGPoint(x: 0, y: h))
                p.addLine(to: CGPoint(x: len, y: h))
                // Bottom-right
                p.move(to: CGPoint(x: w - len, y: h))
                p.addLine(to: CGPoint(x: w, y: h))
                p.addLine(to: CGPoint(x: w, y: h - len))
            }
            .stroke(color.opacity(0.8), lineWidth: 1.8)
        }
        .allowsHitTesting(false)
    }
}

public struct ArRadarScanner: View {
    public let palette: CyberPalette
    @State private var angle: Double = 0

    public init(palette: CyberPalette) {
        self.palette = palette
    }

    public var body: some View {
        ZStack {
            Circle()
                .stroke(palette.neonCyan.opacity(0.25), lineWidth: 1.5)
            Circle()
                .stroke(palette.neonCyan.opacity(0.15), lineWidth: 1)
                .scaleEffect(0.65)
            Circle()
                .fill(
                    AngularGradient(
                        colors: [palette.neonCyan.opacity(0.55), .clear],
                        center: .center
                    )
                )
                .rotationEffect(.degrees(angle))
            Circle()
                .fill(palette.neonYellow)
                .frame(width: 6, height: 6)
        }
        .frame(width: 56, height: 56)
        .onAppear {
            withAnimation(.linear(duration: 1.6).repeatForever(autoreverses: false)) {
                angle = 360
            }
        }
    }
}
