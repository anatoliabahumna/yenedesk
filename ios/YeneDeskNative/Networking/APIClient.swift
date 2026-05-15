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
    static let ready = APIEndpoint("/api/ready")
    static let health = APIEndpoint("/api/health")
    static let dashboardSummary = APIEndpoint("/api/dashboard/summary")
    static let dashboardReview = APIEndpoint("/api/dashboard/review")
    static let dashboardAsk = APIEndpoint("/api/dashboard/ask")
    static let weatherLocation = APIEndpoint("/api/dashboard/weather-location")
    static let integrationStatus = APIEndpoint("/api/integrations/status")
    static let telegramWebhook = APIEndpoint("/api/integrations/telegram/webhook")

    static let tasks = APIEndpoint("/api/tasks")
    static func tasks(view: String, query: String? = nil, limit: Int? = nil) -> APIEndpoint {
        var items = [URLQueryItem(name: "view", value: view)]
        if let query, !query.isEmpty { items.append(URLQueryItem(name: "q", value: query)) }
        if let limit { items.append(URLQueryItem(name: "limit", value: String(limit))) }
        return APIEndpoint("/api/tasks", query: items)
    }
    static func tasks(completed: Bool, limit: Int) -> APIEndpoint {
        APIEndpoint("/api/tasks", query: [
            URLQueryItem(name: "completed", value: completed ? "true" : "false"),
            URLQueryItem(name: "limit", value: String(limit))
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
    static func fitnessWorkout(_ id: Int) -> APIEndpoint { APIEndpoint("/api/fitness/workouts/\(id)") }

    static let mealRecipes = APIEndpoint("/api/meal/recipes")
    static func mealRecipe(_ id: Int) -> APIEndpoint { APIEndpoint("/api/meal/recipes/\(id)") }
    static let mealPlans = APIEndpoint("/api/meal/plans")
    static func mealPlan(_ id: Int) -> APIEndpoint { APIEndpoint("/api/meal/plans/\(id)") }

    static func weatherSearch(_ query: String) -> APIEndpoint {
        APIEndpoint("/api/dashboard/weather-search", query: [URLQueryItem(name: "q", value: query)])
    }
}

@MainActor
final class APIClient: ObservableObject {
    enum HTTPMethod: String {
        case get = "GET"
        case post = "POST"
        case put = "PUT"
        case patch = "PATCH"
        case delete = "DELETE"
    }

    private let configuration: AppConfiguration
    private let session: URLSession
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder
    private var cache: OfflineCache?

    @Published private(set) var lastMetadata: APIResponseMetadata?

    var lastRequestUsedCache: Bool { lastMetadata?.isCached ?? false }

    init(configuration: AppConfiguration) {
        self.configuration = configuration
        let sessionConfiguration = URLSessionConfiguration.default
        sessionConfiguration.httpCookieStorage = nil
        sessionConfiguration.httpCookieAcceptPolicy = .never
        sessionConfiguration.httpShouldSetCookies = false
        sessionConfiguration.requestCachePolicy = .reloadIgnoringLocalCacheData
        sessionConfiguration.timeoutIntervalForRequest = 30
        self.session = URLSession(configuration: sessionConfiguration)
        self.decoder = JSONDecoder()
        self.encoder = JSONEncoder()
    }

    func attach(cache: OfflineCache) {
        self.cache = cache
    }

    func get<Response: Decodable>(_ path: String, query: [URLQueryItem] = [], cacheable: Bool? = nil) async throws -> Response {
        try await request(path, method: .get, query: query, body: Optional<Data>.none, response: Response.self, cacheable: cacheable)
    }

    func get<Response: Decodable>(_ endpoint: APIEndpoint, cacheable: Bool? = nil) async throws -> Response {
        try await get(endpoint.path, query: endpoint.query, cacheable: cacheable)
    }

    func getWithMetadata<Response: Decodable>(_ path: String, query: [URLQueryItem] = [], cacheable: Bool? = nil) async throws -> APIResult<Response> {
        try await requestWithMetadata(path, method: .get, query: query, body: Optional<Data>.none, response: Response.self, cacheable: cacheable)
    }

    func getWithMetadata<Response: Decodable>(_ endpoint: APIEndpoint, cacheable: Bool? = nil) async throws -> APIResult<Response> {
        try await getWithMetadata(endpoint.path, query: endpoint.query, cacheable: cacheable)
    }

    func post<Response: Decodable, Body: Encodable>(_ path: String, body: Body) async throws -> Response {
        try await request(path, method: .post, body: try encoder.encode(body), response: Response.self, cacheable: false)
    }

    func post<Response: Decodable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        try await post(endpoint.path, body: body)
    }

    func post<Response: Decodable>(_ path: String) async throws -> Response {
        try await request(path, method: .post, body: Optional<Data>.none, response: Response.self, cacheable: false)
    }

    func post<Response: Decodable>(_ endpoint: APIEndpoint) async throws -> Response {
        try await post(endpoint.path)
    }

    func put<Response: Decodable, Body: Encodable>(_ path: String, body: Body) async throws -> Response {
        try await request(path, method: .put, body: try encoder.encode(body), response: Response.self, cacheable: false)
    }

    func put<Response: Decodable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        try await put(endpoint.path, body: body)
    }

    func patch<Response: Decodable, Body: Encodable>(_ path: String, body: Body) async throws -> Response {
        try await request(path, method: .patch, body: try encoder.encode(body), response: Response.self, cacheable: false)
    }

    func patch<Response: Decodable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        try await patch(endpoint.path, body: body)
    }

    func delete(_ path: String) async throws {
        let _: EmptyResponse = try await request(path, method: .delete, body: Optional<Data>.none, response: EmptyResponse.self, cacheable: false)
    }

    func delete(_ endpoint: APIEndpoint) async throws {
        try await delete(endpoint.path)
    }

    private func request<Response: Decodable>(
        _ path: String,
        method: HTTPMethod,
        query: [URLQueryItem] = [],
        body: Data?,
        response responseType: Response.Type,
        cacheable: Bool? = nil
    ) async throws -> Response {
        try await requestWithMetadata(path, method: method, query: query, body: body, response: responseType, cacheable: cacheable).value
    }

    private func requestWithMetadata<Response: Decodable>(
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
        request.setValue("YeneDesk-Native-Local", forHTTPHeaderField: "X-YeneDesk-Client")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        let canUseCache = cacheable ?? (method == .get)
        let cacheKey = url.absoluteString

        do {
            let (data, rawResponse) = try await session.data(for: request)
            guard let httpResponse = rawResponse as? HTTPURLResponse else {
                throw APIError.transport("The server did not return an HTTP response.")
            }

            guard (200...299).contains(httpResponse.statusCode) else {
                if canUseCache,
                   let cached: APIResult<Response> = try decodeCached(cacheKey: cacheKey, path: path, statusCode: httpResponse.statusCode, message: "Server returned \(httpResponse.statusCode). Showing the last cached snapshot.") {
                    lastMetadata = cached.metadata
                    return cached
                }
                throw makeServerError(data: data, status: httpResponse.statusCode)
            }

            if canUseCache { cache?.store(data, forKey: cacheKey) }
            let value: Response
            if Response.self == EmptyResponse.self {
                value = EmptyResponse() as! Response
            } else {
                guard !data.isEmpty else { throw APIError.emptyResponse }
                do {
                    value = try decoder.decode(Response.self, from: data)
                } catch {
                    if canUseCache,
                       let cached: APIResult<Response> = try decodeCached(cacheKey: cacheKey, path: path, statusCode: httpResponse.statusCode, message: "Server response changed. Showing the last readable snapshot.") {
                        lastMetadata = cached.metadata
                        return cached
                    }
                    throw APIError.decoding(error.localizedDescription)
                }
            }
            let metadata = APIResponseMetadata(path: path, source: .live, receivedAt: Date(), cachedAt: nil, statusCode: httpResponse.statusCode, message: nil)
            lastMetadata = metadata
            return APIResult(value: value, metadata: metadata)
        } catch let error as APIError {
            if canUseCache,
               error.isTransportLike,
               let cached: APIResult<Response> = try decodeCached(cacheKey: cacheKey, path: path, statusCode: nil, message: "Backend unavailable. Showing cached data from the last successful refresh.") {
                lastMetadata = cached.metadata
                return cached
            }
            throw error
        } catch {
            if canUseCache,
               let cached: APIResult<Response> = try decodeCached(cacheKey: cacheKey, path: path, statusCode: nil, message: "Backend unavailable. Showing cached data from the last successful refresh.") {
                lastMetadata = cached.metadata
                return cached
            }
            throw APIError.transport(error.localizedDescription)
        }
    }

    private func decodeCached<Response: Decodable>(cacheKey: String, path: String, statusCode: Int?, message: String?) throws -> APIResult<Response>? {
        guard let cached = cache?.entry(forKey: cacheKey) else { return nil }
        do {
            let value = try decoder.decode(Response.self, from: cached.payload)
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
        if let decoded = try? decoder.decode(ServerErrorResponse.self, from: data), let message = decoded.error {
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
}

extension APIError {
    var isTransportLike: Bool {
        switch self {
        case .transport, .emptyResponse, .decoding:
            return true
        case .invalidConfiguration, .invalidURL, .unauthorized, .server:
            return false
        }
    }
}
