import SwiftUI

public struct CyberPalette: Sendable {
    public let bgCanvas: Color
    public let bgSurface: Color
    public let bgElevated: Color
    public let bgStage: Color
    public let borderSubtle: Color
    public let borderStrong: Color
    public let textPrimary: Color
    public let textSecondary: Color
    public let textMuted: Color
    public let inkOnNeon: Color
    public let neonYellow: Color
    public let neonLime: Color
    public let neonCyan: Color
    public let neonPink: Color
    public let neonAmber: Color
    public let statusDanger: Color

    public static let dark = CyberPalette(
        bgCanvas: Color(hex: 0x05060B),
        bgSurface: Color(hex: 0x0B0E18),
        bgElevated: Color(hex: 0x111626),
        bgStage: Color(hex: 0x04050A),
        borderSubtle: Color(hex: 0x1F2B45),
        borderStrong: Color(hex: 0x2E4066),
        textPrimary: Color(hex: 0xF3F7FF),
        textSecondary: Color(hex: 0xA9BBD8),
        textMuted: Color(hex: 0x6F84A8),
        inkOnNeon: Color(hex: 0x05060B),
        neonYellow: Color(hex: 0xFCEE0A),
        neonLime: Color(hex: 0x39FF14),
        neonCyan: Color(hex: 0x00F0FF),
        neonPink: Color(hex: 0xFF0055),
        neonAmber: Color(hex: 0xFFAE00),
        statusDanger: Color(hex: 0xFF003C)
    )

    public static let light = CyberPalette(
        bgCanvas: Color(hex: 0xEEF2FA),
        bgSurface: Color(hex: 0xFFFFFF),
        bgElevated: Color(hex: 0xE3EBF7),
        bgStage: Color(hex: 0x090C14),
        borderSubtle: Color(hex: 0xC5D3EA),
        borderStrong: Color(hex: 0x9AB2D9),
        textPrimary: Color(hex: 0x080D1A),
        textSecondary: Color(hex: 0x33435E),
        textMuted: Color(hex: 0x586D8E),
        inkOnNeon: Color(hex: 0x080D1A),
        neonYellow: Color(hex: 0xD9A400),
        neonLime: Color(hex: 0x199A00),
        neonCyan: Color(hex: 0x0082B3),
        neonPink: Color(hex: 0xD4004C),
        neonAmber: Color(hex: 0xC96F00),
        statusDanger: Color(hex: 0xCC0030)
    )
}

public extension Color {
    init(hex: UInt32, opacity: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: opacity)
    }
}

public struct ChamferShape: Shape {
    public var cut: CGFloat

    public init(cut: CGFloat = 10) {
        self.cut = cut
    }

    public func path(in rect: CGRect) -> Path {
        let c = min(cut, min(rect.width, rect.height) * 0.4)
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX - c, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY + c))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX + c, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY - c))
        path.closeSubpath()
        return path
    }
}

public struct CyberGridBackground: View {
    public let palette: CyberPalette

    public var body: some View {
        ZStack {
            palette.bgCanvas.ignoresSafeArea()
            RadialGradient(
                colors: [palette.neonCyan.opacity(0.11), .clear],
                center: .topLeading,
                startRadius: 20,
                endRadius: 360
            )
            .ignoresSafeArea()
            RadialGradient(
                colors: [palette.neonPink.opacity(0.09), .clear],
                center: .bottomTrailing,
                startRadius: 20,
                endRadius: 360
            )
            .ignoresSafeArea()
            Canvas { ctx, size in
                let step: CGFloat = 34
                var gridPath = Path()
                var x: CGFloat = 0
                while x <= size.width {
                    gridPath.move(to: CGPoint(x: x, y: 0))
                    gridPath.addLine(to: CGPoint(x: x, y: size.height))
                    x += step
                }
                var y: CGFloat = 0
                while y <= size.height {
                    gridPath.move(to: CGPoint(x: 0, y: y))
                    gridPath.addLine(to: CGPoint(x: size.width, y: y))
                    y += step
                }
                ctx.stroke(gridPath, with: .color(palette.neonCyan.opacity(0.045)), lineWidth: 0.7)
            }
            .ignoresSafeArea()
        }
    }
}
