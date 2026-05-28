import Foundation

// MARK: - Shared primitives

enum NoteKind: String, CaseIterable, Identifiable, Codable, Sendable {
    case note
    case journal

    var id: String { rawValue }
    var title: String { rawValue.capitalized }
}

enum TaskKind: String, CaseIterable, Identifiable, Codable, Sendable {
    case reminder
    case focus
    case general

    var id: String { rawValue }
    var title: String { rawValue.capitalized }
}

enum FinanceKind: String, CaseIterable, Identifiable, Codable, Sendable {
    case income
    case expense

    var id: String { rawValue }
    var title: String { rawValue.capitalized }
}

enum MealType: String, CaseIterable, Identifiable, Codable, Sendable {
    case breakfast
    case lunch
    case dinner
    case snack

    var id: String { rawValue }
    var title: String { rawValue.capitalized }
}

enum ModuleKind: String, CaseIterable, Identifiable, Codable, Sendable {
    case finance
    case fitness
    case meal

    var id: String { rawValue }

    var title: String {
        switch self {
        case .finance: return "Finance"
        case .fitness: return "Movement"
        case .meal: return "Meals"
        }
    }

    var settingKey: String {
        switch self {
        case .finance: return "modules.finance.enabled"
        case .fitness: return "modules.fitness.enabled"
        case .meal: return "modules.meal.enabled"
        }
    }

    var dataChange: DataChange {
        switch self {
        case .finance: return .finance
        case .fitness: return .fitness
        case .meal: return .meals
        }
    }
}

struct ModuleFlags: Equatable, Sendable {
    var finance: Bool = false
    var fitness: Bool = false
    var meal: Bool = false

    static let none = ModuleFlags()
    static let all = ModuleFlags(finance: true, fitness: true, meal: true)

    func isEnabled(_ kind: ModuleKind) -> Bool {
        switch kind {
        case .finance: return finance
        case .fitness: return fitness
        case .meal: return meal
        }
    }
}

// MARK: - Backend status

struct HealthResponse: Decodable, Equatable, Sendable {
    var status: String
    var generatedAt: String?
}

struct ReadinessResponse: Decodable, Equatable, Sendable {
    var status: String
    var generatedAt: String?
    var checks: [String: ReadinessCheck]
}

struct ReadinessCheck: Decodable, Equatable, Sendable {
    var status: String
    var detail: String?
}

// MARK: - Notes and tasks

struct Note: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var title: String
    var content: String
    var kind: NoteKind
    var isPinned: Bool
    var isDashboardPinned: Bool
    var journalDate: String?
    var tags: [String]
    var createdAt: String
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id, title, content, kind
        case isPinned = "is_pinned"
        case isDashboardPinned = "is_dashboard_pinned"
        case journalDate = "journal_date"
        case tags
        case createdAt = "created_at"
        case updatedAt = "updated_at"
    }

    init(id: Int, title: String, content: String, kind: NoteKind, isPinned: Bool, isDashboardPinned: Bool = false, journalDate: String? = nil, tags: [String] = [], createdAt: String, updatedAt: String) {
        self.id = id
        self.title = title
        self.content = content
        self.kind = kind
        self.isPinned = isPinned
        self.isDashboardPinned = isDashboardPinned
        self.journalDate = journalDate
        self.tags = tags
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        title = (try? container.decodeIfPresent(String.self, forKey: .title)) ?? "Untitled"
        content = (try? container.decodeIfPresent(String.self, forKey: .content)) ?? ""
        kind = (try? container.decodeIfPresent(NoteKind.self, forKey: .kind)) ?? .note
        isPinned = try container.decodeBoolFromInt(forKey: .isPinned, defaultValue: false)
        isDashboardPinned = try container.decodeBoolFromInt(forKey: .isDashboardPinned, defaultValue: false)
        journalDate = try? container.decodeIfPresent(String.self, forKey: .journalDate)
        tags = (try? container.decodeIfPresent([String].self, forKey: .tags)) ?? []
        createdAt = (try? container.decodeIfPresent(String.self, forKey: .createdAt)) ?? ""
        updatedAt = (try? container.decodeIfPresent(String.self, forKey: .updatedAt)) ?? createdAt
    }
}

struct NotePayload: Encodable {
    var title: String
    var content: String
    var kind: NoteKind
    var isPinned: Int?
    var isDashboardPinned: Int?
    var tags: [String]?

    enum CodingKeys: String, CodingKey {
        case title, content, kind
        case isPinned = "is_pinned"
        case isDashboardPinned = "is_dashboard_pinned"
        case tags
    }
}

struct TaskItem: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var content: String
    var isCompleted: Bool
    var dueDate: String?
    var originalDueDate: String?
    var recurrenceRule: String?
    var recurrenceGroupId: String?
    var parentTaskId: Int?
    var subtaskCount: Int
    var completedSubtaskCount: Int
    var type: TaskKind
    var createdAt: String
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id, content, type
        case isCompleted = "is_completed"
        case dueDate = "due_date"
        case originalDueDate = "original_due_date"
        case recurrenceRule = "recurrence_rule"
        case recurrenceGroupId = "recurrence_group_id"
        case parentTaskId = "parent_task_id"
        case subtaskCount = "subtask_count"
        case completedSubtaskCount = "completed_subtask_count"
        case createdAt = "created_at"
        case updatedAt = "updated_at"
    }

    init(id: Int, content: String, isCompleted: Bool, dueDate: String?, originalDueDate: String? = nil, recurrenceRule: String? = nil, recurrenceGroupId: String? = nil, parentTaskId: Int? = nil, subtaskCount: Int = 0, completedSubtaskCount: Int = 0, type: TaskKind, createdAt: String, updatedAt: String) {
        self.id = id
        self.content = content
        self.isCompleted = isCompleted
        self.dueDate = dueDate
        self.originalDueDate = originalDueDate
        self.recurrenceRule = recurrenceRule
        self.recurrenceGroupId = recurrenceGroupId
        self.parentTaskId = parentTaskId
        self.subtaskCount = subtaskCount
        self.completedSubtaskCount = completedSubtaskCount
        self.type = type
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        content = (try? container.decodeIfPresent(String.self, forKey: .content)) ?? "Task"
        isCompleted = try container.decodeBoolFromInt(forKey: .isCompleted, defaultValue: false)
        dueDate = try? container.decodeIfPresent(String.self, forKey: .dueDate)
        originalDueDate = try? container.decodeIfPresent(String.self, forKey: .originalDueDate)
        recurrenceRule = try? container.decodeIfPresent(String.self, forKey: .recurrenceRule)
        recurrenceGroupId = try? container.decodeIfPresent(String.self, forKey: .recurrenceGroupId)
        parentTaskId = try? container.decodeIfPresent(Int.self, forKey: .parentTaskId)
        subtaskCount = (try? container.decodeIfPresent(Int.self, forKey: .subtaskCount)) ?? 0
        completedSubtaskCount = (try? container.decodeIfPresent(Int.self, forKey: .completedSubtaskCount)) ?? 0
        type = (try? container.decodeIfPresent(TaskKind.self, forKey: .type)) ?? .general
        createdAt = (try? container.decodeIfPresent(String.self, forKey: .createdAt)) ?? ""
        updatedAt = (try? container.decodeIfPresent(String.self, forKey: .updatedAt)) ?? createdAt
    }
}

struct TaskPayload: Encodable {
    var content: String
    var type: TaskKind
    var dueDate: String?
    var recurrenceRule: String?
    var parentTaskId: Int?
    var subtasks: [String]?

    enum CodingKeys: String, CodingKey {
        case content, type
        case dueDate = "due_date"
        case recurrenceRule = "recurrence_rule"
        case parentTaskId = "parent_task_id"
        case subtasks
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(content, forKey: .content)
        try container.encode(type, forKey: .type)
        if let dueDate { try container.encode(dueDate, forKey: .dueDate) }
        else { try container.encodeNil(forKey: .dueDate) }
        if let recurrenceRule { try container.encode(recurrenceRule, forKey: .recurrenceRule) }
        if let parentTaskId { try container.encode(parentTaskId, forKey: .parentTaskId) }
        if let subtasks { try container.encode(subtasks, forKey: .subtasks) }
    }
}

// MARK: - Finance

struct FinanceCategory: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var name: String
    var kind: FinanceKind
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id, name, kind
        case createdAt = "created_at"
    }
}

struct CategoryPayload: Encodable {
    var name: String
    var kind: FinanceKind
}

struct FinanceTransaction: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var categoryId: Int
    var amount: Double
    var date: String
    var note: String
    var createdAt: String?
    var categoryName: String
    var categoryKind: FinanceKind

    enum CodingKeys: String, CodingKey {
        case id, amount, date, note
        case categoryId = "category_id"
        case createdAt = "created_at"
        case categoryName = "category_name"
        case categoryKind = "category_kind"
    }

    init(id: Int, categoryId: Int, amount: Double, date: String, note: String, createdAt: String?, categoryName: String, categoryKind: FinanceKind) {
        self.id = id
        self.categoryId = categoryId
        self.amount = amount
        self.date = date
        self.note = note
        self.createdAt = createdAt
        self.categoryName = categoryName
        self.categoryKind = categoryKind
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        categoryId = (try? container.decodeIfPresent(Int.self, forKey: .categoryId)) ?? 0
        amount = (try? container.decodeLossyDouble(forKey: .amount)) ?? 0
        date = (try? container.decodeIfPresent(String.self, forKey: .date)) ?? DateUtilities.localDateString()
        note = (try? container.decodeIfPresent(String.self, forKey: .note)) ?? ""
        createdAt = try? container.decodeIfPresent(String.self, forKey: .createdAt)
        categoryName = (try? container.decodeIfPresent(String.self, forKey: .categoryName)) ?? "Uncategorized"
        categoryKind = (try? container.decodeIfPresent(FinanceKind.self, forKey: .categoryKind)) ?? .expense
    }
}

struct TransactionPayload: Encodable {
    var categoryId: Int
    var amount: Double
    var date: String
    var note: String

    enum CodingKeys: String, CodingKey {
        case categoryId = "category_id"
        case amount, date, note
    }
}

struct FinanceBudget: Identifiable, Codable, Equatable, Hashable, Sendable {
    var id: String { "\(categoryId)-\(month ?? "unknown")" }
    var categoryId: Int
    var name: String
    var kind: FinanceKind
    var spent: Double
    var budget: Double
    var remaining: Double?
    var ratio: Double?
    var status: String?
    var month: String?

    enum CodingKeys: String, CodingKey {
        case name, kind, spent, budget, remaining, ratio, status, month
        case categoryId = "category_id"
    }
}

struct FinanceSummaryTotals: Codable, Equatable, Hashable, Sendable {
    var expense: Double = 0
    var income: Double = 0
    var net: Double = 0
    var transactionCount: Int = 0
    var budgetTotal: Double = 0

    enum CodingKeys: String, CodingKey {
        case expense, income, net
        case transactionCount = "transaction_count"
        case budgetTotal = "budget_total"
    }
}

struct FinanceSummary: Codable, Equatable, Hashable, Sendable {
    var month: String
    var sentence: String
    var totals: FinanceSummaryTotals
    var categories: [FinanceBudget]
    var warnings: [FinanceBudget]
}

struct FinanceRecurring: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var categoryId: Int
    var amount: Double
    var recurrenceRule: String
    var nextDueDate: String
    var note: String?
    var active: Bool
    var skipNextCount: Int
    var categoryName: String?
    var categoryKind: FinanceKind?

    enum CodingKeys: String, CodingKey {
        case id, amount, note, active
        case categoryId = "category_id"
        case recurrenceRule = "recurrence_rule"
        case nextDueDate = "next_due_date"
        case skipNextCount = "skip_next_count"
        case categoryName = "category_name"
        case categoryKind = "category_kind"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        categoryId = (try? container.decodeIfPresent(Int.self, forKey: .categoryId)) ?? 0
        amount = (try? container.decodeLossyDouble(forKey: .amount)) ?? 0
        recurrenceRule = (try? container.decodeIfPresent(String.self, forKey: .recurrenceRule)) ?? ""
        nextDueDate = (try? container.decodeIfPresent(String.self, forKey: .nextDueDate)) ?? ""
        note = try? container.decodeIfPresent(String.self, forKey: .note)
        active = try container.decodeBoolFromInt(forKey: .active, defaultValue: true)
        skipNextCount = (try? container.decodeIfPresent(Int.self, forKey: .skipNextCount)) ?? 0
        categoryName = try? container.decodeIfPresent(String.self, forKey: .categoryName)
        categoryKind = try? container.decodeIfPresent(FinanceKind.self, forKey: .categoryKind)
    }
}

struct QuickAddPayload: Encodable {
    var text: String
}

// MARK: - Fitness

struct Workout: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var date: String
    var type: String
    var durationMinutes: Int
    var caloriesBurned: Int
    var steps: Int
    var note: String
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id, date, type, steps, note
        case durationMinutes = "duration_minutes"
        case caloriesBurned = "calories_burned"
        case createdAt = "created_at"
    }
}

struct WorkoutPayload: Encodable {
    var date: String
    var type: String
    var durationMinutes: Int
    var caloriesBurned: Int
    var steps: Int
    var note: String

    enum CodingKeys: String, CodingKey {
        case date, type, steps, note
        case durationMinutes = "duration_minutes"
        case caloriesBurned = "calories_burned"
    }
}

// MARK: - Meals

struct Recipe: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var title: String
    var ingredients: String
    var steps: String
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id, title, ingredients, steps
        case createdAt = "created_at"
    }
}

struct RecipePayload: Encodable {
    var title: String
    var ingredients: String
    var steps: String
}

struct MealPlan: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var date: String
    var type: MealType
    var recipeId: Int?
    var note: String
    var createdAt: String?
    var recipeTitle: String?
    var recipeIngredients: String?
    var recipeSteps: String?

    enum CodingKeys: String, CodingKey {
        case id, date, type, note
        case recipeId = "recipe_id"
        case createdAt = "created_at"
        case recipeTitle = "recipe_title"
        case recipeIngredients = "recipe_ingredients"
        case recipeSteps = "recipe_steps"
    }

    var displayTitle: String {
        recipeTitle?.nilIfBlank ?? note.nilIfBlank ?? "No linked recipe"
    }
}

struct MealPlanPayload: Encodable {
    var date: String
    var type: MealType
    var recipeId: Int?
    var note: String

    enum CodingKeys: String, CodingKey {
        case date, type, note
        case recipeId = "recipe_id"
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(date, forKey: .date)
        try container.encode(type, forKey: .type)
        if let recipeId { try container.encode(recipeId, forKey: .recipeId) }
        else { try container.encodeNil(forKey: .recipeId) }
        try container.encode(note, forKey: .note)
    }
}

// MARK: - Dashboard

struct DashboardContext: Codable, Equatable, Sendable {
    var weather: WeatherSummary
    var quote: DailyQuote

    init(weather: WeatherSummary = .unavailable, quote: DailyQuote = .defaultMessage) {
        self.weather = weather
        self.quote = quote
    }

    enum CodingKeys: String, CodingKey { case weather, quote }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        weather = (try? container.decodeIfPresent(WeatherSummary.self, forKey: .weather)) ?? .unavailable
        quote = (try? container.decodeIfPresent(DailyQuote.self, forKey: .quote)) ?? .defaultMessage
    }
}

struct WeatherSummary: Codable, Equatable, Sendable {
    var location: String
    var temp: String
    var condition: String

    static let unavailable = WeatherSummary(location: "", temp: "—", condition: "Unavailable")
}

struct DailyQuote: Codable, Equatable, Sendable {
    var text: String
    var author: String
    var source: String?
    var sourceUrl: String?

    static let defaultMessage = DailyQuote(
        text: "Capture, decide, and review from one private system.",
        author: "Yene Desk",
        source: nil,
        sourceUrl: nil
    )
}

struct SnapshotMeta: Decodable, Equatable, Sendable {
    var source: String
    var generatedAt: String?
    var staleAfter: String?
    var timezone: String?
    var lastUpdatedAt: String?
    var snapshotGeneratedAt: String?
    var snapshotFormatVersion: Int?
    var cacheable: Bool?
    var weekFrom: String?
    var weekTo: String?
}

struct AttentionItem: Identifiable, Decodable, Equatable, Hashable, Sendable {
    var id: String
    var title: String
    var detail: String?
    var kind: String?
    var severity: String?
    var module: String?
}

struct NextActionItem: Identifiable, Decodable, Equatable, Hashable, Sendable {
    var id: String
    var title: String
    var detail: String?
    var module: String?
    var kind: String?
}

struct RecentChangeItem: Identifiable, Decodable, Equatable, Hashable, Sendable {
    var id: String
    var title: String
    var detail: String?
    var module: String?
    var kind: String?
    var changedAt: String?
}

struct DashboardSummaryResponse: Decodable, Equatable, Sendable {
    var meta: SnapshotMeta?
    var context: DashboardContext
    var priority: PrioritySections
    var recentNotes: [Note]
    var inbox: InboxResponse
    var signals: DashboardSignals
    var attention: [AttentionItem]
    var nextActions: [NextActionItem]
    var recentChanges: [RecentChangeItem]

    enum CodingKeys: String, CodingKey {
        case meta, context, priority, recentNotes, inbox, signals, attention, nextActions, recentChanges
        case weather, quote, focusTasks, openInbox, dailySpend, dailyMealCount, weekly, insights, recentActivity, generatedAt, weekStart
    }

    init(
        meta: SnapshotMeta? = nil,
        context: DashboardContext = DashboardContext(),
        priority: PrioritySections = PrioritySections(now: [], later: [], done: []),
        recentNotes: [Note] = [],
        inbox: InboxResponse = InboxResponse(pending: [], recent: []),
        signals: DashboardSignals = DashboardSignals(),
        attention: [AttentionItem] = [],
        nextActions: [NextActionItem] = [],
        recentChanges: [RecentChangeItem] = []
    ) {
        self.meta = meta
        self.context = context
        self.priority = priority
        self.recentNotes = recentNotes
        self.inbox = inbox
        self.signals = signals
        self.attention = attention
        self.nextActions = nextActions
        self.recentChanges = recentChanges
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        meta = try? container.decodeIfPresent(SnapshotMeta.self, forKey: .meta)
        let generatedAt = (try? container.decodeIfPresent(String.self, forKey: .generatedAt)) ?? nil
        let weekStart = (try? container.decodeIfPresent(String.self, forKey: .weekStart)) ?? nil
        if meta == nil, generatedAt != nil || weekStart != nil {
            meta = SnapshotMeta(
                source: "dashboard-summary",
                generatedAt: generatedAt,
                staleAfter: nil,
                timezone: nil,
                lastUpdatedAt: nil,
                snapshotGeneratedAt: generatedAt,
                snapshotFormatVersion: nil,
                cacheable: false,
                weekFrom: weekStart,
                weekTo: nil
            )
        }

        let topLevelWeather = try? container.decodeIfPresent(WeatherSummary.self, forKey: .weather)
        let topLevelQuote = try? container.decodeIfPresent(DailyQuote.self, forKey: .quote)
        context = (try? container.decodeIfPresent(DashboardContext.self, forKey: .context)) ?? DashboardContext(
            weather: topLevelWeather ?? .unavailable,
            quote: topLevelQuote ?? .defaultMessage
        )

        let focusTasks = (try? container.decodeIfPresent([TaskItem].self, forKey: .focusTasks)) ?? []
        priority = (try? container.decodeIfPresent(PrioritySections.self, forKey: .priority)) ?? PrioritySections(now: focusTasks, later: [], done: [])
        recentNotes = (try? container.decodeIfPresent([Note].self, forKey: .recentNotes)) ?? []
        let openInbox = (try? container.decodeIfPresent([Ingestion].self, forKey: .openInbox)) ?? []
        inbox = (try? container.decodeIfPresent(InboxResponse.self, forKey: .inbox)) ?? InboxResponse(pending: openInbox, recent: [])

        let rawDailySpend = (try? container.decodeIfPresent([DashboardDailySpendRaw].self, forKey: .dailySpend)) ?? []
        let rawDailyMealCount = (try? container.decodeIfPresent([DashboardDailyCountRaw].self, forKey: .dailyMealCount)) ?? []
        let rawWeekly = try? container.decodeIfPresent(DashboardWeeklyRaw.self, forKey: .weekly)
        let rawInsights = try? container.decodeIfPresent(DashboardInsightsRaw.self, forKey: .insights)
        signals = (try? container.decodeIfPresent(DashboardSignals.self, forKey: .signals)) ?? DashboardSignals(
            inboxPending: rawInsights?.inbox?.count ?? openInbox.count,
            spendThisWeek: rawWeekly?.spend?.expense ?? rawInsights?.finance?.spend7d ?? 0,
            expenseCount: rawWeekly?.spend?.transactionCount ?? 0,
            workoutCount: rawWeekly?.workouts?.count ?? rawInsights?.fitness?.sessions7d ?? 0,
            workoutMinutes: rawWeekly?.workouts?.minutes ?? rawInsights?.fitness?.minutes7d ?? 0,
            plannedMeals: rawWeekly?.mealsLogged ?? rawInsights?.meals?.planned7d ?? 0,
            dailySpend: rawDailySpend.map { $0.point },
            mealsByDay: rawDailyMealCount.map { $0.count > 0 },
            workoutTarget: rawInsights?.fitness?.goalMinutes.map { max(1, $0 / 30) } ?? 5
        )
        attention = (try? container.decodeIfPresent([AttentionItem].self, forKey: .attention)) ?? []
        nextActions = (try? container.decodeIfPresent([NextActionItem].self, forKey: .nextActions)) ?? []
        let rawRecentActivity = (try? container.decodeIfPresent([DashboardActivityRaw].self, forKey: .recentActivity)) ?? []
        recentChanges = (try? container.decodeIfPresent([RecentChangeItem].self, forKey: .recentChanges)) ?? rawRecentActivity.map(\.recentChange)
    }
}

private struct DashboardDailySpendRaw: Decodable, Sendable {
    var date: String
    var expense: Double
    var income: Double

    var point: DailySpendPoint {
        let label: String
        if let parsed = DateUtilities.parseDateLike(date) {
            label = parsed.formatted(.dateTime.weekday(.abbreviated))
        } else {
            label = String(date.suffix(5))
        }
        return DailySpendPoint(day: label, amount: expense)
    }
}

private struct DashboardDailyCountRaw: Decodable, Sendable {
    var date: String
    var count: Int
}

private struct DashboardWeeklyRaw: Decodable, Sendable {
    var spend: Spend?
    var workouts: Workouts?
    var mealsLogged: Int?

    struct Spend: Decodable, Sendable {
        var expense: Double
        var income: Double
        var transactionCount: Int
    }

    struct Workouts: Decodable, Sendable {
        var count: Int
        var minutes: Int
    }
}

private struct DashboardInsightsRaw: Decodable, Sendable {
    var inbox: Inbox?
    var finance: Finance?
    var fitness: Fitness?
    var meals: Meals?

    struct Inbox: Decodable, Sendable {
        var count: Int
    }

    struct Finance: Decodable, Sendable {
        var spend7d: Double
    }

    struct Fitness: Decodable, Sendable {
        var minutes7d: Int
        var sessions7d: Int
        var goalMinutes: Int?
    }

    struct Meals: Decodable, Sendable {
        var planned7d: Int
    }
}

private struct DashboardActivityRaw: Decodable, Sendable {
    var id: String
    var title: String
    var module: String?
    var kind: String?
    var timestamp: String?

    var recentChange: RecentChangeItem {
        RecentChangeItem(id: id, title: title, detail: nil, module: module, kind: kind, changedAt: timestamp)
    }
}

struct ReviewSummaryMetrics: Decodable, Equatable, Sendable {
    var spendThisWeek: Double = 0
    var workoutCount: Int = 0
    var workoutMinutes: Int = 0
    var mealsPlanned: Int = 0
    var noteCount: Int = 0
    var inboxPending: Int = 0
    var carryoverCount: Int = 0
}

struct ReviewSummaryResponse: Decodable, Equatable, Sendable {
    var meta: SnapshotMeta?
    var summary: ReviewSummaryMetrics
    var carryoverTasks: [TaskItem]
    var completedTasks: [TaskItem]
    var recentNotes: [Note]
    var transactions: [FinanceTransaction]
    var workouts: [Workout]
    var mealPlans: [MealPlan]
    var inboxPending: [Ingestion]
    var highlights: [String]
    var gaps: [String]

    enum CodingKeys: String, CodingKey {
        case meta, summary, carryoverTasks, completedTasks, recentNotes, transactions, workouts, mealPlans, inboxPending, highlights, gaps
    }

    init(
        meta: SnapshotMeta? = nil,
        summary: ReviewSummaryMetrics = ReviewSummaryMetrics(),
        carryoverTasks: [TaskItem] = [],
        completedTasks: [TaskItem] = [],
        recentNotes: [Note] = [],
        transactions: [FinanceTransaction] = [],
        workouts: [Workout] = [],
        mealPlans: [MealPlan] = [],
        inboxPending: [Ingestion] = [],
        highlights: [String] = [],
        gaps: [String] = []
    ) {
        self.meta = meta
        self.summary = summary
        self.carryoverTasks = carryoverTasks
        self.completedTasks = completedTasks
        self.recentNotes = recentNotes
        self.transactions = transactions
        self.workouts = workouts
        self.mealPlans = mealPlans
        self.inboxPending = inboxPending
        self.highlights = highlights
        self.gaps = gaps
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        meta = try? container.decodeIfPresent(SnapshotMeta.self, forKey: .meta)
        summary = (try? container.decodeIfPresent(ReviewSummaryMetrics.self, forKey: .summary)) ?? ReviewSummaryMetrics()
        carryoverTasks = (try? container.decodeIfPresent([TaskItem].self, forKey: .carryoverTasks)) ?? []
        completedTasks = (try? container.decodeIfPresent([TaskItem].self, forKey: .completedTasks)) ?? []
        recentNotes = (try? container.decodeIfPresent([Note].self, forKey: .recentNotes)) ?? []
        transactions = (try? container.decodeIfPresent([FinanceTransaction].self, forKey: .transactions)) ?? []
        workouts = (try? container.decodeIfPresent([Workout].self, forKey: .workouts)) ?? []
        mealPlans = (try? container.decodeIfPresent([MealPlan].self, forKey: .mealPlans)) ?? []
        inboxPending = (try? container.decodeIfPresent([Ingestion].self, forKey: .inboxPending)) ?? []
        highlights = (try? container.decodeIfPresent([String].self, forKey: .highlights)) ?? []
        gaps = (try? container.decodeIfPresent([String].self, forKey: .gaps)) ?? []
    }
}

struct AskResponse: Decodable, Equatable, Sendable {
    var mode: String?
    var module: String?
    var reply: String
}

struct WeatherLocation: Codable, Equatable, Sendable {
    var latitude: Double
    var longitude: Double
    var location: String
    var timezone: String
}

enum SettingValue: Decodable, Equatable, Sendable {
    case string(String)
    case bool(Bool)
    case number(Double)
    case null

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let value = try? container.decode(Bool.self) {
            self = .bool(value)
        } else if let value = try? container.decode(Double.self) {
            self = .number(value)
        } else {
            self = .string((try? container.decode(String.self)) ?? "")
        }
    }

    var boolValue: Bool? {
        switch self {
        case .bool(let value):
            return value
        case .number(let value):
            return value != 0
        case .string(let value):
            let normalized = value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if ["true", "1", "yes", "on"].contains(normalized) { return true }
            if ["false", "0", "no", "off", ""].contains(normalized) { return false }
            return nil
        case .null:
            return nil
        }
    }
}

struct SettingsResponse: Decodable, Equatable, Sendable {
    var values: [String: SettingValue]
}

struct SettingsPayload: Encodable {
    var values: [String: Bool]
}

// MARK: - Inbox

struct InboxResponse: Decodable, Equatable, Sendable {
    var pending: [Ingestion]
    var recent: [Ingestion]

    init(pending: [Ingestion], recent: [Ingestion]) {
        self.pending = pending
        self.recent = recent
    }

    enum CodingKeys: String, CodingKey { case pending, recent }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        pending = (try? container.decodeIfPresent([Ingestion].self, forKey: .pending)) ?? []
        recent = (try? container.decodeIfPresent([Ingestion].self, forKey: .recent)) ?? []
    }
}

struct Ingestion: Identifiable, Codable, Equatable, Hashable, Sendable {
    let id: Int
    var provider: String
    var providerUserId: String
    var providerChatId: String
    var providerMessageId: String
    var rawText: String
    var draftActions: [DraftAction]
    var status: String
    var previewMessageId: String?
    var errorMessage: String?
    var enabledModule: ModuleKind?
    var enabledModules: [ModuleKind]
    var createdAt: String?
    var expiresAt: String?
    var appliedAt: String?

    enum CodingKeys: String, CodingKey {
        case id, provider, status
        case providerUserId = "provider_user_id"
        case providerChatId = "provider_chat_id"
        case providerMessageId = "provider_message_id"
        case rawText = "raw_text"
        case draftActions = "draft_actions"
        case previewMessageId = "preview_message_id"
        case errorMessage = "error_message"
        case enabledModule
        case enabledModules
        case createdAt = "created_at"
        case expiresAt = "expires_at"
        case appliedAt = "applied_at"
    }

    init(id: Int, provider: String, providerUserId: String, providerChatId: String, providerMessageId: String, rawText: String, draftActions: [DraftAction], status: String, previewMessageId: String?, errorMessage: String?, enabledModule: ModuleKind? = nil, enabledModules: [ModuleKind] = [], createdAt: String?, expiresAt: String?, appliedAt: String?) {
        self.id = id
        self.provider = provider
        self.providerUserId = providerUserId
        self.providerChatId = providerChatId
        self.providerMessageId = providerMessageId
        self.rawText = rawText
        self.draftActions = draftActions
        self.status = status
        self.previewMessageId = previewMessageId
        self.errorMessage = errorMessage
        self.enabledModule = enabledModule
        self.enabledModules = enabledModules.isEmpty ? enabledModule.map { [$0] } ?? [] : enabledModules
        self.createdAt = createdAt
        self.expiresAt = expiresAt
        self.appliedAt = appliedAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        provider = (try? container.decodeIfPresent(String.self, forKey: .provider)) ?? "capture"
        providerUserId = (try? container.decodeIfPresent(String.self, forKey: .providerUserId)) ?? ""
        providerChatId = (try? container.decodeIfPresent(String.self, forKey: .providerChatId)) ?? ""
        providerMessageId = (try? container.decodeIfPresent(String.self, forKey: .providerMessageId)) ?? ""
        rawText = (try? container.decodeIfPresent(String.self, forKey: .rawText)) ?? ""
        draftActions = (try? container.decodeIfPresent([DraftAction].self, forKey: .draftActions)) ?? []
        status = (try? container.decodeIfPresent(String.self, forKey: .status)) ?? "pending"
        previewMessageId = try? container.decodeIfPresent(String.self, forKey: .previewMessageId)
        errorMessage = try? container.decodeIfPresent(String.self, forKey: .errorMessage)
        enabledModule = try? container.decodeIfPresent(ModuleKind.self, forKey: .enabledModule)
        let decodedEnabledModules = (try? container.decodeIfPresent([ModuleKind].self, forKey: .enabledModules)) ?? []
        enabledModules = decodedEnabledModules.isEmpty ? enabledModule.map { [$0] } ?? [] : decodedEnabledModules
        createdAt = try? container.decodeIfPresent(String.self, forKey: .createdAt)
        expiresAt = try? container.decodeIfPresent(String.self, forKey: .expiresAt)
        appliedAt = try? container.decodeIfPresent(String.self, forKey: .appliedAt)
    }
}

enum DraftAction: Codable, Equatable, Hashable, Identifiable, Sendable {
    case note(kind: NoteKind, title: String, content: String)
    case reminder(content: String, dueDate: String?)
    case workout(date: String, type: String, durationMinutes: Int, caloriesBurned: Int, steps: Int, note: String)
    case expense(amount: Double, date: String, categoryName: String, categoryKind: FinanceKind, note: String)
    case meal(date: String, type: MealType, note: String)
    case task(content: String, type: TaskKind, dueDate: String?)
    case unknown(kind: String, summary: String)

    var id: String { summary + kindLabel }

    var kindLabel: String {
        switch self {
        case .note(let kind, _, _): return kind == .journal ? "Journal" : "Note"
        case .reminder: return "Reminder"
        case .workout: return "Workout"
        case .expense(_, _, _, let categoryKind, _): return categoryKind == .income ? "Income" : "Expense"
        case .meal: return "Meal"
        case .task(_, let type, _): return type == .focus ? "Focus" : "Task"
        case .unknown(let kind, _): return kind.capitalized
        }
    }

    var summary: String {
        switch self {
        case .note(_, let title, _): return title
        case .reminder(let content, let dueDate): return dueDate.map { "\(content) · \($0)" } ?? content
        case .workout(let date, let type, let durationMinutes, _, let steps, _):
            let detail = [durationMinutes > 0 ? "\(durationMinutes)m" : nil, steps > 0 ? "\(steps) steps" : nil].compactMap { $0 }.joined(separator: " · ")
            return detail.isEmpty ? "\(type) · \(date)" : "\(type) · \(date) · \(detail)"
        case .expense(let amount, let date, let categoryName, _, _): return "\(amount.formatted(.currency(code: "USD"))) · \(categoryName) · \(date)"
        case .meal(let date, let type, let note): return "\(type.title) · \(date)\(note.isEmpty ? "" : " · \(note)")"
        case .task(let content, _, let dueDate): return dueDate.map { "\(content) · \($0)" } ?? content
        case .unknown(_, let summary): return summary
        }
    }

    enum CodingKeys: String, CodingKey {
        case kind, title, content, date, type, note, amount, steps
        case dueDate = "due_date"
        case durationMinutes = "duration_minutes"
        case caloriesBurned = "calories_burned"
        case categoryName = "category_name"
        case categoryKind = "category_kind"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let kind = (try? container.decode(String.self, forKey: .kind)) ?? "unknown"
        switch kind {
        case "note", "journal":
            self = .note(
                kind: NoteKind(rawValue: kind) ?? .note,
                title: (try? container.decode(String.self, forKey: .title)) ?? "Untitled",
                content: (try? container.decode(String.self, forKey: .content)) ?? ""
            )
        case "reminder":
            self = .reminder(
                content: (try? container.decode(String.self, forKey: .content)) ?? "Reminder",
                dueDate: try? container.decodeIfPresent(String.self, forKey: .dueDate)
            )
        case "workout":
            self = .workout(
                date: (try? container.decode(String.self, forKey: .date)) ?? DateUtilities.localDateString(),
                type: (try? container.decode(String.self, forKey: .type)) ?? "Gym",
                durationMinutes: (try? container.decode(Int.self, forKey: .durationMinutes)) ?? 0,
                caloriesBurned: (try? container.decode(Int.self, forKey: .caloriesBurned)) ?? 0,
                steps: (try? container.decode(Int.self, forKey: .steps)) ?? 0,
                note: (try? container.decode(String.self, forKey: .note)) ?? ""
            )
        case "expense", "income":
            self = .expense(
                amount: (try? container.decodeLossyDouble(forKey: .amount)) ?? 0,
                date: (try? container.decode(String.self, forKey: .date)) ?? DateUtilities.localDateString(),
                categoryName: (try? container.decode(String.self, forKey: .categoryName)) ?? "Uncategorized",
                categoryKind: (try? container.decode(FinanceKind.self, forKey: .categoryKind)) ?? (kind == "income" ? .income : .expense),
                note: (try? container.decode(String.self, forKey: .note)) ?? ""
            )
        case "meal":
            self = .meal(
                date: (try? container.decode(String.self, forKey: .date)) ?? DateUtilities.localDateString(),
                type: (try? container.decode(MealType.self, forKey: .type)) ?? .dinner,
                note: (try? container.decode(String.self, forKey: .note)) ?? ""
            )
        case "task", "focus":
            self = .task(
                content: (try? container.decode(String.self, forKey: .content)) ?? "Task",
                type: (try? container.decode(TaskKind.self, forKey: .type)) ?? (kind == "focus" ? .focus : .general),
                dueDate: try? container.decodeIfPresent(String.self, forKey: .dueDate)
            )
        default:
            self = .unknown(kind: kind, summary: (try? container.decode(String.self, forKey: .content)) ?? kind)
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case .note(let kind, let title, let content):
            try container.encode(kind.rawValue, forKey: .kind)
            try container.encode(title, forKey: .title)
            try container.encode(content, forKey: .content)
        case .reminder(let content, let dueDate):
            try container.encode("reminder", forKey: .kind)
            try container.encode(content, forKey: .content)
            try container.encodeIfPresent(dueDate, forKey: .dueDate)
        case .workout(let date, let type, let durationMinutes, let caloriesBurned, let steps, let note):
            try container.encode("workout", forKey: .kind)
            try container.encode(date, forKey: .date)
            try container.encode(type, forKey: .type)
            try container.encode(durationMinutes, forKey: .durationMinutes)
            try container.encode(caloriesBurned, forKey: .caloriesBurned)
            try container.encode(steps, forKey: .steps)
            try container.encode(note, forKey: .note)
        case .expense(let amount, let date, let categoryName, let categoryKind, let note):
            try container.encode("expense", forKey: .kind)
            try container.encode(amount, forKey: .amount)
            try container.encode(date, forKey: .date)
            try container.encode(categoryName, forKey: .categoryName)
            try container.encode(categoryKind, forKey: .categoryKind)
            try container.encode(note, forKey: .note)
        case .meal(let date, let type, let note):
            try container.encode("meal", forKey: .kind)
            try container.encode(date, forKey: .date)
            try container.encode(type, forKey: .type)
            try container.encode(note, forKey: .note)
        case .task(let content, let type, let dueDate):
            try container.encode(type == .focus ? "focus" : "task", forKey: .kind)
            try container.encode(content, forKey: .content)
            try container.encode(type, forKey: .type)
            try container.encodeIfPresent(dueDate, forKey: .dueDate)
        case .unknown(let kind, let summary):
            try container.encode(kind, forKey: .kind)
            try container.encode(summary, forKey: .content)
        }
    }
}

// MARK: - Integrations

struct IntegrationConfig: Codable, Equatable, Sendable {
    var ai: AIConfig
    var telegram: TelegramConfig

    init(ai: AIConfig = AIConfig(), telegram: TelegramConfig = TelegramConfig()) {
        self.ai = ai
        self.telegram = telegram
    }

    enum CodingKeys: String, CodingKey { case ai, telegram }
    private enum RootCodingKeys: String, CodingKey { case ai, telegram, user }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: RootCodingKeys.self)
        let user = try? container.decodeIfPresent(UserIntegrationConfig.self, forKey: .user)
        ai = user?.ai ?? (try? container.decodeIfPresent(AIConfig.self, forKey: .ai)) ?? AIConfig()
        telegram = user?.telegram ?? (try? container.decodeIfPresent(TelegramConfig.self, forKey: .telegram)) ?? TelegramConfig()
    }
}

private struct UserIntegrationConfig: Codable, Equatable, Sendable {
    var ai: AIConfig?
    var telegram: TelegramConfig?
}

struct AIConfig: Codable, Equatable, Sendable {
    var provider: String?
    var adapter: String?
    var model: String?
    var baseURL: String?
    var configured: Bool
    var apiKeyConfigured: Bool
    var apiKeyEnvName: String?

    init(
        provider: String? = nil,
        adapter: String? = nil,
        model: String? = nil,
        baseURL: String? = nil,
        configured: Bool = false,
        apiKeyConfigured: Bool = false,
        apiKeyEnvName: String? = nil
    ) {
        self.provider = provider
        self.adapter = adapter
        self.model = model
        self.baseURL = baseURL
        self.configured = configured
        self.apiKeyConfigured = apiKeyConfigured
        self.apiKeyEnvName = apiKeyEnvName
    }

    private enum CodingKeys: String, CodingKey {
        case provider, adapter, model, baseURL, configured, apiKeyConfigured, apiKeyEnvName
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.provider = try container.decodeIfPresent(String.self, forKey: .provider)
        self.adapter = try container.decodeIfPresent(String.self, forKey: .adapter)
        self.model = try container.decodeIfPresent(String.self, forKey: .model)
        self.baseURL = try container.decodeIfPresent(String.self, forKey: .baseURL)
        self.configured = try container.decodeIfPresent(Bool.self, forKey: .configured) ?? false
        self.apiKeyConfigured = try container.decodeIfPresent(Bool.self, forKey: .apiKeyConfigured) ?? false
        self.apiKeyEnvName = try container.decodeIfPresent(String.self, forKey: .apiKeyEnvName)
    }
}

struct TelegramConfig: Codable, Equatable, Sendable {
    var allowedUserId: String?
    var appBaseUrl: String?
    var botUsername: String?
    var configured: Bool
    var botTokenSet: Bool
    var allowedUserIdSet: Bool
    var webhookSecretSet: Bool
    var appBaseUrlSet: Bool
    var webhookUrl: String?
    var sources: [String: String]?

    init(
        allowedUserId: String? = nil,
        appBaseUrl: String? = nil,
        botUsername: String? = nil,
        configured: Bool = false,
        botTokenSet: Bool = false,
        allowedUserIdSet: Bool = false,
        webhookSecretSet: Bool = false,
        appBaseUrlSet: Bool = false,
        webhookUrl: String? = nil,
        sources: [String: String]? = nil
    ) {
        self.allowedUserId = allowedUserId
        self.appBaseUrl = appBaseUrl
        self.botUsername = botUsername
        self.configured = configured
        self.botTokenSet = botTokenSet
        self.allowedUserIdSet = allowedUserIdSet
        self.webhookSecretSet = webhookSecretSet
        self.appBaseUrlSet = appBaseUrlSet
        self.webhookUrl = webhookUrl
        self.sources = sources
    }

    private enum CodingKeys: String, CodingKey {
        case allowedUserId, appBaseUrl, botUsername, configured, botTokenSet, allowedUserIdSet
        case webhookSecretSet, appBaseUrlSet, webhookUrl, sources
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.allowedUserId = try container.decodeIfPresent(String.self, forKey: .allowedUserId)
        self.appBaseUrl = try container.decodeIfPresent(String.self, forKey: .appBaseUrl)
        self.botUsername = try container.decodeIfPresent(String.self, forKey: .botUsername)
        self.configured = try container.decodeIfPresent(Bool.self, forKey: .configured) ?? false
        self.botTokenSet = try container.decodeIfPresent(Bool.self, forKey: .botTokenSet) ?? false
        self.allowedUserIdSet = try container.decodeIfPresent(Bool.self, forKey: .allowedUserIdSet) ?? false
        self.webhookSecretSet = try container.decodeIfPresent(Bool.self, forKey: .webhookSecretSet) ?? false
        self.appBaseUrlSet = try container.decodeIfPresent(Bool.self, forKey: .appBaseUrlSet) ?? false
        self.webhookUrl = try container.decodeIfPresent(String.self, forKey: .webhookUrl)
        self.sources = try container.decodeIfPresent([String: String].self, forKey: .sources)
    }
}

struct WebhookEnvelope: Decodable, Equatable, Sendable {
    var webhookUrl: String?
    var webhookInfo: TelegramWebhookInfo?
}

struct TelegramWebhookInfo: Decodable, Equatable, Sendable {
    var url: String?
    var pendingUpdateCount: Int?
    var lastErrorDate: Int?
    var lastErrorMessage: String?

    enum CodingKeys: String, CodingKey {
        case url
        case pendingUpdateCount = "pending_update_count"
        case lastErrorDate = "last_error_date"
        case lastErrorMessage = "last_error_message"
    }
}

// MARK: - Sync metadata

enum SyncSource: String, Equatable, Codable, Sendable {
    case live
    case cache
}

struct APIResponseMetadata: Equatable, Sendable {
    var path: String
    var source: SyncSource
    var receivedAt: Date
    var cachedAt: Date?
    var statusCode: Int?
    var message: String?

    var isCached: Bool { source == .cache }
}

struct APIResult<Value: Sendable>: Sendable {
    var value: Value
    var metadata: APIResponseMetadata
}

struct SyncSectionState: Identifiable, Equatable, Sendable {
    enum Status: String, Equatable, Sendable {
        case live
        case cached
        case failed
        case waiting
    }

    var id: String
    var title: String
    var status: Status
    var updatedAt: Date?
    var message: String?

    static func waiting(_ id: String, title: String) -> SyncSectionState {
        SyncSectionState(id: id, title: title, status: .waiting, updatedAt: nil, message: nil)
    }

    static func from(_ metadata: APIResponseMetadata, id: String, title: String) -> SyncSectionState {
        SyncSectionState(
            id: id,
            title: title,
            status: metadata.isCached ? .cached : .live,
            updatedAt: metadata.cachedAt ?? metadata.receivedAt,
            message: metadata.message
        )
    }

    static func failed(_ id: String, title: String, message: String) -> SyncSectionState {
        SyncSectionState(id: id, title: title, status: .failed, updatedAt: nil, message: message)
    }
}

struct SyncSnapshot: Equatable, Sendable {
    var sections: [SyncSectionState] = []
    var lastCompletedAt: Date?

    var hasCachedData: Bool { sections.contains { $0.status == .cached } }
    var hasFailures: Bool { sections.contains { $0.status == .failed } }

    var summary: String {
        if sections.isEmpty { return "Waiting to sync" }
        if hasFailures && hasCachedData { return "Partially updated · some cached" }
        if hasFailures { return "Partially updated" }
        if hasCachedData { return "Offline · showing cached snapshot" }
        if let lastCompletedAt { return "Synced \(Self.relativeString(since: lastCompletedAt))" }
        return "Synced"
    }

    private static func relativeString(since date: Date) -> String {
        let seconds = max(0, Int(Date().timeIntervalSince(date)))
        if seconds < 5 { return "now" }
        if seconds < 60 { return "\(seconds)s ago" }
        let minutes = seconds / 60
        if minutes < 60 { return "\(minutes)m ago" }
        let hours = minutes / 60
        if hours < 24 { return "\(hours)h ago" }
        return "\(hours / 24)d ago"
    }
}

// MARK: - Helpers

extension KeyedDecodingContainer {
    func decodeBoolFromInt(forKey key: Key, defaultValue: Bool) throws -> Bool {
        if let bool = try? decodeIfPresent(Bool.self, forKey: key) { return bool }
        if let int = try? decodeIfPresent(Int.self, forKey: key) { return int != 0 }
        if let string = try? decodeIfPresent(String.self, forKey: key) {
            switch string.lowercased() {
            case "1", "true", "yes":
                return true
            case "0", "false", "no":
                return false
            default:
                return defaultValue
            }
        }
        return defaultValue
    }

    func decodeLossyDouble(forKey key: Key) throws -> Double? {
        if let double = try? decodeIfPresent(Double.self, forKey: key) { return double }
        if let int = try? decodeIfPresent(Int.self, forKey: key) { return Double(int) }
        if let string = try? decodeIfPresent(String.self, forKey: key) { return Double(string) }
        return nil
    }

}

// MARK: - Desk Chat Models

struct DeskChatMessage: Codable, Identifiable, Equatable, Hashable, Sendable {
    let id: Int
    var role: String
    var content: String
    var toolCallsJson: String?
    var ingestionId: Int?
    var createdAt: String

    enum CodingKeys: String, CodingKey {
        case id, role, content
        case toolCallsJson = "tool_calls_json"
        case ingestionId = "ingestion_id"
        case createdAt = "created_at"
    }
    
    // Derived properties to parse tool_calls_json if needed
    var isAssistant: Bool { role == "assistant" }
    var isUser: Bool { role == "user" }
}

struct ConversationSummary: Codable, Identifiable, Equatable, Hashable, Sendable {
    let id: Int
    var title: String?
    var externalKey: String
    var messageCount: Int
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id, title
        case externalKey = "external_key"
        case messageCount = "message_count"
        case updatedAt = "updated_at"
    }
}

struct DeskChatSSEEvent: Equatable, Sendable {
    enum EventKind: Equatable, Sendable {
        case token(String)
        case toolCall(name: String)
        case done(DonePayload)
        case error(String)
    }
    let kind: EventKind
}

struct DonePayload: Codable, Equatable, Sendable {
    var mode: String
    var reply: String
    var ingestionId: Int?
    
    enum CodingKeys: String, CodingKey {
        case mode, reply
        case ingestionId = "ingestionId"
    }
}

struct AskScope: Codable, Equatable, Sendable {
    var module: String
    var route: String
}

struct AskContextRef: Codable, Equatable, Sendable {
    var module: String
    var id: Int
    var title: String
}

struct AskPayload: Encodable, Sendable {
    var question: String
    var scope: AskScope?
    var contextRef: AskContextRef?
    
    enum CodingKeys: String, CodingKey {
        case question, scope
        case contextRef = "contextRef"
    }
}

struct ConversationListResponse: Decodable, Equatable, Sendable {
    var conversations: [ConversationSummary]
}

struct MessageListResponse: Decodable, Equatable, Sendable {
    var messages: [DeskChatMessage]
}

struct ConversationCreateResponse: Decodable, Equatable, Sendable {
    var conversation: ConversationSummary
}
