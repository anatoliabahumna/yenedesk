import XCTest
import Combine
@testable import YeneDeskNative

@MainActor
final class MockAPIClient: APIClientProtocol, @unchecked Sendable {
    var lastMetadata: APIResponseMetadata? = nil
    var lastRequestUsedCache: Bool = false
    
    var conversationsStub: [ConversationSummary] = []
    var messagesStub: [DeskChatMessage] = []
    var streamEventsStub: [DeskChatSSEEvent] = []
    var createConversationStub: ConversationSummary? = nil
    
    var listConversationsCallCount = 0
    var getMessagesCallCount = 0
    var createConversationCallCount = 0
    var deleteCallCount = 0
    var deletedEndpoints: [APIEndpoint] = []
    var streamAskCallCount = 0
    
    var shouldThrowError = false
    var shouldThrowUnauthorized = false
    
    func get<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool?) async throws -> Response {
        throw APIError.transport("Unimplemented mock")
    }
    
    func getWithMetadata<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool?) async throws -> APIResult<Response> {
        throw APIError.transport("Unimplemented mock")
    }
    
    func cached<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> APIResult<Response>? {
        return nil
    }
    
    func post<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        throw APIError.transport("Unimplemented mock")
    }
    
    func post<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> Response {
        throw APIError.transport("Unimplemented mock")
    }
    
    func put<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        throw APIError.transport("Unimplemented mock")
    }
    
    func patch<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        throw APIError.transport("Unimplemented mock")
    }
    
    func delete(_ endpoint: APIEndpoint) async throws {
        deleteCallCount += 1
        deletedEndpoints.append(endpoint)
        if shouldThrowUnauthorized {
            throw APIError.unauthorized
        }
        if shouldThrowError {
            throw APIError.server(status: 500, message: "Server error")
        }
    }
    
    // MARK: - Desk Chat mock
    func streamAsk(_ payload: AskPayload) -> AsyncThrowingStream<DeskChatSSEEvent, Error> {
        streamAskCallCount += 1
        return AsyncThrowingStream { continuation in
            if shouldThrowUnauthorized {
                continuation.finish(throwing: APIError.unauthorized)
                return
            }
            if shouldThrowError {
                continuation.finish(throwing: APIError.transport("Stream error"))
                return
            }
            
            for event in streamEventsStub {
                continuation.yield(event)
            }
            continuation.finish()
        }
    }
    
    func listConversations() async throws -> [ConversationSummary] {
        listConversationsCallCount += 1
        if shouldThrowUnauthorized {
            throw APIError.unauthorized
        }
        if shouldThrowError {
            throw APIError.server(status: 500, message: "Server error")
        }
        return conversationsStub
    }
    
    func getMessages(conversationId: Int, before: Int?, limit: Int) async throws -> [DeskChatMessage] {
        getMessagesCallCount += 1
        if shouldThrowUnauthorized {
            throw APIError.unauthorized
        }
        if shouldThrowError {
            throw APIError.server(status: 500, message: "Server error")
        }
        return messagesStub
    }
    
    func createConversation(title: String?) async throws -> ConversationSummary {
        createConversationCallCount += 1
        if shouldThrowUnauthorized {
            throw APIError.unauthorized
        }
        if shouldThrowError {
            throw APIError.server(status: 500, message: "Server error")
        }
        if let stub = createConversationStub {
            return stub
        }
        return ConversationSummary(id: 42, title: title, externalKey: "device:mock", messageCount: 0, updatedAt: "2026-05-19T22:00:00Z")
    }
}

@MainActor
final class DeskChatViewModelTests: XCTestCase {
    
    private var api: MockAPIClient!
    private var config: AppConfiguration!
    private var viewModel: DeskChatViewModel!
    
    override func setUp() {
        super.setUp()
        api = MockAPIClient()
        let suiteName = "DeskChatViewModelTests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defaults.removePersistentDomain(forName: suiteName)
        config = AppConfiguration(defaultBaseURL: "https://example.com", defaults: defaults)
        viewModel = DeskChatViewModel(api: api, config: config)
    }
    
    override func tearDown() {
        api = nil
        config = nil
        viewModel = nil
        super.tearDown()
    }
    
    func testLoadFetchesConversationsAndActiveMessages() async {
        config.activeConversationId = "12"
        api.conversationsStub = [
            ConversationSummary(id: 12, title: "Chat A", externalKey: "device:mock-12", messageCount: 2, updatedAt: "2026-05-19T22:00:00Z")
        ]
        api.messagesStub = [
            DeskChatMessage(id: 1, role: "user", content: "Hello", toolCallsJson: nil, ingestionId: nil, createdAt: "2026-05-19T22:00:00Z"),
            DeskChatMessage(id: 2, role: "assistant", content: "Hi", toolCallsJson: nil, ingestionId: nil, createdAt: "2026-05-19T22:01:00Z")
        ]
        
        await viewModel.load()
        
        XCTAssertEqual(api.listConversationsCallCount, 1)
        XCTAssertEqual(api.getMessagesCallCount, 1)
        XCTAssertEqual(viewModel.conversations.count, 1)
        XCTAssertEqual(viewModel.messages.count, 2)
        XCTAssertEqual(viewModel.messages.first?.content, "Hello")
    }
    
    func testLoadAuthFailureClearsState() async {
        config.activeConversationId = "12"
        api.shouldThrowUnauthorized = true
        
        await viewModel.load()
        
        XCTAssertNil(config.activeConversationId)
        XCTAssertTrue(viewModel.messages.isEmpty)
        XCTAssertTrue(viewModel.conversations.isEmpty)
    }
    
    func testSelectConversationUpdatesActiveConversationAndLoads() async {
        config.activeConversationId = "10"
        
        await viewModel.selectConversation(42)
        
        XCTAssertEqual(config.activeConversationId, "42")
        XCTAssertEqual(api.getMessagesCallCount, 1)
    }
    
    func testNewChatCreatesNewConversationAndReloads() async {
        api.createConversationStub = ConversationSummary(id: 99, title: nil, externalKey: "device:mock-99", messageCount: 0, updatedAt: "2026-05-19T22:00:00Z")
        
        await viewModel.newChat()
        
        XCTAssertEqual(api.createConversationCallCount, 1)
        XCTAssertEqual(config.activeConversationId, "99")
        XCTAssertTrue(viewModel.messages.isEmpty)
    }
    
    func testDeleteConversationDeletesAndReloads() async {
        config.activeConversationId = "42"
        
        await viewModel.deleteConversation(42)
        
        XCTAssertEqual(api.deleteCallCount, 1)
        XCTAssertEqual(api.deletedEndpoints, [APIEndpoints.aiConversation(42)])
        XCTAssertNil(config.activeConversationId)
        XCTAssertTrue(viewModel.messages.isEmpty)
    }
    
    func testSendAppendsUserAndPlaceholderAndStreamsSSE() async {
        config.activeConversationId = "42"
        api.streamEventsStub = [
            DeskChatSSEEvent(kind: .token("Hel")),
            DeskChatSSEEvent(kind: .token("lo")),
            DeskChatSSEEvent(kind: .toolCall(name: "query_data")),
            DeskChatSSEEvent(kind: .done(DonePayload(mode: "assistant", reply: "Hello workspace!", ingestionId: nil)))
        ]
        
        // Use a task to trigger async send
        await viewModel.send("Hello AI")
        
        XCTAssertEqual(api.streamAskCallCount, 1)
        XCTAssertEqual(config.activeConversationId, "42")
        // Last message should have the final reply
        XCTAssertEqual(viewModel.messages.last?.content, "Hello workspace!")
    }
    
    func testStopCancelsStreamingTask() async {
        config.activeConversationId = "42"
        api.streamEventsStub = [
            DeskChatSSEEvent(kind: .token("Wait..."))
        ]
        
        let sendTask = Task {
            await viewModel.send("Hello AI")
        }
        
        // Small delay to ensure streaming has started
        try? await Task.sleep(nanoseconds: 50_000_000)
        
        viewModel.stop()
        
        await sendTask.value
        XCTAssertFalse(viewModel.isStreaming)
    }
}
