import SwiftUI

public struct EnhancementDeck: View {
    public let settings: EnhancementSettings
    public let recipe: EnhancementRecipe
    public let palette: CyberPalette
    public let onSelectPreset: (EnhancementPreset) -> Void
    public let onStrengthChange: (Double) -> Void
    public let onTogglePillar: (EnhancementPillarKey) -> Void
    public let onBiasChange: (EnhancementPillarKey, Double) -> Void

    @State private var showFineTune = false

    public init(
        settings: EnhancementSettings,
        recipe: EnhancementRecipe,
        palette: CyberPalette,
        onSelectPreset: @escaping (EnhancementPreset) -> Void,
        onStrengthChange: @escaping (Double) -> Void,
        onTogglePillar: @escaping (EnhancementPillarKey) -> Void,
        onBiasChange: @escaping (EnhancementPillarKey, Double) -> Void
    ) {
        self.settings = settings
        self.recipe = recipe
        self.palette = palette
        self.onSelectPreset = onSelectPreset
        self.onStrengthChange = onStrengthChange
        self.onTogglePillar = onTogglePillar
        self.onBiasChange = onBiasChange
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            // Look Mode Presets
            VStack(alignment: .leading, spacing: 8) {
                Text("LOOK MODE")
                    .font(.system(size: 11, weight: .bold, design: .monospaced))
                    .foregroundStyle(palette.neonCyan)

                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                    ForEach(EnhancementPreset.allCases) { preset in
                        let isSelected = settings.preset == preset
                        Button {
                            onSelectPreset(preset)
                        } label: {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(preset.label.uppercased())
                                    .font(.system(size: 11, weight: .bold, design: .monospaced))
                                    .foregroundStyle(isSelected ? palette.inkOnNeon : palette.textPrimary)
                                Text(preset.shortDesc)
                                    .font(.system(size: 10))
                                    .foregroundStyle(
                                        isSelected ? palette.inkOnNeon.opacity(0.8) : palette.textMuted
                                    )
                                    .lineLimit(2)
                                    .multilineTextAlignment(.leading)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(10)
                            .background(isSelected ? palette.neonYellow : palette.bgElevated)
                            .clipShape(ChamferShape(cut: 8))
                            .overlay(
                                ChamferShape(cut: 8)
                                    .stroke(isSelected ? palette.neonYellow : palette.borderSubtle, lineWidth: 1)
                            )
                        }
                    }
                }
            }

            // Master Strength Slider
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("ENHANCEMENT STRENGTH")
                        .font(.system(size: 11, weight: .bold, design: .monospaced))
                        .foregroundStyle(palette.neonCyan)
                    Spacer()
                    Text("\(Int(settings.strength.rounded()))%")
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                        .foregroundStyle(palette.neonYellow)
                }

                Slider(
                    value: Binding(
                        get: { settings.strength },
                        set: { onStrengthChange($0) }
                    ),
                    in: 0...100,
                    step: 1
                )
                .tint(palette.neonYellow)
            }
            .padding(12)
            .background(palette.bgSurface)
            .clipShape(ChamferShape(cut: 10))
            .overlay(
                ChamferShape(cut: 10)
                    .stroke(palette.borderSubtle, lineWidth: 1)
            )

            // Summary Headline + Badges
            VStack(alignment: .leading, spacing: 8) {
                Text(recipe.summaryHeadline)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(palette.textSecondary)

                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                    ForEach(recipe.badges) { badge in
                        HStack(spacing: 6) {
                            Circle()
                                .fill(magnitudeColor(badge.magnitude))
                                .frame(width: 7, height: 7)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(badge.label.uppercased())
                                    .font(.system(size: 9, weight: .bold, design: .monospaced))
                                    .foregroundStyle(palette.textMuted)
                                Text(badge.detail)
                                    .font(.system(size: 11, weight: .semibold))
                                    .foregroundStyle(palette.textPrimary)
                                    .lineLimit(1)
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 9)
                        .padding(.vertical, 7)
                        .background(palette.bgElevated)
                        .clipShape(ChamferShape(cut: 6))
                        .overlay(
                            ChamferShape(cut: 6)
                                .stroke(palette.borderSubtle, lineWidth: 1)
                        )
                    }
                }
            }

            // Fine-Tune Drawer
            DisclosureGroup(
                isExpanded: $showFineTune,
                content: {
                    VStack(spacing: 10) {
                        ForEach(EnhancementPillarKey.allCases, id: \.self) { pillar in
                            let enabled = settings.overrides.enabled[pillar] ?? true
                            let bias = settings.overrides.bias[pillar] ?? 0
                            VStack(spacing: 4) {
                                HStack {
                                    Toggle(isOn: Binding(
                                        get: { enabled },
                                        set: { _ in onTogglePillar(pillar) }
                                    )) {
                                        Text(pillar.displayName.uppercased())
                                            .font(.system(size: 11, weight: .bold, design: .monospaced))
                                            .foregroundStyle(enabled ? palette.textPrimary : palette.textMuted)
                                    }
                                    .tint(palette.neonCyan)
                                }
                                if enabled {
                                    HStack {
                                        Text("Bias")
                                            .font(.system(size: 10, design: .monospaced))
                                            .foregroundStyle(palette.textMuted)
                                        Slider(
                                            value: Binding(
                                                get: { bias },
                                                set: { onBiasChange(pillar, $0) }
                                            ),
                                            in: -1...1,
                                            step: 0.05
                                        )
                                        .tint(palette.neonCyan)
                                        Text(String(format: "%+.0f%%", bias * 100))
                                            .font(.system(size: 10, weight: .semibold, design: .monospaced))
                                            .foregroundStyle(palette.neonCyan)
                                            .frame(width: 44, alignment: .trailing)
                                    }
                                }
                            }
                            .padding(8)
                            .background(palette.bgElevated)
                            .clipShape(ChamferShape(cut: 6))
                        }
                    }
                    .padding(.top, 8)
                },
                label: {
                    HStack {
                        Image(systemName: "slider.horizontal.3")
                            .foregroundStyle(palette.neonCyan)
                        Text("FINE-TUNE PILLARS")
                            .font(.system(size: 11, weight: .bold, design: .monospaced))
                            .foregroundStyle(palette.textPrimary)
                    }
                }
            )
            .padding(12)
            .background(palette.bgSurface)
            .clipShape(ChamferShape(cut: 10))
            .overlay(
                ChamferShape(cut: 10)
                    .stroke(palette.borderSubtle, lineWidth: 1)
            )
        }
    }

    private func magnitudeColor(_ magnitude: ImprovementMagnitude) -> Color {
        switch magnitude {
        case .none: return palette.textMuted
        case .subtle: return palette.neonCyan
        case .moderate: return palette.neonYellow
        case .strong: return palette.neonLime
        }
    }
}
