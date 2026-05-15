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

    private let api: APIClient

    init(api: APIClient) { self.api = api }

    func refresh() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let result: APIResult<ReviewSummaryResponse> = try await api.getWithMetadata(APIEndpoints.dashboardReview)
            withAnimation(.spring(response: 0.45, dampingFraction: 0.86)) {
                apply(result.value)
            }
            sync = SyncSnapshot(sections: [.from(result.metadata, id: "review", title: "Review summary")], lastCompletedAt: Date())
            errorMessage = result.metadata.message
        } catch {
            sync = SyncSnapshot(sections: [.failed("review", title: "Review summary", message: error.localizedDescription)], lastCompletedAt: Date())
            errorMessage = error.localizedDescription
        }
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
}
