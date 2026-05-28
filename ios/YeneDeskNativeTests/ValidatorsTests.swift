import XCTest
@testable import YeneDeskNative

final class ValidatorsTests: XCTestCase {
    func testNoteValidationRequiresTitle() {
        XCTAssertFalse(Validators.validateNote(title: "").isEmpty)
        XCTAssertTrue(Validators.validateNote(title: "Title").isEmpty)
    }

    func testTransactionValidationRequiresCategoryPositiveAmountAndDate() {
        let errors = Validators.validateTransaction(categoryId: nil, amount: 0, date: "")
        XCTAssertEqual(errors.count, 3)
        XCTAssertTrue(Validators.validateTransaction(categoryId: 1, amount: 9.99, date: "2026-04-30").isEmpty)
    }
}

@MainActor
final class ProductionHardeningTests: XCTestCase {
    private func isolatedDefaults(_ name: String = #function) -> UserDefaults {
        let suiteName = "YeneDeskNativeTests.\(name).\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defaults.removePersistentDomain(forName: suiteName)
        return defaults
    }

    func testDashboardContextToleratesMissingFields() throws {
        let context = try JSONDecoder().decode(DashboardContext.self, from: Data("{}".utf8))
        XCTAssertEqual(context.weather.condition, "Unavailable")
        XCTAssertFalse(context.quote.text.isEmpty)
    }

    func testLocalDevelopmentURLPolicyAllowsLANWhenEnabled() {
        let configuration = AppConfiguration(defaults: isolatedDefaults())
        XCTAssertNoThrow(try configuration.normalizedBaseURL(from: "http://localhost:3010"))
        XCTAssertThrowsError(try configuration.normalizedBaseURL(from: "http://192.168.1.20:3010", allowLocalNetworkHTTPOverride: false))
        XCTAssertNoThrow(try configuration.normalizedBaseURL(from: "http://192.168.1.20:3010", allowLocalNetworkHTTPOverride: true))
    }

    func testAPIClientPreservesBaseURLQueryItems() throws {
        let configuration = AppConfiguration(defaults: isolatedDefaults())
        configuration.saveBaseURL("https://desk.example.com/app?tenant=alpha")
        let client = APIClient(configuration: configuration)

        let url = try client.makeURL(path: "/api/tasks", query: [URLQueryItem(name: "completed", value: "false")])

        let components = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false))
        XCTAssertEqual(components.path, "/app/api/tasks")
        XCTAssertEqual(components.queryItems, [
            URLQueryItem(name: "tenant", value: "alpha"),
            URLQueryItem(name: "completed", value: "false")
        ])
    }

    func testConfigurationAllowsExplicitDebugLocalBackend() throws {
        let configuration = AppConfiguration(defaultBaseURL: "http://localhost:3010", defaults: isolatedDefaults())

        XCTAssertEqual(configuration.baseURLString, "http://localhost:3010")
        XCTAssertNoThrow(try configuration.normalizedBaseURL())
        configuration.saveConnection(baseURL: "http://127.0.0.1:3010", allowLocalNetworkHTTP: true)
        XCTAssertEqual(configuration.baseURLString, "http://127.0.0.1:3010")
    }

    func testReleaseBearerTokensArePinnedToProductionAPIHost() throws {
        let productionURL = try XCTUnwrap(URL(string: "https://api.yenedesk.com/api/tasks"))
        let customURL = try XCTUnwrap(URL(string: "https://desk.example.com/api/tasks"))
        let localURL = try XCTUnwrap(URL(string: "http://127.0.0.1:3010/api/tasks"))

        XCTAssertTrue(AppConfiguration.shouldAttachBearerToken(to: productionURL, enforceProductionPinning: true))
        XCTAssertFalse(AppConfiguration.shouldAttachBearerToken(to: customURL, enforceProductionPinning: true))
        XCTAssertFalse(AppConfiguration.shouldAttachBearerToken(to: localURL, enforceProductionPinning: true))
    }

    func testNativeSignupAndResetUseProtectedWebFlow() async throws {
        let auth = SupabaseAuthStore(
            configuration: SupabaseMobileConfiguration(
                url: URL(string: "https://project-ref.supabase.co"),
                publishableKey: "sb_publishable_test",
                authWebURL: URL(string: "https://app.yenedesk.com/login")
            ),
            keychain: KeychainStore(service: "YeneDeskNativeTests.\(#function).\(UUID().uuidString)")
        )

        await auth.signUp(email: "new@example.com", password: "Password1!")
        XCTAssertEqual(auth.lastError, "Open the YeneDesk web account page to create an account.")

        await auth.sendPasswordReset(email: "new@example.com")
        XCTAssertEqual(auth.lastError, "Open the YeneDesk web account page to reset your password.")
    }

    func testConfiguredAuthWebFlowIsProductionHTTPS() throws {
        let authURLString = try XCTUnwrap(Bundle.main.object(forInfoDictionaryKey: "YeneDeskAuthWebURL") as? String)
        let authURL = try XCTUnwrap(URL(string: authURLString))

        XCTAssertEqual(authURL.scheme, "https")
        XCTAssertEqual(authURL.host, "app.yenedesk.com")
    }

    func testIntegrationStatusPrefersCloudPerUserConfig() throws {
        let json = """
        {
          "ai": { "configured": false, "provider": "openai", "model": null, "baseURL": null, "apiKeyConfigured": false, "apiKeyEnvName": "OPENAI_API_KEY" },
          "telegram": { "configured": false, "botTokenSet": false, "allowedUserIdSet": true, "webhookSecretSet": true, "appBaseUrlSet": true },
          "user": {
            "ai": { "configured": true, "provider": "anthropic", "adapter": "anthropic", "model": "claude-4", "baseURL": "https://api.anthropic.com", "apiKeyConfigured": true },
            "telegram": { "configured": true, "botTokenSet": true, "botUsername": "yenedesk_bot" }
          }
        }
        """

        let config = try JSONDecoder().decode(IntegrationConfig.self, from: Data(json.utf8))

        XCTAssertTrue(config.ai.configured)
        XCTAssertEqual(config.ai.provider, "anthropic")
        XCTAssertEqual(config.ai.model, "claude-4")
        XCTAssertTrue(config.telegram.configured)
        XCTAssertTrue(config.telegram.botTokenSet)
        XCTAssertEqual(config.telegram.botUsername, "yenedesk_bot")
        XCTAssertFalse(config.telegram.webhookSecretSet)
    }

    func testCaptureInterpreterRoutesDailyInputs() throws {
        XCTAssertEqual(CaptureInterpreter.inferKind(from: "Paid 18 for lunch"), .expense)
        XCTAssertEqual(try CaptureInterpreter.amount(from: "Paid €18.50 for lunch"), 18.50, accuracy: 0.001)
        XCTAssertEqual(CaptureInterpreter.inferKind(from: "Call Alex tomorrow"), .task)
        XCTAssertEqual(CaptureInterpreter.inferDueDate(from: "Call Alex tomorrow"), DateUtilities.localDateString(DateUtilities.addingDays(1)))
        XCTAssertEqual(CaptureInterpreter.inferKind(from: "Ran 30 min"), .workout)
        XCTAssertEqual(CaptureInterpreter.minutes(from: "Ran 30 min"), 30)
    }
}


@MainActor
final class OfflineCaptureDraftTests: XCTestCase {
    func testOfflineCaptureDraftStoreRoundTripsAndClears() {
        OfflineCaptureStore.clear()
        OfflineCaptureStore.append(.init(kind: .task, title: "", body: "Call Alex tomorrow", dueDate: "2026-05-02"))
        let drafts = OfflineCaptureStore.load()
        XCTAssertEqual(drafts.count, 1)
        XCTAssertEqual(drafts.first?.kind, .task)
        XCTAssertEqual(drafts.first?.body, "Call Alex tomorrow")
        OfflineCaptureStore.clear()
        XCTAssertTrue(OfflineCaptureStore.load().isEmpty)
    }
}
