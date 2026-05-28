import Foundation

protocol AuthSessionProviding: AnyObject, Sendable {
    func accessToken() async -> String?
    func userId() async -> String?
    func handleUnauthorized() async
}

struct SupabaseMobileConfiguration: Sendable {
    var url: URL?
    var publishableKey: String
    var authWebURL: URL?

    static func fromBundle(_ bundle: Bundle = .main) -> SupabaseMobileConfiguration {
        let urlString = (bundle.object(forInfoDictionaryKey: "YeneDeskSupabaseURL") as? String) ?? ""
        let key = (bundle.object(forInfoDictionaryKey: "YeneDeskSupabasePublishableKey") as? String) ?? ""
        let authWebURLString = (bundle.object(forInfoDictionaryKey: "YeneDeskAuthWebURL") as? String) ?? "https://app.yenedesk.com/login"
        return SupabaseMobileConfiguration(url: URL(string: urlString), publishableKey: key, authWebURL: URL(string: authWebURLString))
    }

    var isConfigured: Bool {
        url != nil && !publishableKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

struct SupabaseSession: Codable, Equatable, Sendable {
    var accessToken: String
    var refreshToken: String?
    var expiresAt: Date
    var userId: String?
    var userEmail: String?

    var needsRefresh: Bool {
        Date().addingTimeInterval(60) >= expiresAt
    }
}

@MainActor
final class SupabaseAuthStore: ObservableObject, AuthSessionProviding {
    enum Phase: Equatable {
        case loading
        case signedOut
        case signedIn
    }

    @Published private(set) var phase: Phase = .loading
    @Published private(set) var session: SupabaseSession?
    @Published private(set) var lastError: String?

    private let configuration: SupabaseMobileConfiguration
    private let keychain: KeychainStore
    private let urlSession: URLSession
    private let sessionAccount = "supabase-session"

    init(
        configuration: SupabaseMobileConfiguration = .fromBundle(),
        keychain: KeychainStore = KeychainStore(),
        urlSession: URLSession = .shared
    ) {
        self.configuration = configuration
        self.keychain = keychain
        self.urlSession = urlSession
    }

    var isConfigured: Bool { configuration.isConfigured }
    var isSignedIn: Bool { phase == .signedIn && session != nil }
    var authWebURL: URL { configuration.authWebURL ?? URL(string: "https://app.yenedesk.com/login")! }

    func bootstrap() {
        guard configuration.isConfigured else {
            phase = .signedOut
            return
        }

        do {
            if let data = try keychain.data(for: sessionAccount) {
                session = try JSONDecoder().decode(SupabaseSession.self, from: data)
                phase = .signedIn
            } else {
                phase = .signedOut
            }
        } catch {
            try? keychain.remove(account: sessionAccount)
            lastError = nil
            phase = .signedOut
        }
    }

    func signIn(email: String, password: String) async {
        await performAuthAction {
            let response: TokenResponse = try await request(
                path: "/auth/v1/token",
                query: [URLQueryItem(name: "grant_type", value: "password")],
                body: ["email": email, "password": password]
            )
            try persist(response.session)
        }
    }

    func signUp(email: String, password: String) async {
        _ = (email, password)
        lastError = "Open the YeneDesk web account page to create an account."
        if session == nil { phase = .signedOut }
    }

    func sendPasswordReset(email: String) async {
        _ = email
        lastError = "Open the YeneDesk web account page to reset your password."
        if session == nil { phase = .signedOut }
    }

    func signOut() async {
        do {
            if let accessToken = session?.accessToken {
                _ = try? await requestWithoutDecoding(
                    path: "/auth/v1/logout",
                    method: "POST",
                    query: [URLQueryItem(name: "scope", value: "global")],
                    bearerToken: accessToken,
                    body: EmptyAuthRequest()
                )
            }
            try keychain.remove(account: sessionAccount)
        } catch {
            lastError = error.localizedDescription
        }
        session = nil
        phase = .signedOut
    }

    nonisolated func accessToken() async -> String? {
        await refreshSessionIfNeeded()
        return await MainActor.run {
            session?.accessToken
        }
    }

    nonisolated func userId() async -> String? {
        return await MainActor.run {
            session?.userId
        }
    }

    nonisolated func handleUnauthorized() async {
        await signOut()
    }

    private func performAuthAction(_ action: () async throws -> Void) async {
        guard configuration.isConfigured else {
            lastError = "Supabase is not configured for this build."
            phase = .signedOut
            return
        }

        lastError = nil
        do {
            try await action()
        } catch {
            lastError = error.localizedDescription
            if session == nil { phase = .signedOut }
        }
    }

    private func persist(_ nextSession: SupabaseSession) throws {
        let data = try JSONEncoder().encode(nextSession)
        try keychain.set(data, for: sessionAccount)
        session = nextSession
        phase = .signedIn
    }

    private func refreshSessionIfNeeded() async {
        guard configuration.isConfigured,
              let currentSession = session,
              currentSession.needsRefresh,
              let refreshToken = currentSession.refreshToken,
              !refreshToken.isEmpty else {
            return
        }

        do {
            let response: TokenResponse = try await request(
                path: "/auth/v1/token",
                query: [URLQueryItem(name: "grant_type", value: "refresh_token")],
                body: ["refresh_token": refreshToken]
            )
            try persist(response.session)
            lastError = nil
        } catch {
            lastError = error.localizedDescription
            session = nil
            phase = .signedOut
            try? keychain.remove(account: sessionAccount)
        }
    }

    private func request<Response: Decodable>(
        path: String,
        query: [URLQueryItem] = [],
        body: [String: String]
    ) async throws -> Response {
        try await request(path: path, query: query, body: EncodableDictionary(body))
    }

    private func request<Response: Decodable, Body: Encodable>(
        path: String,
        query: [URLQueryItem] = [],
        body: Body
    ) async throws -> Response {
        let data = try await requestWithoutDecoding(path: path, query: query, body: body)
        if Response.self == EmptyAuthResponse.self {
            return EmptyAuthResponse() as! Response
        }
        return try JSONDecoder().decode(Response.self, from: data)
    }

    private func requestWithoutDecoding<Body: Encodable>(
        path: String,
        method: String = "POST",
        query: [URLQueryItem] = [],
        bearerToken: String? = nil,
        body: Body
    ) async throws -> Data {
        guard let baseURL = configuration.url,
              var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else {
            throw APIError.invalidConfiguration("Supabase is not configured for this build.")
        }

        components.path = path
        components.queryItems = query.isEmpty ? nil : query
        guard let url = components.url else { throw APIError.invalidURL }

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue(configuration.publishableKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let bearerToken {
            request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = try JSONEncoder().encode(body)

        let (data, response) = try await urlSession.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.transport("Supabase Auth did not return an HTTP response.")
        }
        guard (200...299).contains(httpResponse.statusCode) else {
            if let error = try? JSONDecoder().decode(SupabaseAuthError.self, from: data) {
                throw APIError.server(status: httpResponse.statusCode, message: error.message)
            }
            throw APIError.server(status: httpResponse.statusCode, message: "Supabase Auth request failed.")
        }
        return data
    }
}

private struct EncodableDictionary: Encodable {
    var values: [String: String]

    init(_ values: [String: String]) {
        self.values = values
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: DynamicCodingKey.self)
        for (key, value) in values {
            try container.encode(value, forKey: DynamicCodingKey(stringValue: key))
        }
    }
}

private struct DynamicCodingKey: CodingKey {
    var stringValue: String
    var intValue: Int?

    init(stringValue: String) {
        self.stringValue = stringValue
    }

    init?(intValue: Int) {
        self.stringValue = String(intValue)
        self.intValue = intValue
    }
}

private struct EmptyAuthRequest: Encodable {}
private struct EmptyAuthResponse: Decodable {}

private struct SupabaseAuthError: Decodable {
    var message: String
}

private struct TokenResponse: Decodable {
    var accessToken: String?
    var refreshToken: String?
    var expiresIn: TimeInterval?
    var user: UserResponse?

    var optionalSession: SupabaseSession? {
        guard let accessToken else { return nil }
        return SupabaseSession(
            accessToken: accessToken,
            refreshToken: refreshToken,
            expiresAt: Date().addingTimeInterval(expiresIn ?? 3600),
            userId: user?.id,
            userEmail: user?.email
        )
    }

    var session: SupabaseSession {
        get throws {
            guard let session = optionalSession else {
                throw APIError.unauthorized
            }
            return session
        }
    }

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case expiresIn = "expires_in"
        case user
    }
}

private struct UserResponse: Decodable {
    var id: String?
    var email: String?
}
