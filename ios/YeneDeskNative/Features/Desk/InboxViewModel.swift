import Combine
import Foundation

@MainActor
final class InboxViewModel: ObservableObject {
    @Published var pending: [Ingestion] = []
    @Published var recent: [Ingestion] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var sync = SyncSnapshot()

    private let api: APIClient
    private let encoder = JSONEncoder()

    init(api: APIClient) { self.api = api }

    func refresh() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let response: APIResult<InboxResponse> = try await api.getWithMetadata(APIEndpoints.inbox)
            pending = response.value.pending
            recent = response.value.recent
            sync = SyncSnapshot(sections: [.from(response.metadata, id: "inbox", title: "Inbox")], lastCompletedAt: Date())
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
            sync = SyncSnapshot(sections: [.failed("inbox", title: "Inbox", message: error.localizedDescription)], lastCompletedAt: Date())
        }
    }

    func confirm(_ ingestion: Ingestion) async throws {
        let _: Ingestion = try await api.post(APIEndpoints.inboxConfirm(ingestion.id))
        DataChangeBus.shared.publish()
        await refresh()
    }

    func cancel(_ ingestion: Ingestion) async throws {
        let _: Ingestion = try await api.post(APIEndpoints.inboxCancel(ingestion.id))
        DataChangeBus.shared.publish()
        await refresh()
    }

    func update(_ ingestion: Ingestion, draftActions: [DraftAction]) async throws {
        let payload = UpdateIngestionPayload(draftActions: draftActions)
        let _: Ingestion = try await api.patch(APIEndpoints.ingestion(ingestion.id), body: payload)
        DataChangeBus.shared.publish()
        await refresh()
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
}

struct UpdateIngestionPayload: Encodable {
    var draftActions: [DraftAction]

    enum CodingKeys: String, CodingKey {
        case draftActions = "draft_actions"
    }
}
