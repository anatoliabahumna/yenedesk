import Combine
import Foundation

@MainActor
final class AppConfiguration: ObservableObject {
    enum DistributionChannel: String {
        case debug
        case testFlight
        case appStore
    }

    private enum Keys {
        static let baseURL = "baseURL"
        static let allowLocalNetworkHTTP = "allowLocalNetworkHTTP"
    }

    private let defaults: UserDefaults
    static let trustedProductionAPIHosts: Set<String> = ["api.yenedesk.com"]

    @Published var baseURLString: String {
        didSet { defaults.set(baseURLString, forKey: Keys.baseURL) }
    }

    @Published var allowLocalNetworkHTTP: Bool {
        didSet { defaults.set(allowLocalNetworkHTTP, forKey: Keys.allowLocalNetworkHTTP) }
    }

    init(defaultBaseURL: String? = nil, defaults: UserDefaults = .standard) {
        self.defaults = defaults
        let defaultBaseURL = defaultBaseURL ?? AppConfiguration.defaultProductionBaseURL()
        let savedBaseURL = defaults.string(forKey: Keys.baseURL)
        let resolvedBaseURL = AppConfiguration.migratedBaseURL(savedBaseURL ?? defaultBaseURL, fallback: defaultBaseURL)
        if savedBaseURL != resolvedBaseURL {
            defaults.set(resolvedBaseURL, forKey: Keys.baseURL)
        }
        self.baseURLString = resolvedBaseURL
        self.allowLocalNetworkHTTP = defaults.object(forKey: Keys.allowLocalNetworkHTTP) as? Bool ?? AppConfiguration.defaultAllowLocalNetworkHTTP()
    }

    var hasBaseURL: Bool {
        (try? normalizedBaseURL()) != nil
    }

    var deviceId: String {
        if let cached = defaults.string(forKey: "yenedesk_device_id") {
            return cached
        }
        let id = UUID().uuidString.lowercased()
        defaults.set(id, forKey: "yenedesk_device_id")
        return id
    }

    var activeConversationId: String? {
        get { defaults.string(forKey: "yenedesk_active_conv") }
        set { defaults.set(newValue, forKey: "yenedesk_active_conv") }
    }

    func normalizedBaseURL(from override: String? = nil, allowLocalNetworkHTTPOverride: Bool? = nil) throws -> URL {
        let candidate = sanitizedBaseURL(override ?? baseURLString)

        guard !candidate.isEmpty,
              let url = URL(string: candidate),
              let scheme = url.scheme?.lowercased(),
              let host = url.host,
              !host.isEmpty else {
            throw APIError.invalidConfiguration("Enter a valid backend URL, for example https://api.yenedesk.com.")
        }

        guard scheme == "https" || isAllowedDevelopmentHTTP(host: host, scheme: scheme, allowLocalNetworkHTTPOverride: allowLocalNetworkHTTPOverride) else {
            throw APIError.invalidConfiguration("Use HTTPS for remote servers, or enable Local Development for localhost, .local, private LAN, or Tailscale addresses.")
        }

        if Self.enforcesProductionHostPinning && !Self.isTrustedProductionAPIURL(url) {
            throw APIError.invalidConfiguration("Release builds can connect only to the YeneDesk production API.")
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

    private static func defaultProductionBaseURL() -> String {
        if let value = Bundle.main.object(forInfoDictionaryKey: "YeneDeskAPIBaseURL") as? String,
           !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return value
        }
        return "https://api.yenedesk.com"
    }

    private static func defaultAllowLocalNetworkHTTP() -> Bool {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }

    static var enforcesProductionHostPinning: Bool {
        distributionChannel != .debug
    }

    static var distributionChannel: DistributionChannel {
        #if DEBUG
        return .debug
        #elseif TESTFLIGHT
        return .testFlight
        #else
        return .appStore
        #endif
    }

    static func isTrustedProductionAPIURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased() else {
            return false
        }
        return trustedProductionAPIHosts.contains(host)
    }

    static func shouldAttachBearerToken(to url: URL, enforceProductionPinning: Bool = enforcesProductionHostPinning) -> Bool {
        !enforceProductionPinning || isTrustedProductionAPIURL(url)
    }

    private static func migratedBaseURL(_ value: String, fallback: String) -> String {
        let trimmed = value
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              let host = url.host?.lowercased() else {
            return trimmed
        }
        if host == "anatolis-macbook-pro.tailb8b5c1.ts.net" {
            if scheme == "https", url.port == 8443 { return fallback }
            if scheme == "http", url.port == 3010 || url.port == 3011 { return fallback }
        }
        if host == "100.121.127.46", scheme == "http", url.port == 3010 { return fallback }
        return trimmed
    }

    private func isAllowedDevelopmentHTTP(host: String, scheme: String, allowLocalNetworkHTTPOverride: Bool? = nil) -> Bool {
        guard scheme == "http" else { return false }
        if host == "localhost" || host == "127.0.0.1" || host == "::1" { return true }
        guard allowLocalNetworkHTTPOverride ?? allowLocalNetworkHTTP else { return false }
        return host.isPrivateIPv4Address || host.isTailscaleIPv4Address || host.isAllowedTailnetHost || host.hasSuffix(".local")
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

    var isTailscaleIPv4Address: Bool {
        let parts = split(separator: ".").compactMap { Int($0) }
        guard parts.count == 4, parts.allSatisfy({ (0...255).contains($0) }) else { return false }
        return parts[0] == 100 && (64...127).contains(parts[1])
    }

    var isAllowedTailnetHost: Bool {
        #if DEBUG
        lowercased() == "anatolis-macbook-pro.tailb8b5c1.ts.net"
        #else
        false
        #endif
    }
}
