import SwiftData
import XCTest
@testable import YeneDeskNative

actor MockURLSession: URLSessionDataLoading {
    enum Failure: Sendable {
        case url(URLError.Code)
        case cancellation
    }

    struct Stub: Sendable {
        var statusCode: Int
        var data: Data
        var failure: Failure?
    }

    private var stubs: [Stub] = []
    private var lineStubs: [([String], Int, Failure?, [String: String]?)] = []
    private var urls: [String] = []
    private var methods: [String] = []
    private var headers: [[String: String]] = []

    func enqueue(statusCode: Int = 200, json: String) {
        stubs.append(Stub(statusCode: statusCode, data: Data(json.utf8), failure: nil))
    }

    func enqueueFailure(_ failure: Failure) {
        stubs.append(Stub(statusCode: 0, data: Data(), failure: failure))
    }

    func enqueueLines(statusCode: Int = 200, headers: [String: String]? = ["Content-Type": "text/event-stream"], lines: [String]) {
        lineStubs.append((lines, statusCode, nil, headers))
    }

    func enqueueLineFailure(_ failure: Failure) {
        lineStubs.append(([], 0, failure, nil))
    }

    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        urls.append(request.url?.absoluteString ?? "")
        methods.append(request.httpMethod ?? "")
        headers.append(request.allHTTPHeaderFields ?? [:])
        guard !stubs.isEmpty else {
            throw URLError(.badServerResponse)
        }
        let stub = stubs.removeFirst()
        if let failure = stub.failure {
            switch failure {
            case .url(let code):
                throw URLError(code)
            case .cancellation:
                throw URLError(.cancelled)
            }
        }
        let response = HTTPURLResponse(
            url: request.url ?? URL(string: "https://example.com")!,
            statusCode: stub.statusCode,
            httpVersion: nil,
            headerFields: nil
        )!
        return (stub.data, response)
    }

    func lines(for request: URLRequest) async throws -> (AsyncThrowingStream<String, Error>, URLResponse) {
        urls.append(request.url?.absoluteString ?? "")
        methods.append(request.httpMethod ?? "")
        headers.append(request.allHTTPHeaderFields ?? [:])
        guard !lineStubs.isEmpty else {
            throw URLError(.badServerResponse)
        }
        let stub = lineStubs.removeFirst()
        if let failure = stub.2 {
            switch failure {
            case .url(let code):
                throw URLError(code)
            case .cancellation:
                throw URLError(.cancelled)
            }
        }
        let response = HTTPURLResponse(
            url: request.url ?? URL(string: "https://example.com")!,
            statusCode: stub.1,
            httpVersion: nil,
            headerFields: stub.3
        )!
        let lines = stub.0
        let stream = AsyncThrowingStream<String, Error> { continuation in
            for line in lines {
                continuation.yield(line)
            }
            continuation.finish()
        }
        return (stream, response)
    }

    func requestedURLs() -> [String] { urls }
    func requestedMethods() -> [String] { methods }
    func requestedHeaders() -> [[String: String]] { headers }
    func requestCount() -> Int { urls.count }
}

actor MockAuthSession: AuthSessionProviding {
    private let token: String?
    private let ownerId: String?
    private var unauthorizedCount = 0

    init(token: String? = "ios-access-token", ownerId: String? = "user-1") {
        self.token = token
        self.ownerId = ownerId
    }

    func accessToken() async -> String? {
        token
    }

    func userId() async -> String? {
        ownerId
    }

    func handleUnauthorized() async {
        unauthorizedCount += 1
    }

    func unauthorizedCalls() -> Int {
        unauthorizedCount
    }
}

@MainActor
final class APIClientTests: XCTestCase {
    func testURLConstructionPreservesBaseQuery() throws {
        let client = makeClient(baseURL: "https://example.com/base?token=abc", session: MockURLSession())

        let url = try client.makeURL(path: "/api/tasks", query: [URLQueryItem(name: "completed", value: "false")])

        XCTAssertEqual(url.absoluteString, "https://example.com/base/api/tasks?token=abc&completed=false")
    }

    func testTaskEndpointClampsBackendLimit() throws {
        let client = makeClient(session: MockURLSession())

        let completedURL = try client.makeURL(
            path: APIEndpoints.tasks(completed: false, limit: 200).path,
            query: APIEndpoints.tasks(completed: false, limit: 200).query
        )
        let viewURL = try client.makeURL(
            path: APIEndpoints.tasks(view: "done", limit: 500).path,
            query: APIEndpoints.tasks(view: "done", limit: 500).query
        )

        XCTAssertEqual(completedURL.absoluteString, "https://example.com/api/tasks?completed=false&limit=100")
        XCTAssertEqual(viewURL.absoluteString, "https://example.com/api/tasks?view=done&limit=100")
    }

    func testReviewRangeEndpointsUseDateFiltersAndBoundedLimit() throws {
        let client = makeClient(session: MockURLSession())

        let transactions = APIEndpoints.financeTransactionsRange(from: "2026-05-18", to: "2026-05-24", limit: 100)
        let workouts = APIEndpoints.fitnessWorkoutsRange(from: "2026-05-18", to: "2026-05-24", limit: 100)
        let meals = APIEndpoints.mealPlansRange(from: "2026-05-18", to: "2026-05-24", limit: 100)

        XCTAssertEqual(try client.makeURL(path: transactions.path, query: transactions.query).absoluteString, "https://example.com/api/finance/transactions?from=2026-05-18&to=2026-05-24&limit=100")
        XCTAssertEqual(try client.makeURL(path: workouts.path, query: workouts.query).absoluteString, "https://example.com/api/fitness/workouts?from=2026-05-18&to=2026-05-24&limit=100")
        XCTAssertEqual(try client.makeURL(path: meals.path, query: meals.query).absoluteString, "https://example.com/api/meal/plans?from=2026-05-18&to=2026-05-24&limit=100")
    }

    func testDecodes2xxResponse() async throws {
        let session = MockURLSession()
        await session.enqueue(json: #"{"status":"ok","generatedAt":"2026-05-17T10:00:00Z"}"#)
        let client = makeClient(session: session)

        let response: HealthResponse = try await client.get(APIEndpoints.health)

        XCTAssertEqual(response.status, "ok")
    }

    func testAttachesBearerTokenToRequests() async throws {
        let session = MockURLSession()
        let auth = MockAuthSession(token: "test-access-token")
        await session.enqueue(json: #"{"status":"ok"}"#)
        let client = makeClient(session: session, authSession: auth)

        let _: HealthResponse = try await client.get(APIEndpoints.health)

        let headers = await session.requestedHeaders()
        XCTAssertEqual(headers.first?["Authorization"], "Bearer test-access-token")
    }

    func testUnauthorizedResponseSignsOut() async throws {
        let session = MockURLSession()
        let auth = MockAuthSession(token: "expired-access-token")
        await session.enqueue(statusCode: 401, json: #"{"error":"Authentication required"}"#)
        let client = makeClient(session: session, authSession: auth)

        do {
            let _: HealthResponse = try await client.get(APIEndpoints.health)
            XCTFail("Expected unauthorized error")
        } catch APIError.unauthorized {
            let calls = await auth.unauthorizedCalls()
            XCTAssertEqual(calls, 1)
        } catch {
            XCTFail("Unexpected error: \(error)")
        }
    }

    func testNon2xxThrowsServerError() async throws {
        let session = MockURLSession()
        await session.enqueue(statusCode: 400, json: #"{"error":"Bad request"}"#)
        let client = makeClient(session: session)

        do {
            let _: HealthResponse = try await client.get(APIEndpoints.health)
            XCTFail("Expected server error")
        } catch APIError.server(let status, let message) {
            XCTAssertEqual(status, 400)
            XCTAssertEqual(message, "Bad request")
        } catch {
            XCTFail("Unexpected error: \(error)")
        }
    }

    func testTransportFailureFallsBackToOfflineCache() async throws {
        let session = MockURLSession()
        await session.enqueueFailure(.url(.notConnectedToInternet))
        let harness = try makeClientWithCache(session: session)
        let client = harness.client
        let cacheKey = try scopedCacheKey(client: client, endpoint: APIEndpoints.health)
        harness.cache.store(Data(#"{"status":"cached"}"#.utf8), forKey: cacheKey)

        let result: APIResult<HealthResponse> = try await client.getWithMetadata(APIEndpoints.health)

        XCTAssertEqual(result.value.status, "cached")
        XCTAssertTrue(result.metadata.isCached)
    }

    func testDecodeFailureDoesNotPoisonCache() async throws {
        let session = MockURLSession()
        await session.enqueue(json: #"{"status":42}"#)
        let harness = try makeClientWithCache(session: session)
        let client = harness.client
        let cacheKey = try scopedCacheKey(client: client, endpoint: APIEndpoints.health)
        let cachedData = Data(#"{"status":"cached"}"#.utf8)
        harness.cache.store(cachedData, forKey: cacheKey)

        let result: APIResult<HealthResponse> = try await client.getWithMetadata(APIEndpoints.health)

        XCTAssertEqual(result.value.status, "cached")
        XCTAssertEqual(harness.cache.data(forKey: cacheKey), cachedData)
    }

    func testCancellationDoesNotUseCacheOrMetadata() async throws {
        let session = MockURLSession()
        await session.enqueueFailure(.cancellation)
        let harness = try makeClientWithCache(session: session)
        let client = harness.client
        let cacheKey = try scopedCacheKey(client: client, endpoint: APIEndpoints.health)
        harness.cache.store(Data(#"{"status":"cached"}"#.utf8), forKey: cacheKey)

        do {
            let _: APIResult<HealthResponse> = try await client.getWithMetadata(APIEndpoints.health)
            XCTFail("Expected cancellation")
        } catch is CancellationError {
            XCTAssertNil(client.lastMetadata)
        } catch {
            XCTFail("Unexpected error: \(error)")
        }
    }

    func testGetRetriesOnceForTransportFailure() async throws {
        let session = MockURLSession()
        await session.enqueueFailure(.url(.timedOut))
        await session.enqueue(json: #"{"status":"ok"}"#)
        let client = makeClient(session: session)

        let response: HealthResponse = try await client.get(APIEndpoints.health)

        XCTAssertEqual(response.status, "ok")
        let count = await session.requestCount()
        XCTAssertEqual(count, 2)
    }

    func testOfflineCacheDoesNotFallbackAcrossAuthUsers() async throws {
        let session = MockURLSession()
        await session.enqueueFailure(.url(.notConnectedToInternet))
        let harness = try makeClientWithCache(
            session: session,
            authSession: MockAuthSession(ownerId: "user-b")
        )
        let client = harness.client
        let userACacheKey = try scopedCacheKey(client: client, endpoint: APIEndpoints.health, ownerId: "user-a")
        harness.cache.store(Data(#"{"status":"cached"}"#.utf8), forKey: userACacheKey)

        do {
            let _: APIResult<HealthResponse> = try await client.getWithMetadata(APIEndpoints.health)
            XCTFail("Expected transport failure without a same-user cache entry")
        } catch APIError.transport {
            XCTAssertNil(client.lastMetadata)
        } catch {
            XCTFail("Unexpected error: \(error)")
        }
    }

    func testMutatingRequestsDoNotRetry() async throws {
        let session = MockURLSession()
        await session.enqueueFailure(.url(.timedOut))
        await session.enqueue(json: #"{"id":1,"content":"Task","is_completed":0,"type":"general","created_at":"","updated_at":""}"#)
        let client = makeClient(session: session)

        do {
            let _: TaskItem = try await client.post(APIEndpoints.tasks, body: TaskPayload(content: "Task", type: .general, dueDate: nil))
            XCTFail("Expected transport error")
        } catch APIError.transport {
            let count = await session.requestCount()
            let methods = await session.requestedMethods()
            XCTAssertEqual(count, 1)
            XCTAssertEqual(methods, ["POST"])
        } catch {
            XCTFail("Unexpected error: \(error)")
        }
    }

    func testStreamAskUsesInjectedSessionAndParsesEvents() async throws {
        let session = MockURLSession()
        await session.enqueueLines(lines: [
            "event: token",
            "data: {\"delta\":\"Hel\"}",
            "",
            "event: tool_call",
            "data: {\"tool_call\":{\"name\":\"query_data\"}}",
            "",
            "event: done",
            "data: {\"mode\":\"assistant\",\"reply\":\"Hello\",\"ingestionId\":null}",
            ""
        ])
        let client = makeClient(session: session)

        var events: [DeskChatSSEEvent] = []
        for try await event in client.streamAsk(AskPayload(question: "Hello", scope: nil, contextRef: nil)) {
            events.append(event)
        }

        XCTAssertEqual(events, [
            DeskChatSSEEvent(kind: .token("Hel")),
            DeskChatSSEEvent(kind: .toolCall(name: "query_data")),
            DeskChatSSEEvent(kind: .done(DonePayload(mode: "assistant", reply: "Hello", ingestionId: nil)))
        ])
        let urls = await session.requestedURLs()
        let methods = await session.requestedMethods()
        XCTAssertEqual(urls, ["https://example.com/api/ai/ask"])
        XCTAssertEqual(methods, ["POST"])
    }

    func testStreamAskFallsBackToJSONWhenResponseIsNotEventStream() async throws {
        let session = MockURLSession()
        await session.enqueueLines(headers: ["Content-Type": "application/json"], lines: [
            "{\"mode\":\"assistant\",\"reply\":\"JSON fallback\",\"ingestionId\":null}"
        ])
        let client = makeClient(session: session)

        var events: [DeskChatSSEEvent] = []
        for try await event in client.streamAsk(AskPayload(question: "Hello", scope: nil, contextRef: nil)) {
            events.append(event)
        }

        XCTAssertEqual(events, [
            DeskChatSSEEvent(kind: .done(DonePayload(mode: "assistant", reply: "JSON fallback", ingestionId: nil)))
        ])
    }

    func testStreamAskAttachesBearerToken() async throws {
        let session = MockURLSession()
        let auth = MockAuthSession(token: "stream-access-token")
        await session.enqueueLines(lines: [
            "event: done",
            "data: {\"mode\":\"assistant\",\"reply\":\"Hello\",\"ingestionId\":null}",
            ""
        ])
        let client = makeClient(session: session, authSession: auth)

        for try await _ in client.streamAsk(AskPayload(question: "Hello", scope: nil, contextRef: nil)) {}

        let headers = await session.requestedHeaders()
        XCTAssertEqual(headers.first?["Authorization"], "Bearer stream-access-token")
    }

    func testStreamAskIncludesActiveConversationHeaderAndSurfacesServerErrors() async throws {
        let session = MockURLSession()
        await session.enqueueLines(statusCode: 404, lines: [])
        let client = makeClient(session: session, activeConversationId: "42")

        do {
            for try await _ in client.streamAsk(AskPayload(question: "Hello", scope: nil, contextRef: nil)) {}
            XCTFail("Expected stream error")
        } catch APIError.server(let status, _) {
            XCTAssertEqual(status, 404)
        } catch {
            XCTFail("Unexpected error: \(error)")
        }

        let headers = await session.requestedHeaders()
        XCTAssertEqual(headers.first?["X-YeneDesk-Conversation-Id"], "42")
    }

    func testStreamAskSurfacesSSEErrorFrames() async throws {
        let session = MockURLSession()
        await session.enqueueLines(lines: [
            "event: error",
            "data: {\"error\":\"upstream unavailable\"}",
            ""
        ])
        let client = makeClient(session: session)
        var events: [DeskChatSSEEvent] = []

        do {
            for try await event in client.streamAsk(AskPayload(question: "Hello", scope: nil, contextRef: nil)) {
                events.append(event)
            }
            XCTFail("Expected stream error")
        } catch APIError.transport(let message) {
            XCTAssertTrue(message.contains("upstream unavailable"))
        } catch {
            XCTFail("Unexpected error: \(error)")
        }

        XCTAssertEqual(events, [
            DeskChatSSEEvent(kind: .error("upstream unavailable"))
        ])
    }

    func testStreamAskFailsWhenStreamEndsWithoutDone() async throws {
        let session = MockURLSession()
        await session.enqueueLines(lines: [
            "event: token",
            "data: {\"delta\":\"partial\"}",
            ""
        ])
        let client = makeClient(session: session)

        do {
            for try await _ in client.streamAsk(AskPayload(question: "Hello", scope: nil, contextRef: nil)) {}
            XCTFail("Expected stream error")
        } catch APIError.transport(let message) {
            XCTAssertTrue(message.contains("ended before completion"))
        } catch {
            XCTFail("Unexpected error: \(error)")
        }
    }

    private func makeClient(
        baseURL: String = "https://example.com",
        session: MockURLSession,
        activeConversationId: String? = nil,
        authSession: (any AuthSessionProviding)? = nil
    ) -> APIClient {
        let suiteName = "APIClientTests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defaults.removePersistentDomain(forName: suiteName)
        let configuration = AppConfiguration(defaultBaseURL: baseURL, defaults: defaults)
        configuration.activeConversationId = activeConversationId
        return APIClient(configuration: configuration, session: session, authSession: authSession)
    }

    private func makeClientWithCache(
        session: MockURLSession,
        authSession: (any AuthSessionProviding)? = MockAuthSession()
    ) throws -> (client: APIClient, cache: OfflineCache, container: ModelContainer) {
        let client = makeClient(session: session, authSession: authSession)
        let container = try ModelContainer(
            for: CachedResponse.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let cache = OfflineCache(context: container.mainContext)
        client.attach(cache: cache)
        return (client, cache, container)
    }

    private func scopedCacheKey(client: APIClient, endpoint: APIEndpoint, ownerId: String = "user-1") throws -> String {
        let url = try client.makeURL(path: endpoint.path, query: endpoint.query)
        return "user:\(ownerId):\(url.absoluteString)"
    }
}
