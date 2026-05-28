import Combine
import Foundation

struct APIEndpoint: Equatable, Hashable, Sendable {
    var path: String
    var query: [URLQueryItem]

    init(_ path: String, query: [URLQueryItem] = []) {
        self.path = path
        self.query = query
    }
}

enum APIEndpoints {
    static let maxTaskListLimit = 100
    static let maxDateRangeLimit = 500

    static let ready = APIEndpoint("/api/ready")
    static let health = APIEndpoint("/api/health")
    static let dashboardSummary = APIEndpoint("/api/dashboard/summary")
    static let aiAsk = APIEndpoint("/api/ai/ask")
    static let aiConversations = APIEndpoint("/api/ai/conversations")
    static func aiConversation(_ id: Int) -> APIEndpoint { APIEndpoint("/api/ai/conversations/\(id)") }
    static func aiConversationMessages(_ id: Int, before: Int? = nil, limit: Int = 50) -> APIEndpoint {
        var query = [URLQueryItem(name: "limit", value: String(limit))]
        if let before {
            query.append(URLQueryItem(name: "before", value: String(before)))
        }
        return APIEndpoint("/api/ai/conversations/\(id)/messages", query: query)
    }
    static let aiNewConversation = APIEndpoint("/api/ai/conversations")
    static let weatherLocation = APIEndpoint("/api/dashboard/weather-location")
    static let settings = APIEndpoint("/api/settings")
    static let integrationStatus = APIEndpoint("/api/integrations/status")
    static let telegramWebhook = APIEndpoint("/api/integrations/telegram/webhook")

    static let tasks = APIEndpoint("/api/tasks")
    static func tasks(view: String, query: String? = nil, limit: Int? = nil) -> APIEndpoint {
        var items = [URLQueryItem(name: "view", value: view)]
        if let query, !query.isEmpty { items.append(URLQueryItem(name: "q", value: query)) }
        if let limit { items.append(URLQueryItem(name: "limit", value: String(taskLimit(limit)))) }
        return APIEndpoint("/api/tasks", query: items)
    }
    static func tasks(completed: Bool, limit: Int) -> APIEndpoint {
        APIEndpoint("/api/tasks", query: [
            URLQueryItem(name: "completed", value: completed ? "true" : "false"),
            URLQueryItem(name: "limit", value: String(taskLimit(limit)))
        ])
    }
    static func task(_ id: Int) -> APIEndpoint { APIEndpoint("/api/tasks/\(id)") }
    static func taskToggle(_ id: Int) -> APIEndpoint { APIEndpoint("/api/tasks/\(id)/toggle") }
    static func taskComplete(_ id: Int) -> APIEndpoint { APIEndpoint("/api/tasks/\(id)/complete") }
    static func taskSnooze(_ id: Int) -> APIEndpoint { APIEndpoint("/api/tasks/\(id)/snooze") }

    static let notes = APIEndpoint("/api/notes")
    static func note(_ id: Int) -> APIEndpoint { APIEndpoint("/api/notes/\(id)") }
    static func notesSearch(_ query: String) -> APIEndpoint {
        APIEndpoint("/api/notes/search", query: [URLQueryItem(name: "q", value: query)])
    }
    static let noteTags = APIEndpoint("/api/notes/tags")
    static func noteRevisions(_ id: Int) -> APIEndpoint { APIEndpoint("/api/notes/\(id)/revisions") }
    static let journalToday = APIEndpoint("/api/journal/today")

    static let inbox = APIEndpoint("/api/inbox")
    static func ingestion(_ id: Int) -> APIEndpoint { APIEndpoint("/api/inbox/\(id)") }
    static func inboxConfirm(_ id: Int) -> APIEndpoint { APIEndpoint("/api/inbox/\(id)/confirm") }
    static func inboxCancel(_ id: Int) -> APIEndpoint { APIEndpoint("/api/inbox/\(id)/cancel") }

    static let financeCategories = APIEndpoint("/api/finance/categories")
    static func financeCategory(_ id: Int) -> APIEndpoint { APIEndpoint("/api/finance/categories/\(id)") }
    static let financeTransactions = APIEndpoint("/api/finance/transactions")
    static func financeTransactionsRange(from: String, to: String, limit: Int? = nil) -> APIEndpoint {
        APIEndpoint("/api/finance/transactions", query: dateRangeQuery(from: from, to: to, limit: limit))
    }
    static func financeTransaction(_ id: Int) -> APIEndpoint { APIEndpoint("/api/finance/transactions/\(id)") }
    static func financeSummary(month: String) -> APIEndpoint {
        APIEndpoint("/api/finance/summary", query: [URLQueryItem(name: "month", value: month)])
    }
    static func financeBudgets(month: String) -> APIEndpoint {
        APIEndpoint("/api/finance/budgets", query: [URLQueryItem(name: "month", value: month)])
    }
    static let financeRecurring = APIEndpoint("/api/finance/recurring")
    static func financeRecurring(_ id: Int) -> APIEndpoint { APIEndpoint("/api/finance/recurring/\(id)") }
    static let financeQuickAdd = APIEndpoint("/api/finance/quick-add")

    static let fitnessWorkouts = APIEndpoint("/api/fitness/workouts")
    static func fitnessWorkoutsRange(from: String, to: String, limit: Int? = nil) -> APIEndpoint {
        APIEndpoint("/api/fitness/workouts", query: dateRangeQuery(from: from, to: to, limit: limit))
    }
    static func fitnessWorkout(_ id: Int) -> APIEndpoint { APIEndpoint("/api/fitness/workouts/\(id)") }

    static let mealRecipes = APIEndpoint("/api/meal/recipes")
    static func mealRecipe(_ id: Int) -> APIEndpoint { APIEndpoint("/api/meal/recipes/\(id)") }
    static let mealPlans = APIEndpoint("/api/meal/plans")
    static func mealPlansRange(from: String, to: String, limit: Int? = nil) -> APIEndpoint {
        APIEndpoint("/api/meal/plans", query: dateRangeQuery(from: from, to: to, limit: limit))
    }
    static func mealPlan(_ id: Int) -> APIEndpoint { APIEndpoint("/api/meal/plans/\(id)") }

    static func weatherSearch(_ query: String) -> APIEndpoint {
        APIEndpoint("/api/dashboard/weather-search", query: [URLQueryItem(name: "q", value: query)])
    }

    private static func taskLimit(_ limit: Int) -> Int {
        min(max(limit, 1), maxTaskListLimit)
    }

    private static func dateRangeQuery(from: String, to: String, limit: Int?) -> [URLQueryItem] {
        var items = [
            URLQueryItem(name: "from", value: from),
            URLQueryItem(name: "to", value: to)
        ]
        if let limit {
            items.append(URLQueryItem(name: "limit", value: String(min(max(limit, 1), maxDateRangeLimit))))
        }
        return items
    }
}

protocol URLSessionDataLoading: Sendable {
    func data(for request: URLRequest) async throws -> (Data, URLResponse)
    func lines(for request: URLRequest) async throws -> (AsyncThrowingStream<String, Error>, URLResponse)
}

extension URLSession: URLSessionDataLoading {
    func lines(for request: URLRequest) async throws -> (AsyncThrowingStream<String, Error>, URLResponse) {
        let (bytes, response) = try await bytes(for: request)
        let stream = AsyncThrowingStream<String, Error> { continuation in
            let task = Task {
                do {
                    for try await line in bytes.lines {
                        continuation.yield(line)
                    }
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }
            continuation.onTermination = { @Sendable _ in
                task.cancel()
            }
        }
        return (stream, response)
    }
}

@MainActor
protocol APIClientProtocol: AnyObject, Sendable {
    var lastMetadata: APIResponseMetadata? { get }
    var lastRequestUsedCache: Bool { get }

    func get<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool?) async throws -> Response
    func getWithMetadata<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool?) async throws -> APIResult<Response>
    func cached<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> APIResult<Response>?
    func post<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response
    func post<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> Response
    func put<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response
    func patch<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response
    func delete(_ endpoint: APIEndpoint) async throws

    // MARK: - Desk Chat
    func streamAsk(_ payload: AskPayload) -> AsyncThrowingStream<DeskChatSSEEvent, Error>
    func listConversations() async throws -> [ConversationSummary]
    func getMessages(conversationId: Int, before: Int?, limit: Int) async throws -> [DeskChatMessage]
    func createConversation(title: String?) async throws -> ConversationSummary
}

extension APIClientProtocol {
    func get<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool? = nil) async throws -> Response {
        try await get(endpoint, cacheable: cacheable)
    }

    func getWithMetadata<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool? = nil) async throws -> APIResult<Response> {
        try await getWithMetadata(endpoint, cacheable: cacheable)
    }
}

@MainActor
final class APIClient: ObservableObject, APIClientProtocol {
    enum HTTPMethod: String {
        case get = "GET"
        case post = "POST"
        case put = "PUT"
        case patch = "PATCH"
        case delete = "DELETE"
    }

    let configuration: AppConfiguration
    private let session: any URLSessionDataLoading
    private var authSession: (any AuthSessionProviding)?
    private let encoder: JSONEncoder
    private var cache: OfflineCache?

    @Published private(set) var lastMetadata: APIResponseMetadata?

    var lastRequestUsedCache: Bool { lastMetadata?.isCached ?? false }

    init(configuration: AppConfiguration, session: (any URLSessionDataLoading)? = nil, authSession: (any AuthSessionProviding)? = nil) {
        self.configuration = configuration
        let sessionConfiguration = URLSessionConfiguration.default
        sessionConfiguration.httpCookieStorage = nil
        sessionConfiguration.httpCookieAcceptPolicy = .never
        sessionConfiguration.httpShouldSetCookies = false
        sessionConfiguration.requestCachePolicy = .reloadIgnoringLocalCacheData
        sessionConfiguration.timeoutIntervalForRequest = 30
        self.session = session ?? URLSession(configuration: sessionConfiguration)
        self.authSession = authSession
        self.encoder = JSONEncoder()
    }

    func attach(cache: OfflineCache) {
        self.cache = cache
    }

    func attach(authSession: (any AuthSessionProviding)?) {
        self.authSession = authSession
    }

    func get<Response: Decodable & Sendable>(_ path: String, query: [URLQueryItem] = [], cacheable: Bool? = nil) async throws -> Response {
        try await request(path, method: .get, query: query, body: Optional<Data>.none, response: Response.self, cacheable: cacheable)
    }

    func get<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool? = nil) async throws -> Response {
        try await get(endpoint.path, query: endpoint.query, cacheable: cacheable)
    }

    func getWithMetadata<Response: Decodable & Sendable>(_ path: String, query: [URLQueryItem] = [], cacheable: Bool? = nil) async throws -> APIResult<Response> {
        try await requestWithMetadata(path, method: .get, query: query, body: Optional<Data>.none, response: Response.self, cacheable: cacheable)
    }

    func getWithMetadata<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool? = nil) async throws -> APIResult<Response> {
        try await getWithMetadata(endpoint.path, query: endpoint.query, cacheable: cacheable)
    }

    func cached<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> APIResult<Response>? {
        let url = try makeURL(path: endpoint.path, query: endpoint.query)
        guard let cacheKey = await scopedCacheKey(for: url) else { return nil }
        let result: APIResult<Response>? = try await decodeCached(
            cacheKey: cacheKey,
            path: endpoint.path,
            statusCode: nil,
            message: "Showing cached data while refreshing."
        )
        if let result { lastMetadata = result.metadata }
        return result
    }

    func post<Response: Decodable & Sendable, Body: Encodable>(_ path: String, body: Body) async throws -> Response {
        try await request(path, method: .post, body: try encoder.encode(body), response: Response.self, cacheable: false)
    }

    func post<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        try await post(endpoint.path, body: body)
    }

    func post<Response: Decodable & Sendable>(_ path: String) async throws -> Response {
        try await request(path, method: .post, body: Optional<Data>.none, response: Response.self, cacheable: false)
    }

    func post<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> Response {
        try await post(endpoint.path)
    }

    func put<Response: Decodable & Sendable, Body: Encodable>(_ path: String, body: Body) async throws -> Response {
        try await request(path, method: .put, body: try encoder.encode(body), response: Response.self, cacheable: false)
    }

    func put<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        try await put(endpoint.path, body: body)
    }

    func patch<Response: Decodable & Sendable, Body: Encodable>(_ path: String, body: Body) async throws -> Response {
        try await request(path, method: .patch, body: try encoder.encode(body), response: Response.self, cacheable: false)
    }

    func patch<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        try await patch(endpoint.path, body: body)
    }

    func delete(_ path: String) async throws {
        let _: EmptyResponse = try await request(path, method: .delete, body: Optional<Data>.none, response: EmptyResponse.self, cacheable: false)
    }

    func delete(_ endpoint: APIEndpoint) async throws {
        try await delete(endpoint.path)
    }

    private func request<Response: Decodable & Sendable>(
        _ path: String,
        method: HTTPMethod,
        query: [URLQueryItem] = [],
        body: Data?,
        response responseType: Response.Type,
        cacheable: Bool? = nil
    ) async throws -> Response {
        try await requestWithMetadata(path, method: method, query: query, body: body, response: responseType, cacheable: cacheable).value
    }

    private func requestWithMetadata<Response: Decodable & Sendable>(
        _ path: String,
        method: HTTPMethod,
        query: [URLQueryItem] = [],
        body: Data?,
        response responseType: Response.Type,
        cacheable: Bool? = nil
    ) async throws -> APIResult<Response> {
        let url = try makeURL(path: path, query: query)
        var request = URLRequest(url: url)
        request.httpMethod = method.rawValue
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("YeneDesk-Native", forHTTPHeaderField: "X-YeneDesk-Client")
        request.setValue(configuration.deviceId, forHTTPHeaderField: "X-YeneDesk-Device-Id")
        if let accessToken = await authSession?.accessToken() {
            guard AppConfiguration.shouldAttachBearerToken(to: url) else {
                throw APIError.invalidConfiguration("Refusing to send a Supabase bearer token to an untrusted backend host.")
            }
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }
        if let activeConvId = configuration.activeConversationId {
            request.setValue(activeConvId, forHTTPHeaderField: "X-YeneDesk-Conversation-Id")
        }
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        let canUseCache = cacheable ?? (method == .get)
        let cacheKey = await scopedCacheKey(for: url)
        var attempt = 0

        while true {
            do {
                let (data, rawResponse) = try await session.data(for: request)
                try Self.checkCancellation()
                guard let httpResponse = rawResponse as? HTTPURLResponse else {
                    throw APIError.transport("The server did not return an HTTP response.")
                }

                guard (200...299).contains(httpResponse.statusCode) else {
                    if shouldRetry(statusCode: httpResponse.statusCode, method: method, attempt: attempt) {
                        attempt += 1
                        continue
                    }
                    if canUseCache,
                       let cacheKey,
                       let cached: APIResult<Response> = try await decodeCached(cacheKey: cacheKey, path: path, statusCode: httpResponse.statusCode, message: "Server returned \(httpResponse.statusCode). Showing the last cached snapshot.") {
                        lastMetadata = cached.metadata
                        return cached
                    }
                    let serverError = makeServerError(data: data, status: httpResponse.statusCode)
                    if case .unauthorized = serverError {
                        await authSession?.handleUnauthorized()
                    }
                    throw serverError
                }

                let value: Response
                do {
                    value = try await Self.decode(responseType, from: data)
                } catch {
                    if canUseCache,
                       let cacheKey,
                       !Self.isCancellation(error),
                       let cached: APIResult<Response> = try await decodeCached(cacheKey: cacheKey, path: path, statusCode: httpResponse.statusCode, message: "Server response changed. Showing the last readable snapshot.") {
                        lastMetadata = cached.metadata
                        return cached
                    }
                    throw error
                }
                if canUseCache, let cacheKey { cache?.store(data, forKey: cacheKey) }
                let metadata = APIResponseMetadata(path: path, source: .live, receivedAt: Date(), cachedAt: nil, statusCode: httpResponse.statusCode, message: nil)
                lastMetadata = metadata
                return APIResult(value: value, metadata: metadata)
            } catch {
                if Self.isCancellation(error) { throw CancellationError() }
                if shouldRetry(error: error, method: method, attempt: attempt) {
                    attempt += 1
                    continue
                }
                if let apiError = error as? APIError {
                    if canUseCache,
                       let cacheKey,
                       apiError.isTransportLike,
                       let cached: APIResult<Response> = try await decodeCached(cacheKey: cacheKey, path: path, statusCode: nil, message: "Backend unavailable. Showing cached data from the last successful refresh.") {
                        lastMetadata = cached.metadata
                        return cached
                    }
                    throw apiError
                }
                if canUseCache,
                   let cacheKey,
                   let cached: APIResult<Response> = try await decodeCached(cacheKey: cacheKey, path: path, statusCode: nil, message: "Backend unavailable. Showing cached data from the last successful refresh.") {
                    lastMetadata = cached.metadata
                    return cached
                }
                throw APIError.transport(Self.describeTransportError(error, url: url))
            }
        }
    }

    private static func describeTransportError(_ error: Error, url: URL) -> String {
        let nsError = error as NSError
        let detail = "URL: \(url.absoluteString)\nError: \(nsError.domain) \(nsError.code)"
        if let reason = nsError.localizedFailureReason, !reason.isEmpty {
            return "\(error.localizedDescription)\n\(reason)\n\(detail)"
        }
        return "\(error.localizedDescription)\n\(detail)"
    }

    private func scopedCacheKey(for url: URL) async -> String? {
        guard let ownerId = await authSession?.userId(),
              !ownerId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return nil
        }
        return "user:\(ownerId):\(url.absoluteString)"
    }

    private func decodeCached<Response: Decodable & Sendable>(cacheKey: String, path: String, statusCode: Int?, message: String?) async throws -> APIResult<Response>? {
        guard let cached = cache?.entry(forKey: cacheKey) else { return nil }
        do {
            let value = try await Self.decode(Response.self, from: cached.payload)
            return APIResult(
                value: value,
                metadata: APIResponseMetadata(path: path, source: .cache, receivedAt: Date(), cachedAt: cached.createdAt, statusCode: statusCode, message: message)
            )
        } catch {
            throw APIError.decoding(error.localizedDescription)
        }
    }

    private func makeServerError(data: Data, status: Int) -> APIError {
        if status == 401 { return .unauthorized }
        if let decoded = try? JSONDecoder().decode(ServerErrorResponse.self, from: data), let message = decoded.error {
            let details = decoded.details?.compactMap { detail -> String? in
                let location = detail.field ?? detail.path?.joined(separator: ".")
                guard let detailMessage = detail.message?.nilIfBlank else { return nil }
                return location.map { "\($0): \(detailMessage)" } ?? detailMessage
            }
            let composed = ([message] + (details ?? [])).joined(separator: "\n")
            return .server(status: status, message: composed)
        }
        if let text = String(data: data, encoding: .utf8), !text.isEmpty {
            return .server(status: status, message: text)
        }
        return .server(status: status, message: "Request failed with status \(status).")
    }

    private nonisolated static func decode<Response: Decodable & Sendable>(_ responseType: Response.Type, from data: Data) async throws -> Response {
        if Response.self == EmptyResponse.self {
            return EmptyResponse() as! Response
        }
        guard !data.isEmpty else { throw APIError.emptyResponse }
        return try await Task.detached(priority: .utility) {
            do {
                return try JSONDecoder().decode(responseType, from: data)
            } catch let error as APIError {
                throw error
            } catch {
                throw APIError.decoding(error.localizedDescription)
            }
        }.value
    }

    private nonisolated static func checkCancellation() throws {
        if Task.isCancelled { throw CancellationError() }
    }

    private nonisolated static func isCancellation(_ error: Error) -> Bool {
        RefreshSupport.isCancellation(error)
    }

    private func shouldRetry(statusCode: Int, method: HTTPMethod, attempt: Int) -> Bool {
        method == .get && attempt == 0 && [502, 503, 504].contains(statusCode)
    }

    private func shouldRetry(error: Error, method: HTTPMethod, attempt: Int) -> Bool {
        guard method == .get, attempt == 0, !Self.isCancellation(error) else { return false }
        if let apiError = error as? APIError {
            switch apiError {
            case .transport:
                return true
            case .invalidConfiguration, .invalidURL, .unauthorized, .server, .decoding, .emptyResponse:
                return false
            }
        }
        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain {
            return nsError.code != NSURLErrorCancelled
        }
        return true
    }

    func makeURL(path: String, query: [URLQueryItem]) throws -> URL {
        let baseURL = try configuration.normalizedBaseURL()
        guard var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else {
            throw APIError.invalidURL
        }

        let basePath = components.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let requestedPath = path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        components.path = ([basePath, requestedPath].filter { !$0.isEmpty }).joined(separator: "/")
        if !components.path.hasPrefix("/") { components.path = "/" + components.path }
        if !query.isEmpty {
            components.queryItems = (components.queryItems ?? []) + query
        }

        guard let finalURL = components.url else { throw APIError.invalidURL }
        return finalURL
    }

    // MARK: - Desk Chat Implementation

    private struct TokenDelta: Codable {
        var delta: String
    }
    
    private struct ToolCallDelta: Codable {
        var toolCall: ToolCallDetail
        
        enum CodingKeys: String, CodingKey {
            case toolCall = "tool_call"
        }
    }
    
    private struct ToolCallDetail: Codable {
        var name: String
    }

    private struct ErrorDelta: Codable {
        var error: String?
        var message: String?
    }

    func streamAsk(_ payload: AskPayload) -> AsyncThrowingStream<DeskChatSSEEvent, Error> {
        AsyncThrowingStream { continuation in
            let task = Task {
                do {
                    let url = try makeURL(path: "/api/ai/ask", query: [])
                    var request = URLRequest(url: url)
                    request.httpMethod = "POST"
                    request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                    request.setValue("YeneDesk-Native", forHTTPHeaderField: "X-YeneDesk-Client")
                    request.setValue(configuration.deviceId, forHTTPHeaderField: "X-YeneDesk-Device-Id")
                    if let accessToken = await authSession?.accessToken() {
                        guard AppConfiguration.shouldAttachBearerToken(to: url) else {
                            throw APIError.invalidConfiguration("Refusing to send a Supabase bearer token to an untrusted backend host.")
                        }
                        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
                    }
                    if let activeConvId = configuration.activeConversationId {
                        request.setValue(activeConvId, forHTTPHeaderField: "X-YeneDesk-Conversation-Id")
                    }
                    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                    request.httpBody = try encoder.encode(payload)
                    
                    let (lines, response) = try await session.lines(for: request)
                    
                    guard let httpResponse = response as? HTTPURLResponse else {
                        throw APIError.transport("Invalid response type")
                    }
                    
                    guard httpResponse.statusCode == 200 else {
                        if httpResponse.statusCode == 401 {
                            await authSession?.handleUnauthorized()
                            throw APIError.unauthorized
                        }
                        throw APIError.server(status: httpResponse.statusCode, message: "SSE connection failed")
                    }

                    let contentType = httpResponse.value(forHTTPHeaderField: "Content-Type")?.lowercased() ?? ""
                    if !contentType.isEmpty && !contentType.contains("text/event-stream") {
                        var dataString = ""
                        for try await line in lines {
                            dataString += line
                        }
                        guard let data = dataString.data(using: .utf8) else {
                            throw APIError.transport("AI response was not valid UTF-8")
                        }
                        if let errorPayload = try? JSONDecoder().decode(ErrorDelta.self, from: data),
                           let message = errorPayload.error ?? errorPayload.message {
                            continuation.yield(DeskChatSSEEvent(kind: .error(message)))
                            continuation.finish(throwing: APIError.transport(message))
                            return
                        }
                        let donePayload = try JSONDecoder().decode(DonePayload.self, from: data)
                        continuation.yield(DeskChatSSEEvent(kind: .done(donePayload)))
                        continuation.finish()
                        return
                    }
                    
                    var currentEvent: String?
                    var sawDone = false
                    for try await line in lines {
                        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
                        if trimmed.isEmpty {
                            currentEvent = nil
                            continue
                        }

                        if trimmed.hasPrefix("event:") {
                            currentEvent = String(trimmed.dropFirst(6)).trimmingCharacters(in: .whitespacesAndNewlines)
                            continue
                        }
                        
                        if trimmed.hasPrefix("data:") {
                            let dataString = trimmed.dropFirst(5).trimmingCharacters(in: .whitespacesAndNewlines)
                            if let data = dataString.data(using: .utf8) {
                                if currentEvent == "token", let tokenData = try? JSONDecoder().decode(TokenDelta.self, from: data) {
                                    continuation.yield(DeskChatSSEEvent(kind: .token(tokenData.delta)))
                                } else if currentEvent == "tool_call", let toolData = try? JSONDecoder().decode(ToolCallDelta.self, from: data) {
                                    continuation.yield(DeskChatSSEEvent(kind: .toolCall(name: toolData.toolCall.name)))
                                } else if currentEvent == "done", let donePayload = try? JSONDecoder().decode(DonePayload.self, from: data) {
                                    sawDone = true
                                    continuation.yield(DeskChatSSEEvent(kind: .done(donePayload)))
                                    break
                                } else if currentEvent == "error" {
                                    let errorPayload = try? JSONDecoder().decode(ErrorDelta.self, from: data)
                                    let message = errorPayload?.error ?? errorPayload?.message ?? "AI stream failed"
                                    continuation.yield(DeskChatSSEEvent(kind: .error(message)))
                                    continuation.finish(throwing: APIError.transport(message))
                                    return
                                }
                            }
                        }
                    }
                    guard sawDone else {
                        continuation.finish(throwing: APIError.transport("SSE stream ended before completion"))
                        return
                    }
                    continuation.finish()
                } catch {
                    continuation.yield(DeskChatSSEEvent(kind: .error(error.localizedDescription)))
                    continuation.finish(throwing: error)
                }
            }
            continuation.onTermination = { @Sendable _ in
                task.cancel()
            }
        }
    }

    func listConversations() async throws -> [ConversationSummary] {
        let res: ConversationListResponse = try await get(APIEndpoints.aiConversations)
        return res.conversations
    }

    func getMessages(conversationId: Int, before: Int? = nil, limit: Int = 50) async throws -> [DeskChatMessage] {
        let res: MessageListResponse = try await get(APIEndpoints.aiConversationMessages(conversationId, before: before, limit: limit))
        return res.messages
    }

    func createConversation(title: String? = nil) async throws -> ConversationSummary {
        struct CreateBody: Encodable {
            var title: String?
        }
        let res: ConversationCreateResponse = try await post(APIEndpoints.aiNewConversation, body: CreateBody(title: title))
        return res.conversation
    }
}

extension APIError {
    var isTransportLike: Bool {
        switch self {
        case .transport:
            return true
        case .emptyResponse, .decoding, .invalidConfiguration, .invalidURL, .unauthorized, .server:
            return false
        }
    }
}
