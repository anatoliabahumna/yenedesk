import XCTest
@testable import YeneDeskNative

final class DashboardCompatibilityTests: XCTestCase {
    func testDecodesCurrentDashboardSummaryShape() throws {
        let json = """
        {
          "weather": { "location": "Warsaw, PL", "temp": "18°C", "condition": "Clear" },
          "quote": { "text": "Stay close.", "author": "Yene Desk", "source": "Fallback", "sourceUrl": "https://example.com" },
          "focusTasks": [
            { "id": 1, "content": "Ship native plan", "is_completed": 0, "due_date": "2026-05-17", "type": "focus", "created_at": "2026-05-16T08:00:00Z", "updated_at": "2026-05-17T08:00:00Z" }
          ],
          "openInbox": [
            { "id": 7, "provider": "telegram", "provider_user_id": "1", "provider_chat_id": "1", "provider_message_id": "7", "raw_text": "Buy oats", "draft_actions": [], "status": "pending", "created_at": "2026-05-17T07:00:00Z" }
          ],
          "recentNotes": [
            { "id": 3, "title": "Plan", "content": "<p>Native reliability</p>", "kind": "note", "is_pinned": 1, "is_dashboard_pinned": 0, "tags": [], "created_at": "2026-05-16T09:00:00Z", "updated_at": "2026-05-17T09:00:00Z" }
          ],
          "dailySpend": [
            { "date": "2026-05-11", "expense": 12.5, "income": 0 }
          ],
          "dailyMealCount": [
            { "date": "2026-05-11", "count": 1 }
          ],
          "weekly": {
            "spend": { "expense": 12.5, "income": 100, "transactionCount": 2 },
            "workouts": { "count": 1, "minutes": 30 },
            "mealsLogged": 1
          },
          "insights": {
            "inbox": { "count": 1 },
            "finance": { "spend7d": 12.5 },
            "fitness": { "minutes7d": 30, "sessions7d": 1, "goalMinutes": 150 },
            "meals": { "planned7d": 1 }
          },
          "recentActivity": [
            { "id": "task-1", "kind": "task", "title": "Ship native plan", "timestamp": "2026-05-17T08:00:00Z", "module": "tasks" }
          ],
          "weekStart": "2026-05-11",
          "generatedAt": "2026-05-17T10:00:00Z"
        }
        """

        let response = try JSONDecoder().decode(DashboardSummaryResponse.self, from: Data(json.utf8))

        XCTAssertEqual(response.context.weather.location, "Warsaw, PL")
        XCTAssertEqual(response.context.quote.text, "Stay close.")
        XCTAssertEqual(response.priority.now.map(\.content), ["Ship native plan"])
        XCTAssertEqual(response.inbox.pending.map(\.rawText), ["Buy oats"])
        XCTAssertEqual(response.recentNotes.map(\.title), ["Plan"])
        XCTAssertEqual(response.signals.inboxPending, 1)
        XCTAssertEqual(response.signals.spendThisWeek, 12.5)
        XCTAssertEqual(response.signals.workoutMinutes, 30)
        XCTAssertEqual(response.signals.plannedMeals, 1)
        XCTAssertEqual(response.signals.dailySpend.first?.amount, 12.5)
        XCTAssertEqual(response.signals.mealsByDay, [true])
        XCTAssertEqual(response.recentChanges.first?.title, "Ship native plan")
    }

    func testDecodesDashboardSummaryWithOnlyFinanceModuleEnabled() throws {
        let json = """
        {
          "weather": { "location": "Warsaw, PL", "temp": "18°C", "condition": "Clear" },
          "quote": { "text": "Stay close.", "author": "Yene Desk" },
          "focusTasks": [],
          "openInbox": [],
          "dailySpend": [
            { "date": "2026-05-11", "expense": 12.5, "income": 0 }
          ],
          "weekly": {
            "spend": { "expense": 12.5, "income": 0, "transactionCount": 1 }
          },
          "insights": {
            "inbox": { "count": 0 },
            "finance": { "spend7d": 12.5 }
          },
          "recentActivity": [],
          "weekStart": "2026-05-11",
          "generatedAt": "2026-05-17T10:00:00Z"
        }
        """

        let response = try JSONDecoder().decode(DashboardSummaryResponse.self, from: Data(json.utf8))

        XCTAssertEqual(response.signals.spendThisWeek, 12.5)
        XCTAssertEqual(response.signals.expenseCount, 1)
        XCTAssertEqual(response.signals.workoutCount, 0)
        XCTAssertEqual(response.signals.plannedMeals, 0)
    }
}
