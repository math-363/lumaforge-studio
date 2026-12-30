import Foundation

public enum EnhancementPillarKey: String, CaseIterable, Codable, Sendable {
    case lighting
    case contrast
    case color
    case clarity
    case sharpness
    case denoise

    public var displayName: String {
        switch self {
        case .lighting: return "Lighting"
        case .contrast: return "Contrast"
        case .color: return "Color"
        case .clarity: return "Clarity"
        case .sharpness: return "Sharpness"
        case .denoise: return "Denoise"
        }
    }
}

public enum EnhancementPreset: String, CaseIterable, Codable, Sendable, Identifiable {
    case supercharge
    case natural
    case cinema
    case lowlight

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .supercharge: return "Supercharge"
        case .natural: return "Natural Pro"
        case .cinema: return "Cinema HDR"
        case .lowlight: return "Low-Light Rescue"
        }
    }

    public var shortDesc: String {
        switch self {
        case .supercharge: return "Bold dehaze, pop, clarity & crisp detail"
        case .natural: return "Clean, faithful studio polish"
        case .cinema: return "Deep contrast, lush color & filmic tone"
        case .lowlight: return "Strong shadow lift, denoise & deband"
        }
    }
}

public enum UpscaleTarget: String, CaseIterable, Codable, Sendable, Identifiable {
    case original
    case p1080 = "1080p"
    case k4 = "4k"

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .original: return "Original"
        case .p1080: return "1080p HD"
        case .k4: return "4K UHD"
        }
    }
}

public enum ExportQuality: String, CaseIterable, Codable, Sendable, Identifiable {
    case compact
    case balanced
    case maximum

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .compact: return "Compact"
        case .balanced: return "Balanced"
        case .maximum: return "Maximum"
        }
    }
}

public enum ExportCodec: String, CaseIterable, Codable, Sendable, Identifiable {
    case hevc
    case h264

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .hevc: return "HEVC (H.265)"
        case .h264: return "H.264"
        }
    }
}

public enum ThemePreference: String, CaseIterable, Codable, Sendable {
    case dark
    case light
}

public struct VideoProbeInfo: Sendable, Equatable {
    public let url: URL
    public let fileName: String
    public let fileSizeBytes: Int64
    public let durationSec: Double
    public let width: Int
    public let height: Int
    public let fps: Double
    public let isHdr: Bool
    public let hasAudio: Bool

    public init(
        url: URL,
        fileName: String,
        fileSizeBytes: Int64,
        durationSec: Double,
        width: Int,
        height: Int,
        fps: Double,
        isHdr: Bool,
        hasAudio: Bool
    ) {
        self.url = url
        self.fileName = fileName
        self.fileSizeBytes = fileSizeBytes
        self.durationSec = durationSec
        self.width = width
        self.height = height
        self.fps = fps
        self.isHdr = isHdr
        self.hasAudio = hasAudio
    }
}

public struct FrameVisualMetrics: Sendable, Equatable {
    public var meanLuma: Double
    public var medianLuma: Double
    public var p02Luma: Double
    public var p05Luma: Double
    public var p95Luma: Double
    public var p98Luma: Double
    public var dynamicRange: Double
    public var lumaStdDev: Double
    public var shadowRatio: Double
    public var highlightRatio: Double
    public var meanR: Double
    public var meanG: Double
    public var meanB: Double
    public var warmCoolBias: Double
    public var greenMagentaBias: Double
    public var whiteBalanceConfidence: Double
    public var meanSaturation: Double
    public var p90Saturation: Double
    public var edgeSharpness: Double
    public var noiseLevel: Double
}

public struct VideoVisualMetrics: Sendable, Equatable {
    public var sampleCount: Int
    public var sampleTimestampsSec: [Double]
    public var isHdr: Bool
    public var meanLuma: Double
    public var medianLuma: Double
    public var p02Luma: Double
    public var p05Luma: Double
    public var p95Luma: Double
    public var p98Luma: Double
    public var dynamicRange: Double
    public var lumaStdDev: Double
    public var shadowRatio: Double
    public var highlightRatio: Double
    public var meanR: Double
    public var meanG: Double
    public var meanB: Double
    public var warmCoolBias: Double
    public var greenMagentaBias: Double
    public var whiteBalanceConfidence: Double
    public var meanSaturation: Double
    public var p90Saturation: Double
    public var edgeSharpness: Double
    public var noiseLevel: Double
}

public struct EnhancementOverrides: Sendable, Equatable {
    public var enabled: [EnhancementPillarKey: Bool]
    public var bias: [EnhancementPillarKey: Double]

    public init(
        enabled: [EnhancementPillarKey: Bool] = Dictionary(
            uniqueKeysWithValues: EnhancementPillarKey.allCases.map { ($0, true) }
        ),
        bias: [EnhancementPillarKey: Double] = [:]
    ) {
        self.enabled = enabled
        self.bias = bias
    }
}

public struct EnhancementSettings: Sendable, Equatable {
    public var strength: Double
    public var preset: EnhancementPreset
    public var overrides: EnhancementOverrides

    public init(
        strength: Double = EnhancementRecipeSolver.defaultStrength,
        preset: EnhancementPreset = EnhancementRecipeSolver.defaultPreset,
        overrides: EnhancementOverrides = EnhancementOverrides()
    ) {
        self.strength = strength
        self.preset = preset
        self.overrides = overrides
    }
}

public struct CurveControlPoints: Sendable, Equatable {
    public var xBlack: Double
    public var y22: Double
    public var y50: Double
    public var y78: Double
    public var xWhite: Double
}

public struct DenoiseParams: Sendable, Equatable {
    public var lumaSpatial: Double
    public var chromaSpatial: Double
    public var lumaTemporal: Double
    public var chromaTemporal: Double
}

public struct EqParams: Sendable, Equatable {
    public var brightness: Double
    public var contrast: Double
    public var gamma: Double
    public var saturation: Double
}

public struct ColorBalanceParams: Sendable, Equatable {
    public var rs: Double
    public var gs: Double
    public var bs: Double
    public var rm: Double
    public var gm: Double
    public var bm: Double
    public var rh: Double
    public var gh: Double
    public var bh: Double
}

public struct ComputedFilterParams: Sendable, Equatable {
    public var denoise: DenoiseParams
    public var deband: Double
    public var eq: EqParams
    public var curves: CurveControlPoints
    public var colorbalance: ColorBalanceParams
    public var vibrance: Double
    public var clarity: Double
    public var microDetail: Double
    public var sharpness: Double

    public static var identity: ComputedFilterParams {
        ComputedFilterParams(
            denoise: DenoiseParams(lumaSpatial: 0, chromaSpatial: 0, lumaTemporal: 0, chromaTemporal: 0),
            deband: 0,
            eq: EqParams(brightness: 0, contrast: 1, gamma: 1, saturation: 1),
            curves: CurveControlPoints(xBlack: 0, y22: 0.22, y50: 0.5, y78: 0.78, xWhite: 1),
            colorbalance: ColorBalanceParams(rs: 0, gs: 0, bs: 0, rm: 0, gm: 0, bm: 0, rh: 0, gh: 0, bh: 0),
            vibrance: 0,
            clarity: 0,
            microDetail: 0,
            sharpness: 0
        )
    }
}

public enum ImprovementMagnitude: String, Sendable, Equatable {
    case none
    case subtle
    case moderate
    case strong
}

public struct ImprovementBadge: Identifiable, Sendable, Equatable {
    public var id: EnhancementPillarKey { pillar }
    public let pillar: EnhancementPillarKey
    public let label: String
    public let detail: String
    public let magnitude: ImprovementMagnitude
}

public struct EnhancementRecipe: Sendable, Equatable {
    public let settings: EnhancementSettings
    public let params: ComputedFilterParams
    public let badges: [ImprovementBadge]
    public let summaryHeadline: String
}

public struct OutputDimensions: Sendable, Equatable {
    public let width: Int
    public let height: Int
    public let didUpscale: Bool
}
