import Combine
import Foundation

struct BackendStatus: Equatable {
    enum State: String, Equatable {
        case unknown
        case checking
        case connected
        case warning
        case unavailable
    }

    var state: State = .unknown
    var message: String = "Not checked yet"
    var checkedAt: Date?

    static let unknown = BackendStatus()
    static let checking = BackendStatus(state: .checking, message: "Checking local backend…", checkedAt: nil)
}

@MainActor
final class WorkspaceStore: ObservableObject {
    enum Phase: Equatable {
        case loading
        case needsConfiguration
        case ready
    }

    @Published private(set) var phase: Phase = .loading
    @Published var errorMessage: String?
    @Published private(set) var backendStatus: BackendStatus = .unknown
    @Published private(set) var lastSuccessfulRefreshAt: Date?

    let configuration: AppConfiguration
    let client: APIClient

    private var offlineCache: OfflineCache?
    private var cancellables: Set<AnyCancellable> = []

    init(configuration: AppConfiguration = AppConfiguration()) {
        self.configuration = configuration
        self.client = APIClient(configuration: configuration)

        client.$lastMetadata
            .compactMap { $0 }
            .filter { !$0.isCached }
            .sink { [weak self] metadata in
                self?.lastSuccessfulRefreshAt = metadata.receivedAt
            }
            .store(in: &cancellables)
    }

    func attach(cache: OfflineCache) {
        offlineCache = cache
        client.attach(cache: cache)
    }

    func attach(authSession: (any AuthSessionProviding)?) {
        client.attach(authSession: authSession)
    }

    func clearOfflineCache() {
        offlineCache?.removeAll()
    }

    func bootstrap() async {
        errorMessage = nil
        guard configuration.hasBaseURL else {
            phase = .needsConfiguration
            backendStatus = .unknown
            return
        }

        phase = .ready
        await refreshBackendStatus()
    }

    func refreshBackendStatus() async {
        guard configuration.hasBaseURL else {
            backendStatus = BackendStatus(state: .unavailable, message: "Set a backend URL first.", checkedAt: Date())
            return
        }

        backendStatus = .checking
        do {
            let ready: ReadinessResponse = try await client.get(APIEndpoints.ready, cacheable: false)
            let warnings = ready.checks.values.filter { $0.status == "warning" }
            if warnings.isEmpty {
                backendStatus = BackendStatus(state: .connected, message: "Backend connected", checkedAt: Date())
            } else {
                backendStatus = BackendStatus(state: .warning, message: warnings.compactMap(\.detail).prefix(2).joined(separator: " · ").nilIfBlank ?? "Backend connected with optional warnings", checkedAt: Date())
            }
            errorMessage = nil
        } catch {
            do {
                let health: HealthResponse = try await client.get(APIEndpoints.health, cacheable: false)
                backendStatus = BackendStatus(state: health.status == "ok" ? .connected : .warning, message: "Backend responded: \(health.status)", checkedAt: Date())
                errorMessage = nil
            } catch {
                backendStatus = BackendStatus(state: .unavailable, message: "Backend unavailable. Cached snapshots will be labeled stale if used.", checkedAt: Date())
                errorMessage = error.localizedDescription
            }
        }
    }

    func saveConnection(baseURL: String, allowLocalNetworkHTTP: Bool) async throws {
        _ = try configuration.normalizedBaseURL(from: baseURL, allowLocalNetworkHTTPOverride: allowLocalNetworkHTTP)
        configuration.saveConnection(baseURL: baseURL, allowLocalNetworkHTTP: allowLocalNetworkHTTP)
        clearOfflineCache()
        OfflineCaptureStore.clear()
        phase = .ready
        await refreshBackendStatus()
    }
}
