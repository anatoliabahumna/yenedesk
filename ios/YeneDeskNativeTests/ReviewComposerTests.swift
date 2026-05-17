import XCTest
@testable import YeneDeskNative

final class ReviewComposerTests: XCTestCase {
    func testComposesWeeklyReviewFromExistingEndpointModels() throws {
        let now = try XCTUnwrap(DateUtilities.parseDateLike("2026-05-13"))
        let response = ReviewComposer.compose(
            openTasks: [
                task(id: 1, content: "Carry over", completed: false, dueDate: "2026-05-12", updatedAt: "2026-05-12T08:00:00Z"),
                task(id: 2, content: "Later", completed: false, dueDate: "2026-06-01", updatedAt: "2026-05-12T08:00:00Z")
            ],
            completedTasks: [
                task(id: 3, content: "Finished", completed: true, dueDate: "2026-05-12", updatedAt: "2026-05-12T09:00:00Z"),
                task(id: 4, content: "Old finish", completed: true, dueDate: "2026-04-01", updatedAt: "2026-04-01T09:00:00Z")
            ],
            notes: [
                note(id: 1, title: "Weekly note", updatedAt: "2026-05-12T10:00:00Z"),
                note(id: 2, title: "Old note", updatedAt: "2026-04-01T10:00:00Z")
            ],
            transactions: [
                FinanceTransaction(id: 1, categoryId: 1, amount: 20, date: "2026-05-12", note: "Lunch", createdAt: nil, categoryName: "Food", categoryKind: .expense),
                FinanceTransaction(id: 2, categoryId: 2, amount: 100, date: "2026-05-12", note: "Invoice", createdAt: nil, categoryName: "Income", categoryKind: .income)
            ],
            workouts: [
                Workout(id: 1, date: "2026-05-12", type: "Run", durationMinutes: 35, caloriesBurned: 0, steps: 3000, note: "", createdAt: nil)
            ],
            mealPlans: [
                MealPlan(id: 1, date: "2026-05-12", type: .lunch, recipeId: nil, note: "Soup", createdAt: nil)
            ],
            inbox: InboxResponse(pending: [ingestion(id: 1), ingestion(id: 2)], recent: []),
            now: now
        )

        XCTAssertEqual(response.summary.spendThisWeek, 20)
        XCTAssertEqual(response.summary.workoutCount, 1)
        XCTAssertEqual(response.summary.workoutMinutes, 35)
        XCTAssertEqual(response.summary.mealsPlanned, 1)
        XCTAssertEqual(response.summary.noteCount, 1)
        XCTAssertEqual(response.summary.inboxPending, 2)
        XCTAssertEqual(response.summary.carryoverCount, 1)
        XCTAssertEqual(response.carryoverTasks.map(\.content), ["Carry over"])
        XCTAssertEqual(response.completedTasks.map(\.content), ["Finished"])
        XCTAssertEqual(response.recentNotes.map(\.title), ["Weekly note"])
        XCTAssertFalse(response.highlights.isEmpty)
        XCTAssertTrue(response.gaps.contains { $0.contains("open loops") })
    }

    private func task(id: Int, content: String, completed: Bool, dueDate: String?, updatedAt: String) -> TaskItem {
        TaskItem(id: id, content: content, isCompleted: completed, dueDate: dueDate, type: .general, createdAt: updatedAt, updatedAt: updatedAt)
    }

    private func note(id: Int, title: String, updatedAt: String) -> Note {
        Note(id: id, title: title, content: "<p>\(title)</p>", kind: .note, isPinned: false, createdAt: updatedAt, updatedAt: updatedAt)
    }

    private func ingestion(id: Int) -> Ingestion {
        Ingestion(
            id: id,
            provider: "telegram",
            providerUserId: "1",
            providerChatId: "1",
            providerMessageId: "\(id)",
            rawText: "Capture \(id)",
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
