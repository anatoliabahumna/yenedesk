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
    private var urls: [String] = []
    private var methods: [String] = []

    func enqueue(statusCode: Int = 200, json: String) {
        stubs.append(Stub(statusCode: statusCode, data: Data(json.utf8), failure: nil))
    }

    func enqueueFailure(_ failure: Failure) {
        stubs.append(Stub(statusCode: 0, data: Data(), failure: failure))
    }

    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        urls.append(request.url?.absoluteString ?? "")
        methods.append(request.httpMethod ?? "")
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

    func requestedURLs() -> [String] { urls }
    func requestedMethods() -> [String] { methods }
    func requestCount() -> Int { urls.count }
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
        let cacheKey = try client.makeURL(path: APIEndpoints.health.path, query: APIEndpoints.health.query).absoluteString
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
        let cacheKey = try client.makeURL(path: APIEndpoints.health.path, query: APIEndpoints.health.query).absoluteString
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
        let cacheKey = try client.makeURL(path: APIEndpoints.health.path, query: APIEndpoints.health.query).absoluteString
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

    private func makeClient(baseURL: String = "https://example.com", session: MockURLSession) -> APIClient {
        let suiteName = "APIClientTests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defaults.removePersistentDomain(forName: suiteName)
        let configuration = AppConfiguration(defaultBaseURL: baseURL, defaults: defaults)
        return APIClient(configuration: configuration, session: session)
    }

    private func makeClientWithCache(session: MockURLSession) throws -> (client: APIClient, cache: OfflineCache, container: ModelContainer) {
        let client = makeClient(session: session)
        let container = try ModelContainer(
            for: CachedResponse.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let cache = OfflineCache(context: container.mainContext)
        client.attach(cache: cache)
        return (client, cache, container)
    }
}
