import Foundation
import YeneDeskDomain

public struct APIEndpoint: Equatable, Hashable, Sendable {
    public var method: String
    public var path: String

    public init(method: String = "GET", path: String) {
        self.method = method
        self.path = path
    }
}

public enum YeneDeskEndpoint {
    public static let health = APIEndpoint(path: "/api/health")
    public static let ready = APIEndpoint(path: "/api/ready")
    public static let integrationStatus = APIEndpoint(path: "/api/integrations/status")
    public static let telegramWebhook = APIEndpoint(path: "/api/integrations/telegram/webhook")
    public static let dashboardSummary = APIEndpoint(path: "/api/dashboard/summary")
    public static let dashboardReview = APIEndpoint(path: "/api/dashboard/review")
    public static let weatherLocation = APIEndpoint(path: "/api/dashboard/weather-location")

    public static func weatherSearch(_ query: String) -> APIEndpoint {
        APIEndpoint(path: "/api/dashboard/weather-search?q=\(query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")")
    }

    public static func tasks(view: String) -> APIEndpoint {
        APIEndpoint(path: "/api/tasks?view=\(view.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? view)")
    }

    public static func taskSnooze(_ id: Int) -> APIEndpoint {
        APIEndpoint(method: "PATCH", path: "/api/tasks/\(id)/snooze")
    }

    public static func taskComplete(_ id: Int) -> APIEndpoint {
        APIEndpoint(method: "PATCH", path: "/api/tasks/\(id)/complete")
    }

    public static func notesSearch(_ query: String) -> APIEndpoint {
        APIEndpoint(path: "/api/notes/search?q=\(query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")")
    }

    public static let noteTags = APIEndpoint(path: "/api/notes/tags")
    public static let journalToday = APIEndpoint(method: "POST", path: "/api/journal/today")

    public static func financeSummary(month: String) -> APIEndpoint {
        APIEndpoint(path: "/api/finance/summary?month=\(month)")
    }

    public static func financeBudgets(month: String) -> APIEndpoint {
        APIEndpoint(path: "/api/finance/budgets?month=\(month)")
    }

    public static let financeRecurring = APIEndpoint(path: "/api/finance/recurring")
    public static let financeQuickAdd = APIEndpoint(method: "POST", path: "/api/finance/quick-add")

    public static func collection(_ module: YeneDeskModule) -> APIEndpoint {
        switch module {
        case .dashboard:
            return dashboardSummary
        case .tasks:
            return APIEndpoint(path: "/api/tasks")
        case .notes:
            return APIEndpoint(path: "/api/notes")
        case .inbox:
            return APIEndpoint(path: "/api/inbox")
        case .finance:
            return APIEndpoint(path: "/api/finance/transactions")
        case .fitness:
            return APIEndpoint(path: "/api/fitness/workouts")
        case .meal:
            return APIEndpoint(path: "/api/meal/plans")
        case .integrations:
            return integrationStatus
        }
    }
}

public protocol EndpointRequesting: Sendable {
    associatedtype Output: Decodable & Sendable
    var endpoint: APIEndpoint { get }
}
