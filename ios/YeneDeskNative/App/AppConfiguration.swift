import Combine
import Foundation

@MainActor
final class AppConfiguration: ObservableObject {
    private enum Keys {
        static let baseURL = "baseURL"
        static let allowLocalNetworkHTTP = "allowLocalNetworkHTTP"
    }

    private let defaults: UserDefaults

    @Published var baseURLString: String {
        didSet { defaults.set(baseURLString, forKey: Keys.baseURL) }
    }

    @Published var allowLocalNetworkHTTP: Bool {
        didSet { defaults.set(allowLocalNetworkHTTP, forKey: Keys.allowLocalNetworkHTTP) }
    }

    init(defaultBaseURL: String = "http://localhost:3010", defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.baseURLString = defaults.string(forKey: Keys.baseURL) ?? defaultBaseURL
        self.allowLocalNetworkHTTP = defaults.object(forKey: Keys.allowLocalNetworkHTTP) as? Bool ?? true
    }

    var hasBaseURL: Bool {
        (try? normalizedBaseURL()) != nil
    }

    func normalizedBaseURL(from override: String? = nil, allowLocalNetworkHTTPOverride: Bool? = nil) throws -> URL {
        let candidate = sanitizedBaseURL(override ?? baseURLString)

        guard !candidate.isEmpty,
              let url = URL(string: candidate),
              let scheme = url.scheme?.lowercased(),
              let host = url.host,
              !host.isEmpty else {
            throw APIError.invalidConfiguration("Enter a valid local backend URL, for example http://localhost:3010.")
        }

        guard scheme == "https" || isAllowedDevelopmentHTTP(host: host, scheme: scheme, allowLocalNetworkHTTPOverride: allowLocalNetworkHTTPOverride) else {
            throw APIError.invalidConfiguration("Use HTTPS for remote servers, or enable Local Development for localhost, .local, or private LAN addresses.")
        }

        return url
    }

    func validateBaseURL(_ value: String, allowLocalNetworkHTTPOverride: Bool? = nil) -> String {
        do {
            let url = try normalizedBaseURL(from: value, allowLocalNetworkHTTPOverride: allowLocalNetworkHTTPOverride)
            if url.scheme?.lowercased() == "http" { return "Local development server allowed" }
            return "Secure backend URL"
        } catch {
            return error.localizedDescription
        }
    }

    func saveBaseURL(_ value: String) {
        baseURLString = sanitizedBaseURL(value)
    }

    func saveConnection(baseURL: String, allowLocalNetworkHTTP: Bool) {
        self.allowLocalNetworkHTTP = allowLocalNetworkHTTP
        saveBaseURL(baseURL)
    }

    private func sanitizedBaseURL(_ value: String) -> String {
        value
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }

    private func isAllowedDevelopmentHTTP(host: String, scheme: String, allowLocalNetworkHTTPOverride: Bool? = nil) -> Bool {
        guard scheme == "http" else { return false }
        if host == "localhost" || host == "127.0.0.1" || host == "::1" { return true }
        guard allowLocalNetworkHTTPOverride ?? allowLocalNetworkHTTP else { return false }
        return host.isPrivateIPv4Address || host.hasSuffix(".local")
    }
}

extension String {
    var nilIfBlank: String? {
        let trimmed = trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    var isPrivateIPv4Address: Bool {
        let parts = split(separator: ".").compactMap { Int($0) }
        guard parts.count == 4, parts.allSatisfy({ (0...255).contains($0) }) else { return false }
        if parts[0] == 10 { return true }
        if parts[0] == 192 && parts[1] == 168 { return true }
        if parts[0] == 172 && (16...31).contains(parts[1]) { return true }
        return false
    }
}
