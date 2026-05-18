import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var workspace: WorkspaceStore
    @EnvironmentObject private var configuration: AppConfiguration
    @EnvironmentObject private var modules: ModulesState
    @StateObject private var viewModel: SettingsViewModel
    private let api: APIClient
    private let embedsInNavigationStack: Bool

    @State private var baseURL = ""
    @State private var allowLocalNetworkHTTP = true
    @State private var weatherLocationName = ""
    @State private var latitude = ""
    @State private var longitude = ""
    @State private var timezone = ""
    @State private var errorMessage: String?
    @State private var financeEnabled = false
    @State private var fitnessEnabled = false
    @State private var mealEnabled = false
    @State private var savingModules: Set<ModuleKind> = []

    init(api: APIClient, embedsInNavigationStack: Bool = true) {
        self.api = api
        self.embedsInNavigationStack = embedsInNavigationStack
        _viewModel = StateObject(wrappedValue: SettingsViewModel(api: api))
    }

    var body: some View {
        if embedsInNavigationStack {
            NavigationStack { content }
        } else {
            content
        }
    }

    private var content: some View {
        Form {
            modulesSection
            serverSection
            weatherSection
            integrationSection
            webhookSection
            localDataSection
            if let message = viewModel.errorMessage ?? workspace.errorMessage ?? modules.errorMessage ?? errorMessage { Section { ErrorBanner(message: message) } }
        }
        .scrollContentBackground(.hidden)
        .background(DeskScreenBackground())
        .tint(DeskDesign.accent)
        .navigationTitle("Settings")
        .toolbar { Button { Task { await refresh() } } label: { Label("Refresh", systemImage: "arrow.clockwise") } }
        .overlay { if viewModel.isLoading || modules.isRefreshing { LoadingOverlay(label: "Loading settings") } }
        .onAppear { syncModuleControls(from: modules.snapshot) }
        .onChange(of: modules.snapshot) { _, snapshot in syncModuleControls(from: snapshot) }
        .task { await refresh() }
    }

    private var modulesSection: some View {
        Section {
            moduleToggle(.finance, isOn: $financeEnabled)
            moduleToggle(.fitness, isOn: $fitnessEnabled)
            moduleToggle(.meal, isOn: $mealEnabled)
        } header: {
            Text("Modules")
        } footer: {
            Text("Disabled modules stay hidden from Today, Review, and More. Existing data is preserved.")
        }
    }

    private func moduleToggle(_ kind: ModuleKind, isOn: Binding<Bool>) -> some View {
        Toggle(isOn: Binding(
            get: { isOn.wrappedValue },
            set: { value in
                isOn.wrappedValue = value
                Task { await updateModule(kind, enabled: value) }
            }
        )) {
            HStack(spacing: 8) {
                Text(kind.title)
                if savingModules.contains(kind) {
                    ProgressView()
                        .controlSize(.small)
                        .accessibilityLabel("Saving \(kind.title)")
                }
            }
        }
        .accessibilityIdentifier("settings.module.\(kind.rawValue)")
    }

    private var serverSection: some View {
        Section {
            TextField("http://100.121.127.46:3010", text: $baseURL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.URL)
            Toggle("Allow local network HTTP", isOn: $allowLocalNetworkHTTP)
            Text(configuration.validateBaseURL(baseURL, allowLocalNetworkHTTPOverride: allowLocalNetworkHTTP))
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            LabeledContent("Backend") {
                Label(statusTitle, systemImage: statusIcon)
                    .foregroundStyle(statusTint)
            }
            Text(workspace.backendStatus.message)
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if let checkedAt = workspace.backendStatus.checkedAt {
                LabeledContent("Last status check", value: checkedAt.formatted(.dateTime.hour().minute().second()))
            }
            if let refreshAt = workspace.lastSuccessfulRefreshAt {
                LabeledContent("Last live refresh", value: refreshAt.formatted(.dateTime.hour().minute().second()))
            }
            HStack {
                Button("Save Connection") { Task { await saveConnection() } }
                Button("Test") { Task { await workspace.refreshBackendStatus() } }
            }
        } header: {
            Text("Local Backend")
        } footer: {
            Text("This stage intentionally uses a local companion connection only. The app opens against the configured local server and labels cached data when the backend is unavailable.")
        }
    }

    private var weatherSection: some View {
        Section("Weather") {
            TextField("Location", text: $weatherLocationName)
            TextField("Latitude", text: $latitude).keyboardType(.numbersAndPunctuation)
            TextField("Longitude", text: $longitude).keyboardType(.numbersAndPunctuation)
            TextField("Timezone", text: $timezone).textInputAutocapitalization(.never)
            Button("Save Weather Location") { Task { await saveWeather() } }
        }
    }

    private var integrationSection: some View {
        Section {
            LabeledContent("AI provider") { Text(providerTitle) }
            LabeledContent("AI model") { Text(viewModel.config?.ai.model ?? "Not set") }
            LabeledContent("AI base URL") { Text(viewModel.config?.ai.baseURL ?? "Provider default") }
            LabeledContent("AI API key") {
                Text(viewModel.config?.ai.apiKeyConfigured == true ? "Configured" : "Missing \(viewModel.config?.ai.apiKeyEnvName ?? "AI_API_KEY")")
            }
            LabeledContent("Telegram bot token") { Text(viewModel.config?.telegram.botTokenSet == true ? "Configured" : "Missing") }
            LabeledContent("Telegram allowed user") { Text(viewModel.config?.telegram.allowedUserIdSet == true ? "Configured" : "Missing") }
            LabeledContent("Telegram app base URL") { Text(viewModel.config?.telegram.appBaseUrlSet == true ? "Configured" : "Missing") }
            LabeledContent("Telegram webhook secret") { Text(viewModel.config?.telegram.webhookSecretSet == true ? "Configured" : "Missing") }
        } header: {
            Text("Integrations")
        } footer: {
            Text("Secrets and integration metadata stay on the backend environment. Use server settings and CLI webhook scripts for operational changes.")
        }
    }

    private var webhookSection: some View {
        Section("Telegram Webhook") {
            if let webhook = viewModel.webhook {
                LabeledContent("Webhook URL") { Text(webhook.webhookUrl ?? "Not configured").multilineTextAlignment(.trailing) }
                LabeledContent("Current Telegram URL") { Text(webhook.webhookInfo?.url ?? "None").multilineTextAlignment(.trailing) }
                LabeledContent("Pending updates") { Text("\(webhook.webhookInfo?.pendingUpdateCount ?? 0)") }
                if let lastError = webhook.webhookInfo?.lastErrorMessage { ErrorBanner(message: lastError) }
            } else {
                Text("Load status to view webhook information.").foregroundStyle(.secondary)
            }
            HStack {
                Button("Load Status") { Task { await perform { try await viewModel.loadWebhook() } } }
            }
        }
    }

    private var localDataSection: some View {
        Section("Offline Data") {
            LabeledContent("Queued captures", value: "\(OfflineCaptureStore.load().count)")
            Button("Clear Offline Cache", role: .destructive) {
                workspace.clearOfflineCache()
                OfflineCaptureStore.clear()
                errorMessage = "Offline cache cleared. Refresh to repopulate current data."
            }
        }
    }

    private var statusTitle: String {
        switch workspace.backendStatus.state {
        case .unknown: return "Not checked"
        case .checking: return "Checking"
        case .connected: return "Connected"
        case .warning: return "Warnings"
        case .unavailable: return "Unavailable"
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
        case .connected: return DeskDesign.success
        case .warning: return DeskDesign.warning
        case .unavailable: return DeskDesign.danger
        case .checking, .unknown: return DeskDesign.accent
        }
    }

    private var providerTitle: String {
        guard let provider = viewModel.config?.ai.provider?.nilIfBlank else { return "Not set" }
        return provider.prefix(1).uppercased() + String(provider.dropFirst())
    }

    private func refresh() async {
        await viewModel.refresh()
        await modules.refresh(api: api)
        await workspace.refreshBackendStatus()
        baseURL = configuration.baseURLString
        allowLocalNetworkHTTP = configuration.allowLocalNetworkHTTP
        syncModuleControls(from: modules.snapshot)
        if let weather = viewModel.weatherLocation {
            weatherLocationName = weather.location
            latitude = String(weather.latitude)
            longitude = String(weather.longitude)
            timezone = weather.timezone
        }
    }

    private func saveConnection() async {
        do {
            try await workspace.saveConnection(baseURL: baseURL, allowLocalNetworkHTTP: allowLocalNetworkHTTP)
            errorMessage = nil
        } catch { errorMessage = error.localizedDescription }
    }

    private func saveWeather() async {
        guard let lat = Double(latitude), let lon = Double(longitude) else {
            errorMessage = "Latitude and longitude must be valid numbers."
            return
        }
        await perform {
            try await viewModel.saveWeather(WeatherLocation(latitude: lat, longitude: lon, location: weatherLocationName, timezone: timezone.nilIfBlank ?? "UTC"))
        }
    }

    private func perform(_ action: () async throws -> Void) async {
        do { try await action(); errorMessage = nil }
        catch { errorMessage = error.localizedDescription }
    }

    private func updateModule(_ kind: ModuleKind, enabled: Bool) async {
        savingModules.insert(kind)
        await modules.setEnabled(kind, enabled, api: api)
        syncModuleControls(from: modules.snapshot)
        savingModules.remove(kind)
    }

    private func syncModuleControls(from flags: ModuleFlags) {
        financeEnabled = flags.finance
        fitnessEnabled = flags.fitness
        mealEnabled = flags.meal
    }
}
