import Combine
import Foundation
import SwiftUI

@MainActor
final class ReviewViewModel: ObservableObject {
    struct ReviewSummary {
        var spendThisWeek: Double = 0
        var workoutCount: Int = 0
        var workoutMinutes: Int = 0
        var mealsPlanned: Int = 0
        var noteCount: Int = 0
        var inboxPending: Int = 0
        var carryoverCount: Int = 0
    }

    @Published var summary = ReviewSummary()
    @Published var carryoverTasks: [TaskItem] = []
    @Published var completedTasks: [TaskItem] = []
    @Published var recentNotes: [Note] = []
    @Published var workouts: [Workout] = []
    @Published var mealPlans: [MealPlan] = []
    @Published var transactions: [FinanceTransaction] = []
    @Published var inboxPending: [Ingestion] = []
    @Published var highlights: [String] = []
    @Published var gaps: [String] = []
    @Published var sync = SyncSnapshot()
    @Published var isLoading = false
    @Published var errorMessage: String?

    private let api: any APIClientProtocol
    private var refreshGate = RefreshGate()

    init(api: any APIClientProtocol) { self.api = api }

    var hasContent: Bool {
        summary.carryoverCount > 0 ||
        summary.noteCount > 0 ||
        summary.workoutCount > 0 ||
        summary.mealsPlanned > 0 ||
        summary.inboxPending > 0 ||
        !highlights.isEmpty ||
        !gaps.isEmpty ||
        !transactions.isEmpty
    }

    func refresh(enabledModules: ModuleFlags = .all) async {
        let generation = refreshGate.begin()
        let shouldBlockUI = !hasContent
        isLoading = shouldBlockUI
        errorMessage = nil
        defer {
            if refreshGate.isCurrent(generation) { isLoading = false }
        }

        let now = Date()
        let endpoints = ReviewEndpointSet(now: now)

        if let cached = try? await cachedSources(now: now, enabledModules: enabledModules) {
            apply(cached.response, sync: cached.sync, message: cached.message, generation: generation, animated: false)
            if refreshGate.isCurrent(generation) { isLoading = false }
        }

        do {
            async let open: APIResult<[TaskItem]> = api.getWithMetadata(endpoints.openTasks)
            async let completed: APIResult<[TaskItem]> = api.getWithMetadata(endpoints.completedTasks)
            async let notes: APIResult<[Note]> = api.getWithMetadata(APIEndpoints.notes)
            async let transactions: APIResult<[FinanceTransaction]>? = fetch(endpoints.transactions, enabled: enabledModules.finance)
            async let workouts: APIResult<[Workout]>? = fetch(endpoints.workouts, enabled: enabledModules.fitness)
            async let meals: APIResult<[MealPlan]>? = fetch(endpoints.meals, enabled: enabledModules.meal)
            async let inbox: APIResult<InboxResponse> = api.getWithMetadata(APIEndpoints.inbox)

            let (openResult, completedResult, notesResult, transactionsResult, workoutsResult, mealsResult, inboxResult) = try await (
                open,
                completed,
                notes,
                transactions,
                workouts,
                meals,
                inbox
            )
            let sources = ReviewSources(
                open: openResult,
                completed: completedResult,
                notes: notesResult,
                transactions: transactionsResult,
                workouts: workoutsResult,
                meals: mealsResult,
                inbox: inboxResult,
                now: now
            )
            apply(sources.response, sync: sources.sync, message: sources.message, generation: generation, animated: true)
        } catch {
            guard refreshGate.isCurrent(generation), !RefreshSupport.isCancellation(error) else { return }
            sync = SyncSnapshot(sections: [.failed("review", title: "Review summary", message: error.localizedDescription)], lastCompletedAt: Date())
            errorMessage = error.localizedDescription
        }
    }

    private func apply(_ response: ReviewSummaryResponse, sync: SyncSnapshot, message: String?, generation: Int, animated: Bool) {
        guard refreshGate.isCurrent(generation) else { return }
        let update = {
            self.apply(response)
        }
        if animated {
            withAnimation(.spring(response: 0.45, dampingFraction: 0.86)) {
                update()
            }
        } else {
            update()
        }
        self.sync = sync
        errorMessage = message
    }

    private func apply(_ response: ReviewSummaryResponse) {
        summary = ReviewSummary(
            spendThisWeek: response.summary.spendThisWeek,
            workoutCount: response.summary.workoutCount,
            workoutMinutes: response.summary.workoutMinutes,
            mealsPlanned: response.summary.mealsPlanned,
            noteCount: response.summary.noteCount,
            inboxPending: response.summary.inboxPending,
            carryoverCount: response.summary.carryoverCount
        )
        carryoverTasks = response.carryoverTasks
        completedTasks = response.completedTasks
        recentNotes = response.recentNotes
        transactions = response.transactions
        workouts = response.workouts
        mealPlans = response.mealPlans
        inboxPending = response.inboxPending
        highlights = response.highlights
        gaps = response.gaps
    }

    private func fetch<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, enabled: Bool) async throws -> APIResult<Response>? {
        guard enabled else { return nil }
        return try await api.getWithMetadata(endpoint)
    }

    private func cached<Response: Decodable & Sendable>(_ endpoint: APIEndpoint, enabled: Bool) async throws -> APIResult<Response>? {
        guard enabled else { return nil }
        return try await api.cached(endpoint)
    }

    private func cachedSources(now: Date = Date(), enabledModules: ModuleFlags = .all) async throws -> ReviewSources? {
        let endpoints = ReviewEndpointSet(now: now)
        async let cachedOpen: APIResult<[TaskItem]>? = api.cached(endpoints.openTasks)
        async let cachedCompleted: APIResult<[TaskItem]>? = api.cached(endpoints.completedTasks)
        async let cachedNotes: APIResult<[Note]>? = api.cached(APIEndpoints.notes)
        async let cachedTransactions: APIResult<[FinanceTransaction]>? = cached(endpoints.transactions, enabled: enabledModules.finance)
        async let cachedWorkouts: APIResult<[Workout]>? = cached(endpoints.workouts, enabled: enabledModules.fitness)
        async let cachedMeals: APIResult<[MealPlan]>? = cached(endpoints.meals, enabled: enabledModules.meal)
        async let cachedInbox: APIResult<InboxResponse>? = api.cached(APIEndpoints.inbox)

        guard
            let open = try await cachedOpen,
            let completed = try await cachedCompleted,
            let notes = try await cachedNotes,
            let inbox = try await cachedInbox
        else {
            return nil
        }
        let transactions = try await cachedTransactions
        let workouts = try await cachedWorkouts
        let meals = try await cachedMeals
        if enabledModules.finance && transactions == nil { return nil }
        if enabledModules.fitness && workouts == nil { return nil }
        if enabledModules.meal && meals == nil { return nil }
        return ReviewSources(
            open: open,
            completed: completed,
            notes: notes,
            transactions: transactions,
            workouts: workouts,
            meals: meals,
            inbox: inbox,
            now: now
        )
    }
}

private struct ReviewEndpointSet {
    let openTasks: APIEndpoint
    let completedTasks: APIEndpoint
    let transactions: APIEndpoint
    let workouts: APIEndpoint
    let meals: APIEndpoint

    init(now: Date) {
        let week = DateUtilities.weekRange(containing: now)
        let from = DateUtilities.localDateString(week.start)
        let to = DateUtilities.localDateString(week.end)
        openTasks = APIEndpoints.tasks(completed: false, limit: APIEndpoints.maxTaskListLimit)
        completedTasks = APIEndpoints.tasks(view: "done", limit: APIEndpoints.maxTaskListLimit)
        transactions = APIEndpoints.financeTransactionsRange(from: from, to: to, limit: 100)
        workouts = APIEndpoints.fitnessWorkoutsRange(from: from, to: to, limit: 100)
        meals = APIEndpoints.mealPlansRange(from: from, to: to, limit: 100)
    }
}

private struct ReviewSources {
    var open: APIResult<[TaskItem]>
    var completed: APIResult<[TaskItem]>
    var notes: APIResult<[Note]>
    var transactions: APIResult<[FinanceTransaction]>?
    var workouts: APIResult<[Workout]>?
    var meals: APIResult<[MealPlan]>?
    var inbox: APIResult<InboxResponse>
    var now: Date

    var response: ReviewSummaryResponse {
        ReviewComposer.compose(
            openTasks: open.value,
            completedTasks: completed.value,
            notes: notes.value,
            transactions: transactions?.value ?? [],
            workouts: workouts?.value ?? [],
            mealPlans: meals?.value ?? [],
            inbox: inbox.value,
            now: now
        )
    }

    var sync: SyncSnapshot {
        var sections: [SyncSectionState] = [
            .from(open.metadata, id: "openTasks", title: "Open tasks"),
            .from(completed.metadata, id: "completedTasks", title: "Completed tasks"),
            .from(notes.metadata, id: "notes", title: "Notes"),
            .from(inbox.metadata, id: "inbox", title: "Inbox")
        ]
        if let transactions {
            sections.append(.from(transactions.metadata, id: "transactions", title: "Transactions"))
        }
        if let workouts {
            sections.append(.from(workouts.metadata, id: "workouts", title: "Movement"))
        }
        if let meals {
            sections.append(.from(meals.metadata, id: "meals", title: "Meals"))
        }
        return SyncSnapshot(sections: sections, lastCompletedAt: Date())
    }

    var message: String? {
        let metadata: [APIResponseMetadata?] = [
            open.metadata,
            completed.metadata,
            notes.metadata,
            transactions?.metadata,
            workouts?.metadata,
            meals?.metadata,
            inbox.metadata
        ]
        return metadata
            .compactMap { $0?.message }
            .first
    }
}
