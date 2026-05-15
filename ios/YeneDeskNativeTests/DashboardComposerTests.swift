import XCTest
@testable import YeneDeskNative

final class DashboardComposerTests: XCTestCase {
    func testPrioritySeparatesNowAndLater() {
        let today = DateUtilities.localDateString()
        let tomorrow = DateUtilities.localDateString(DateUtilities.addingDays(1))
        let overdue = DateUtilities.localDateString(DateUtilities.addingDays(-1))
        let tasks = [
            TaskItem(id: 1, content: "Overdue", isCompleted: false, dueDate: overdue, type: .reminder, createdAt: "", updatedAt: ""),
            TaskItem(id: 2, content: "Today", isCompleted: false, dueDate: today, type: .focus, createdAt: "", updatedAt: ""),
            TaskItem(id: 3, content: "Tomorrow", isCompleted: false, dueDate: tomorrow, type: .general, createdAt: "", updatedAt: ""),
            TaskItem(id: 4, content: "Done", isCompleted: true, dueDate: today, type: .general, createdAt: "", updatedAt: "")
        ]

        let sections = DashboardComposer.buildPrioritySections(openTasks: tasks.filter { !$0.isCompleted }, completedTasks: tasks.filter { $0.isCompleted })
        XCTAssertEqual(sections.now.map(\.content), ["Overdue", "Today"])
        XCTAssertEqual(sections.later.map(\.content), ["Tomorrow"])
    }

    func testSignalsAggregateWeeklyData() {
        let today = DateUtilities.localDateString()
        let transactions = [FinanceTransaction(id: 1, categoryId: 1, amount: 12.5, date: today, note: "Lunch", createdAt: nil, categoryName: "Food", categoryKind: .expense)]
        let workouts = [Workout(id: 1, date: today, type: "Run", durationMinutes: 30, caloriesBurned: 200, steps: 3000, note: "", createdAt: nil)]
        let plans = [MealPlan(id: 1, date: today, type: .lunch, recipeId: nil, note: "Soup", createdAt: nil)]

        let signals = DashboardComposer.buildSignals(inbox: InboxResponse(pending: [makeIngestion(id: 1), makeIngestion(id: 2)], recent: []), transactions: transactions, workouts: workouts, meals: plans)
        XCTAssertEqual(signals.inboxPending, 2)
        XCTAssertEqual(signals.spendThisWeek, 12.5)
        XCTAssertEqual(signals.workoutMinutes, 30)
        XCTAssertEqual(signals.plannedMeals, 1)
    }
    private func makeIngestion(id: Int) -> Ingestion {
        Ingestion(
            id: id,
            provider: "telegram",
            providerUserId: "1",
            providerChatId: "1",
            providerMessageId: "\(id)",
            rawText: "Capture",
            draftActions: [],
            status: "pending",
            previewMessageId: nil,
            errorMessage: nil,
            createdAt: nil,
            expiresAt: nil,
            appliedAt: nil
        )
    }

}
