import SwiftUI

struct ConnectionSetupView: View {
    @EnvironmentObject private var workspace: WorkspaceStore
    @EnvironmentObject private var configuration: AppConfiguration

    @State private var baseURL = ""
    @State private var allowLocalNetworkHTTP = true
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ZStack {
                DeskScreenBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        VStack(alignment: .leading, spacing: 10) {
                            StatusPill(title: "Local Command Center", systemImage: "command", tint: DeskDesign.teal)
                            Text("YeneDesk Native")
                                .font(.largeTitle.weight(.bold))
                            Text("Connect to your local YeneDesk backend and open the daily operations dashboard. No login or session setup is required for this development companion.")
                                .font(.body)
                                .foregroundStyle(.secondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.accent.opacity(0.08))

                        VStack(alignment: .leading, spacing: 16) {
                            Text("Backend Server")
                                .font(.headline)
                            TextField("http://100.121.127.46:3010", text: $baseURL)
                                .textInputAutocapitalization(.never)
                                .keyboardType(.URL)
                                .autocorrectionDisabled()
                                .textFieldStyle(.roundedBorder)
                                .accessibilityLabel("Backend URL")
                            Toggle("Allow local network HTTP", isOn: $allowLocalNetworkHTTP)
                            Text(connectionHint)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.secondaryAccent.opacity(0.06))

                        VStack(alignment: .leading, spacing: 10) {
                            StatusPill(title: statusTitle, systemImage: statusIcon, tint: statusTint)
                            if let checkedAt = workspace.backendStatus.checkedAt {
                                Text("Checked \(checkedAt.formatted(.dateTime.hour().minute().second()))")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Text(workspace.backendStatus.message)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: statusTint.opacity(0.06))

                        if let setupError = workspace.errorMessage ?? errorMessage {
                            ErrorBanner(message: setupError)
                        }

                        Button {
                            Task { await submit() }
                        } label: {
                            HStack {
                                Spacer()
                                if isSubmitting {
                                    ProgressView()
                                } else {
                                    Label("Open Command Center", systemImage: "arrow.right.circle.fill")
                                        .font(.headline)
                                }
                                Spacer()
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                        .disabled(isSubmitting || baseURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    .padding()
                    .frame(maxWidth: 560)
                    .frame(maxWidth: .infinity)
                }
            }
            .navigationTitle("Connect")
            .navigationBarTitleDisplayMode(.inline)
            .tint(DeskDesign.teal)
            .onAppear {
                baseURL = configuration.baseURLString
                allowLocalNetworkHTTP = configuration.allowLocalNetworkHTTP
            }
        }
    }

    private var connectionHint: String {
        configuration.validateBaseURL(baseURL, allowLocalNetworkHTTPOverride: allowLocalNetworkHTTP)
    }

    private var statusTitle: String {
        switch workspace.backendStatus.state {
        case .unknown: return "Not Checked"
        case .checking: return "Checking"
        case .connected: return "Connected"
        case .warning: return "Connected with Warnings"
        case .unavailable: return "Offline"
        }
    }

    private var statusIcon: String {
        switch workspace.backendStatus.state {
        case .unknown: return "questionmark.circle"
        case .checking: return "arrow.clockwise"
        case .connected: return "checkmark.circle.fill"
        case .warning: return "exclamationmark.triangle.fill"
        case .unavailable: return "wifi.slash"
        }
    }

    private var statusTint: Color {
        switch workspace.backendStatus.state {
        case .connected: return DeskDesign.mint
        case .warning: return DeskDesign.amber
        case .unavailable: return DeskDesign.coral
        case .checking, .unknown: return DeskDesign.teal
        }
    }

    private func submit() async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }
        do {
            try await workspace.saveConnection(baseURL: baseURL, allowLocalNetworkHTTP: allowLocalNetworkHTTP)
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
