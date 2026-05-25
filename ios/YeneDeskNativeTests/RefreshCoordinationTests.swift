import XCTest
@testable import YeneDeskNative

@MainActor
final class RefreshCoordinationTests: XCTestCase {
    func testTaskMutationPublishesExactlyOneScopedEvent() async throws {
        let api = SequencedAPIClient()
        let viewModel = TasksViewModel(api: api)
        DataChangeBus.shared.resetForTesting()

        try await viewModel.save(id: nil, content: "New task", type: .general, dueDate: nil)

        XCTAssertEqual(DataChangeBus.shared.revision, 1)
        XCTAssertEqual(DataChangeBus.shared.lastChange, .tasks)
        XCTAssertEqual(api.taskPostCount, 1)
    }

    func testDomainHelpersKeepUnrelatedReviewRefreshesQuiet() {
        XCTAssertTrue(DataChange.tasks.affectsReview(modules: .none))
        XCTAssertFalse(DataChange.finance.affectsReview(modules: .none))
        XCTAssertTrue(DataChange.finance.affectsReview(modules: ModuleFlags(finance: true)))
        XCTAssertFalse(DataChange.settings.affectsReview(modules: .all))
    }

    func testIngestionConfirmPublishesNarrowestPossibleDomain() {
        let finance = ingestion(actions: [.expense(amount: 12, date: "2026-05-18", categoryName: "Capture", categoryKind: .expense, note: "Coffee")])
        let mixed = ingestion(actions: [
            .expense(amount: 12, date: "2026-05-18", categoryName: "Capture", categoryKind: .expense, note: "Coffee"),
            .task(content: "Follow up", type: .general, dueDate: nil)
        ])

        XCTAssertEqual(finance.scopedDataChange, .finance)
        XCTAssertEqual(mixed.scopedDataChange, .workspace)
    }

    func testSlowerStaleRefreshCannotOverwriteNewerNotes() async {
        let api = SequencedAPIClient()
        api.noteRefreshes = [
            .success(delay: 200_000_000, notes: [note(id: 1, title: "Old")]),
            .success(delay: 0, notes: [note(id: 2, title: "New")])
        ]
        let viewModel = NotesViewModel(api: api)

        async let first: Void = viewModel.refresh()
        try? await Task.sleep(nanoseconds: 50_000_000)
        async let second: Void = viewModel.refresh()
        _ = await (first, second)

        XCTAssertEqual(viewModel.notes.map(\.title), ["New"])
        XCTAssertNil(viewModel.errorMessage)
    }

    func testCancellationDoesNotSetFalseNotesError() async {
        let api = SequencedAPIClient()
        api.noteRefreshes = [.failure(CancellationError())]
        let viewModel = NotesViewModel(api: api)

        await viewModel.refresh()

        XCTAssertNil(viewModel.errorMessage)
        XCTAssertTrue(viewModel.notes.isEmpty)
    }

    private func note(id: Int, title: String) -> Note {
        Note(id: id, title: title, content: "<p>\(title)</p>", kind: .note, isPinned: false, createdAt: "", updatedAt: "")
    }

    private func ingestion(actions: [DraftAction]) -> Ingestion {
        Ingestion(id: 1, provider: "capture", providerUserId: "", providerChatId: "", providerMessageId: "", rawText: "", draftActions: actions, status: "pending", previewMessageId: nil, errorMessage: nil, createdAt: nil, expiresAt: nil, appliedAt: nil)
    }
}

@MainActor
final class SequencedAPIClient: APIClientProtocol {
    enum NotesRefresh {
        case success(delay: UInt64, notes: [Note])
        case failure(Error)
    }

    var lastMetadata: APIResponseMetadata?
    var lastRequestUsedCache: Bool { lastMetadata?.isCached ?? false }
    var noteRefreshes: [NotesRefresh] = []
    var taskPostCount = 0

    func get<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool?) async throws -> Response {
        fatalError("Unexpected get for \(endpoint)")
    }

    func getWithMetadata<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool?) async throws -> APIResult<Response> {
        if endpoint == APIEndpoints.notes {
            guard !noteRefreshes.isEmpty else { throw APIError.transport("Missing notes stub") }
            let next = noteRefreshes.removeFirst()
            switch next {
            case .success(let delay, let notes):
                if delay > 0 { try? await Task.sleep(nanoseconds: delay) }
                let result = APIResult(value: notes, metadata: metadata(path: endpoint.path))
                lastMetadata = result.metadata
                return result as! APIResult<Response>
            case .failure(let error):
                throw error
            }
        }
        throw APIError.transport("Unexpected metadata get for \(endpoint.path)")
    }

    func cached<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> APIResult<Response>? {
        nil
    }

    func post<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        if endpoint == APIEndpoints.tasks {
            taskPostCount += 1
            let task = TaskItem(id: 10, content: "New task", isCompleted: false, dueDate: nil, type: .general, createdAt: "", updatedAt: "")
            return task as! Response
        }
        throw APIError.transport("Unexpected post for \(endpoint.path)")
    }

    func post<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> Response {
        throw APIError.transport("Unexpected post for \(endpoint.path)")
    }

    func put<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        throw APIError.transport("Unexpected put for \(endpoint.path)")
    }

    func patch<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        throw APIError.transport("Unexpected patch for \(endpoint.path)")
    }

    func delete(_ endpoint: APIEndpoint) async throws {
        throw APIError.transport("Unexpected delete for \(endpoint.path)")
    }

    func streamAsk(_ payload: AskPayload) -> AsyncThrowingStream<DeskChatSSEEvent, Error> {
        AsyncThrowingStream { continuation in
            continuation.finish(throwing: APIError.transport("Unexpected stream ask"))
        }
    }

    func listConversations() async throws -> [ConversationSummary] {
        throw APIError.transport("Unexpected conversation list")
    }

    func getMessages(conversationId: Int, before: Int?, limit: Int) async throws -> [DeskChatMessage] {
        throw APIError.transport("Unexpected conversation messages")
    }

    func createConversation(title: String?) async throws -> ConversationSummary {
        throw APIError.transport("Unexpected conversation create")
    }

    private func metadata(path: String) -> APIResponseMetadata {
        APIResponseMetadata(path: path, source: .live, receivedAt: Date(), cachedAt: nil, statusCode: 200, message: nil)
    }
}
