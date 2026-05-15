import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

enum DeskDesign {
    static let cornerRadius: CGFloat = 22
    static let compactCornerRadius: CGFloat = 16
    static let contentPadding: CGFloat = 18
    static let spacing: CGFloat = 16

    static let teal = Color(red: 0.10, green: 0.78, blue: 0.70)
    static let mint = Color(red: 0.38, green: 0.92, blue: 0.66)
    static let amber = Color(red: 1.00, green: 0.66, blue: 0.25)
    static let coral = Color(red: 1.00, green: 0.36, blue: 0.42)
    static let violet = Color(red: 0.50, green: 0.43, blue: 1.00)
    static let ink = Color(red: 0.05, green: 0.06, blue: 0.08)
}

enum Haptics {
    @MainActor
    static func success() {
        #if canImport(UIKit)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        #endif
    }

    @MainActor
    static func error() {
        #if canImport(UIKit)
        UINotificationFeedbackGenerator().notificationOccurred(.error)
        #endif
    }

    @MainActor
    static func light() {
        #if canImport(UIKit)
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        #endif
    }
}

struct LoadingOverlay: View {
    var label: String = "Loading"

    var body: some View {
        VStack(spacing: 12) {
            ProgressView()
            Text(label).font(.footnote).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(.background.opacity(0.35))
        .accessibilityElement(children: .combine)
    }
}

struct ErrorBanner: View {
    var message: String

    var body: some View {
        Label(message, systemImage: "exclamationmark.triangle.fill")
            .font(.footnote)
            .foregroundStyle(.red)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.red.opacity(0.08), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .accessibilityElement(children: .combine)
    }
}

struct MetricCard: View {
    var title: String
    var value: String
    var systemImage: String
    var caption: String? = nil
    var tint: Color = DeskDesign.teal

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Image(systemName: systemImage)
                .font(.title3.weight(.semibold))
                .foregroundStyle(tint)
                .frame(width: 30, height: 30, alignment: .leading)
            Text(value)
                .font(.title3.weight(.semibold).monospacedDigit())
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
            if let caption, !caption.isEmpty {
                Text(caption)
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
                    .lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: 18, interactive: false, tint: tint.opacity(0.16))
        .accessibilityElement(children: .combine)
    }
}

struct SignalCard: View {
    var title: String
    var message: String
    var systemImage: String
    var actionTitle: String? = nil
    var tint: Color = DeskDesign.teal
    var action: (() -> Void)? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(title, systemImage: systemImage)
                .font(.headline)
                .foregroundStyle(tint)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(.bordered)
                    .controlSize(.small)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: 18, interactive: action != nil, tint: tint.opacity(0.12))
        .accessibilityElement(children: .combine)
    }
}

struct SectionHeader: View {
    var title: String
    var subtitle: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.headline)
            if let subtitle { Text(subtitle).font(.subheadline).foregroundStyle(.secondary) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct EmptyPanel: View {
    var title: String
    var subtitle: String
    var systemImage: String

    var body: some View {
        ContentUnavailableView(title, systemImage: systemImage, description: Text(subtitle))
            .padding(.vertical, 24)
            .frame(maxWidth: .infinity)
            .adaptiveGlassCard(cornerRadius: 18, interactive: false, tint: DeskDesign.violet.opacity(0.08))
    }
}

struct StatusPill: View {
    var title: String
    var systemImage: String
    var tint: Color = DeskDesign.teal

    var body: some View {
        Label(title, systemImage: systemImage)
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .adaptiveGlass(cornerRadius: 14, interactive: false, tint: tint.opacity(0.18))
            .accessibilityElement(children: .combine)
    }
}

struct PrimaryActionButton: View {
    var title: String
    var systemImage: String
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .font(.headline)
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)
    }
}

struct DeskScreenBackground: View {
    var body: some View {
        LinearGradient(
            colors: [
                Color(.systemBackground),
                DeskDesign.teal.opacity(0.12),
                DeskDesign.amber.opacity(0.08),
                DeskDesign.violet.opacity(0.08),
                Color(.secondarySystemBackground)
            ],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
        .ignoresSafeArea()
    }
}

struct SyncStatusPill: View {
    var sync: SyncSnapshot

    var body: some View {
        Menu {
            if sync.sections.isEmpty {
                Text("Waiting for first sync")
            } else {
                ForEach(sync.sections) { section in
                    Label(section.title, systemImage: icon(for: section.status))
                    if let message = section.message, !message.isEmpty {
                        Text(message)
                    }
                }
            }
        } label: {
            Label(sync.summary, systemImage: syncIcon)
                .font(.caption.weight(.medium))
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .adaptiveGlass(cornerRadius: 16, interactive: true, tint: syncTint.opacity(0.14))
        }
        .accessibilityLabel("Sync status: \(sync.summary)")
    }

    private var syncTint: Color {
        if sync.hasFailures { return DeskDesign.coral }
        if sync.hasCachedData { return DeskDesign.amber }
        return DeskDesign.teal
    }

    private var syncIcon: String {
        if sync.hasFailures { return "exclamationmark.triangle" }
        if sync.hasCachedData { return "wifi.slash" }
        return "checkmark.icloud"
    }

    private func icon(for status: SyncSectionState.Status) -> String {
        switch status {
        case .live: return "checkmark.circle"
        case .cached: return "archivebox"
        case .failed: return "exclamationmark.triangle"
        case .waiting: return "clock"
        }
    }
}

struct QuickActionButton: View {
    var title: String
    var systemImage: String
    var tint: Color = DeskDesign.teal
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .font(.subheadline.weight(.semibold))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
        }
        .buttonStyle(.plain)
        .adaptiveGlassCard(cornerRadius: 16, interactive: true, tint: tint.opacity(0.14))
    }
}

extension View {
    @ViewBuilder
    func adaptiveGlassCard(cornerRadius: CGFloat = 20, interactive: Bool = false, tint: Color? = nil) -> some View {
        self
            .padding()
            .adaptiveGlass(cornerRadius: cornerRadius, interactive: interactive, tint: tint)
    }

    @ViewBuilder
    func adaptiveGlass(cornerRadius: CGFloat, interactive: Bool, tint: Color? = nil) -> some View {
        if #available(iOS 26.0, *) {
            if let tint {
                if interactive {
                    self.glassEffect(.regular.tint(tint).interactive(), in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
                } else {
                    self.glassEffect(.regular.tint(tint), in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
                }
            } else {
                self.glassEffect(.regular.interactive(interactive), in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            }
        } else {
            self
                .background {
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .fill(tint ?? Color.clear)
                }
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
        }
    }

    func taskErrorAlert(message: Binding<String?>) -> some View {
        alert("Something went wrong", isPresented: Binding(get: { message.wrappedValue != nil }, set: { if !$0 { message.wrappedValue = nil } })) {
            Button("OK", role: .cancel) { message.wrappedValue = nil }
        } message: {
            Text(message.wrappedValue ?? "")
        }
    }
}
