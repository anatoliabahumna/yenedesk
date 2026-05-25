import XCTest
@testable import YeneDeskNative

@MainActor
final class RedesignFlowTests: XCTestCase {
    override func tearDown() {
        OfflineCaptureStore.clear()
        super.tearDown()
    }

    func testModulesStateRefreshAndSetEnabledRoundTripSettings() async {
        let api = RedesignAPIClient()
        let modules = ModulesState()
        DataChangeBus.shared.resetForTesting()

        await modules.refresh(api: api)
        XCTAssertEqual(modules.snapshot, .none)

        await modules.setEnabled(.finance, true, api: api)

        XCTAssertTrue(modules.finance)
        XCTAssertEqual(api.putEndpoints.map(\.path), [APIEndpoints.settings.path])
        XCTAssertEqual(api.settings[ModuleKind.finance.settingKey], true)
        XCTAssertEqual(DataChangeBus.shared.lastChange, .settings)
    }

    func testModuleToggleDoesNotOverwriteUnrelatedModuleFromSettingsResponse() async {
        let api = RedesignAPIClient()
        let modules = ModulesState()

        await modules.setEnabled(.fitness, true, api: api)
        api.overrideSettingsResponse = SettingsResponse(values: [
            ModuleKind.finance.settingKey: .bool(true),
            ModuleKind.fitness.settingKey: .bool(false),
            ModuleKind.meal.settingKey: .bool(false)
        ])
        await modules.setEnabled(.finance, true, api: api)

        XCTAssertTrue(modules.finance)
        XCTAssertTrue(modules.fitness)
    }

    func testEnableAfterCaptureOnlyWritesWhenModuleWasHidden() async {
        let api = RedesignAPIClient()
        let modules = ModulesState()

        let didEnable = await modules.enableAfterCaptureIfNeeded(.fitness, api: api)
        let secondEnable = await modules.enableAfterCaptureIfNeeded(.fitness, api: api)

        XCTAssertTrue(didEnable)
        XCTAssertFalse(secondEnable)
        XCTAssertTrue(modules.fitness)
        XCTAssertEqual(api.putEndpoints.count, 1)
    }

    func testTodayRefreshUsesOnlyDashboardSummary() async {
        let api = RedesignAPIClient()
        let viewModel = TodayViewModel(api: api)
        OfflineCaptureStore.clear()

        await viewModel.refresh()

        XCTAssertEqual(api.metadataEndpoints.map(\.path), [APIEndpoints.dashboardSummary.path])
        XCTAssertEqual(api.moduleGETCount, 0)
        XCTAssertNil(viewModel.errorMessage)
    }

    func testCachedDashboardBannerDoesNotFlashDuringLiveRefresh() {
        let api = RedesignAPIClient()
        let viewModel = TodayViewModel(api: api)
        let metadata = APIResponseMetadata(
            path: APIEndpoints.dashboardSummary.path,
            source: .cache,
            receivedAt: Date(),
            cachedAt: Date(),
            statusCode: nil,
            message: nil
        )

        viewModel.sync = SyncSnapshot(sections: [.from(metadata, id: "dashboard", title: "Dashboard snapshot")], lastCompletedAt: Date())
        viewModel.isLoading = true

        XCTAssertFalse(viewModel.showingCachedData)

        viewModel.isLoading = false

        XCTAssertTrue(viewModel.showingCachedData)
    }

    func testTodayRefreshReportsModulesEnabledByOfflineReplay() async {
        let api = RedesignAPIClient()
        let viewModel = TodayViewModel(api: api)
        OfflineCaptureStore.clear()
        OfflineCaptureStore.append(.init(kind: .expense, title: "", body: "spent 12.50 on coffee", dueDate: nil))

        await viewModel.refresh()

        XCTAssertEqual(viewModel.consumeReplayedEnabledModules(), [.finance])
        XCTAssertTrue(OfflineCaptureStore.load().isEmpty)
        XCTAssertEqual(api.postEndpoints.map(\.path).filter { $0 == APIEndpoints.financeTransactions.path }.count, 1)
    }

    func testOverlappingTodayRefreshesReplayOfflineDraftOnce() async {
        let api = RedesignAPIClient()
        api.financePostDelay = 100_000_000
        let viewModel = TodayViewModel(api: api)
        OfflineCaptureStore.clear()
        OfflineCaptureStore.append(.init(kind: .expense, title: "", body: "spent 12.50 on coffee", dueDate: nil))

        async let first: Void = viewModel.refresh()
        async let second: Void = viewModel.refresh()
        _ = await (first, second)

        XCTAssertEqual(viewModel.consumeReplayedEnabledModules(), [.finance])
        XCTAssertTrue(OfflineCaptureStore.load().isEmpty)
        XCTAssertEqual(api.postEndpoints.map(\.path).filter { $0 == APIEndpoints.financeTransactions.path }.count, 1)
    }

    func testReviewSkipsSecondaryModuleFetchesWhenDisabled() async {
        let api = RedesignAPIClient()
        let viewModel = ReviewViewModel(api: api)

        await viewModel.refresh(enabledModules: .none)

        XCTAssertEqual(api.moduleGETCount, 0)
        XCTAssertTrue(viewModel.transactions.isEmpty)
        XCTAssertTrue(viewModel.workouts.isEmpty)
        XCTAssertTrue(viewModel.mealPlans.isEmpty)
        XCTAssertNil(viewModel.errorMessage)
    }

    func testReviewFetchesOnlyEnabledSecondaryModules() async {
        let api = RedesignAPIClient()
        let viewModel = ReviewViewModel(api: api)

        await viewModel.refresh(enabledModules: ModuleFlags(finance: true, fitness: false, meal: true))

        XCTAssertEqual(api.count(for: APIEndpoints.financeTransactions.path), 1)
        XCTAssertEqual(api.count(for: APIEndpoints.fitnessWorkouts.path), 0)
        XCTAssertEqual(api.count(for: APIEndpoints.mealPlans.path), 1)
        XCTAssertEqual(viewModel.summary.spendThisWeek, 12.50)
        XCTAssertEqual(viewModel.summary.mealsPlanned, 1)
        XCTAssertNil(viewModel.errorMessage)
    }

    func testCaptureOutcomeEnablesModuleToastFlow() async throws {
        let api = RedesignAPIClient()
        let capture = CaptureTabViewModel(api: api)
        let modules = ModulesState()

        let outcome = try await capture.save(type: .expense, title: "", body: "spent 12.50 on coffee", dueDate: nil)
        let didEnable = await modules.enableAfterCaptureIfNeeded(outcome.enabledModule!, api: api)
        capture.showModuleEnabledToast(outcome.enabledModule!)

        XCTAssertEqual(outcome.enabledModule, .finance)
        XCTAssertTrue(didEnable)
        XCTAssertTrue(modules.finance)
        XCTAssertEqual(capture.message, "Finance added · manage in Settings")
    }

    func testIncomeDraftActionEncodesAsExpenseWithIncomeCategoryKind() throws {
        let action = DraftAction.expense(amount: 120, date: "2026-05-18", categoryName: "Salary", categoryKind: .income, note: "May pay")
        let data = try JSONEncoder().encode(action)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])

        XCTAssertEqual(json["kind"] as? String, "expense")
        XCTAssertEqual(json["category_kind"] as? String, "income")
    }

    func testIngestionDecodesMultipleEnabledModulesAndScalarFallback() throws {
        let multiData = Data(#"{"id":1,"draft_actions":[],"enabledModules":["finance","meal"]}"#.utf8)
        let scalarData = Data(#"{"id":2,"draft_actions":[],"enabledModule":"fitness"}"#.utf8)

        let multi = try JSONDecoder().decode(Ingestion.self, from: multiData)
        let scalar = try JSONDecoder().decode(Ingestion.self, from: scalarData)

        XCTAssertEqual(multi.enabledModules, [.finance, .meal])
        XCTAssertEqual(scalar.enabledModules, [.fitness])
    }
}

@MainActor
final class RedesignAPIClient: APIClientProtocol {
    var lastMetadata: APIResponseMetadata?
    var lastRequestUsedCache: Bool { lastMetadata?.isCached ?? false }
    var settings: [String: Bool] = [
        ModuleKind.finance.settingKey: false,
        ModuleKind.fitness.settingKey: false,
        ModuleKind.meal.settingKey: false
    ]
    var metadataEndpoints: [APIEndpoint] = []
    var getEndpoints: [APIEndpoint] = []
    var postEndpoints: [APIEndpoint] = []
    var putEndpoints: [APIEndpoint] = []
    var overrideSettingsResponse: SettingsResponse?
    var financePostDelay: UInt64 = 0
    private var endpointCounts: [String: Int] = [:]

    var moduleGETCount: Int {
        count(for: APIEndpoints.financeTransactions.path) +
        count(for: APIEndpoints.fitnessWorkouts.path) +
        count(for: APIEndpoints.mealPlans.path)
    }

    func count(for path: String) -> Int {
        endpointCounts[path, default: 0]
    }

    func get<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool?) async throws -> Response {
        getEndpoints.append(endpoint)
        record(endpoint)
        if endpoint == APIEndpoints.settings {
            return settingsResponse() as! Response
        }
        if endpoint == APIEndpoints.financeCategories {
            return [FinanceCategory(id: 1, name: "Capture", kind: .expense, createdAt: nil)] as! Response
        }
        throw APIError.transport("Unexpected GET \(endpoint.path)")
    }

    func getWithMetadata<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, cacheable: Bool?) async throws -> APIResult<Response> {
        metadataEndpoints.append(endpoint)
        record(endpoint)
        switch endpoint.path {
        case APIEndpoints.dashboardSummary.path:
            return result(DashboardSummaryResponse(), endpoint: endpoint) as! APIResult<Response>
        case APIEndpoints.tasks.path:
            return result([TaskItem](), endpoint: endpoint) as! APIResult<Response>
        case APIEndpoints.notes.path:
            return result([Note](), endpoint: endpoint) as! APIResult<Response>
        case APIEndpoints.inbox.path:
            return result(InboxResponse(pending: [], recent: []), endpoint: endpoint) as! APIResult<Response>
        case APIEndpoints.financeTransactions.path:
            return result([FinanceTransaction(id: 1, categoryId: 1, amount: 12.50, date: DateUtilities.localDateString(), note: "Coffee", createdAt: nil, categoryName: "Capture", categoryKind: .expense)], endpoint: endpoint) as! APIResult<Response>
        case APIEndpoints.fitnessWorkouts.path:
            return result([Workout](), endpoint: endpoint) as! APIResult<Response>
        case APIEndpoints.mealPlans.path:
            return result([MealPlan(id: 1, date: DateUtilities.localDateString(), type: .lunch, recipeId: nil, note: "Lunch", createdAt: nil, recipeTitle: nil, recipeIngredients: nil, recipeSteps: nil)], endpoint: endpoint) as! APIResult<Response>
        default:
            throw APIError.transport("Unexpected metadata GET \(endpoint.path)")
        }
    }

    func cached<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> APIResult<Response>? {
        nil
    }

    func post<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        postEndpoints.append(endpoint)
        switch endpoint.path {
        case APIEndpoints.financeTransactions.path:
            if financePostDelay > 0 { try? await Task.sleep(nanoseconds: financePostDelay) }
            return FinanceTransaction(id: 1, categoryId: 1, amount: 12.50, date: DateUtilities.localDateString(), note: "Coffee", createdAt: nil, categoryName: "Capture", categoryKind: .expense) as! Response
        case APIEndpoints.financeCategories.path:
            return FinanceCategory(id: 1, name: "Capture", kind: .expense, createdAt: nil) as! Response
        default:
            throw APIError.transport("Unexpected POST \(endpoint.path)")
        }
    }

    func post<Response: Decodable & Sendable>(_ endpoint: APIEndpoint) async throws -> Response {
        throw APIError.transport("Unexpected POST \(endpoint.path)")
    }

    func put<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        putEndpoints.append(endpoint)
        guard endpoint == APIEndpoints.settings else {
            throw APIError.transport("Unexpected PUT \(endpoint.path)")
        }
        if let payload = body as? SettingsPayload {
            settings.merge(payload.values) { _, new in new }
        }
        return (overrideSettingsResponse ?? settingsResponse()) as! Response
    }

    func patch<Response: Decodable & Sendable, Body: Encodable>(_ endpoint: APIEndpoint, body: Body) async throws -> Response {
        throw APIError.transport("Unexpected PATCH \(endpoint.path)")
    }

    func delete(_ endpoint: APIEndpoint) async throws {
        throw APIError.transport("Unexpected DELETE \(endpoint.path)")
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

    private func settingsResponse() -> SettingsResponse {
        SettingsResponse(values: settings.mapValues { .bool($0) })
    }

    private func result<Value: Sendable>(_ value: Value, endpoint: APIEndpoint) -> APIResult<Value> {
        let metadata = APIResponseMetadata(path: endpoint.path, source: .live, receivedAt: Date(), cachedAt: nil, statusCode: 200, message: nil)
        lastMetadata = metadata
        return APIResult(value: value, metadata: metadata)
    }

    private func record(_ endpoint: APIEndpoint) {
        endpointCounts[endpoint.path, default: 0] += 1
    }
}
