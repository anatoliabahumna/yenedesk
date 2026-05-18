import Combine
import Foundation

@MainActor
final class InboxViewModel: ObservableObject {
    @Published var pending: [Ingestion] = []
    @Published var recent: [Ingestion] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var sync = SyncSnapshot()

    private let api: any APIClientProtocol
    private let encoder = JSONEncoder()
    private var refreshGate = RefreshGate()

    init(api: any APIClientProtocol) { self.api = api }

    func refresh() async {
        let generation = refreshGate.begin()
        isLoading = true
        defer {
            if refreshGate.isCurrent(generation) { isLoading = false }
        }
        if let cached: APIResult<InboxResponse> = try? await api.cached(APIEndpoints.inbox) {
            apply(cached, generation: generation)
        }
        do {
            let response: APIResult<InboxResponse> = try await api.getWithMetadata(APIEndpoints.inbox)
            apply(response, generation: generation)
        } catch {
            guard refreshGate.isCurrent(generation), !RefreshSupport.isCancellation(error) else { return }
            errorMessage = error.localizedDescription
            sync = SyncSnapshot(sections: [.failed("inbox", title: "Inbox", message: error.localizedDescription)], lastCompletedAt: Date())
        }
    }

    func confirm(_ ingestion: Ingestion) async throws {
        _ = try await confirmAndReturn(ingestion)
    }

    func confirmAndReturn(_ ingestion: Ingestion) async throws -> Ingestion {
        let confirmed: Ingestion = try await api.post(APIEndpoints.inboxConfirm(ingestion.id))
        DataChangeBus.shared.publish(confirmed.scopedDataChange)
        await refresh()
        return confirmed
    }

    func cancel(_ ingestion: Ingestion) async throws {
        let _: Ingestion = try await api.post(APIEndpoints.inboxCancel(ingestion.id))
        DataChangeBus.shared.publish(.inbox)
    }

    func update(_ ingestion: Ingestion, draftActions: [DraftAction]) async throws {
        let payload = UpdateIngestionPayload(draftActions: draftActions)
        let _: Ingestion = try await api.patch(APIEndpoints.ingestion(ingestion.id), body: payload)
        DataChangeBus.shared.publish(.inbox)
    }

    func jsonString(for actions: [DraftAction]) -> String {
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        guard let data = try? encoder.encode(actions), let string = String(data: data, encoding: .utf8) else { return "[]" }
        return string
    }

    func actions(from json: String) throws -> [DraftAction] {
        let data = Data(json.utf8)
        return try JSONDecoder().decode([DraftAction].self, from: data)
    }

    private func apply(_ response: APIResult<InboxResponse>, generation: Int) {
        guard refreshGate.isCurrent(generation) else { return }
        pending = response.value.pending
        recent = response.value.recent
        sync = SyncSnapshot(sections: [.from(response.metadata, id: "inbox", title: "Inbox")], lastCompletedAt: Date())
        errorMessage = response.metadata.message
    }
}

struct UpdateIngestionPayload: Encodable {
    var draftActions: [DraftAction]

    enum CodingKeys: String, CodingKey {
        case draftActions = "draft_actions"
    }
}
