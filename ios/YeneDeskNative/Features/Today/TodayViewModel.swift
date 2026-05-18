import Combine
import Foundation
import SwiftUI

@MainActor
final class TodayViewModel: ObservableObject {
    struct Snapshot {
        var meta: SnapshotMeta?
        var context = DashboardContext()
        var priority = PrioritySections(now: [], later: [], done: [])
        var recentNotes: [Note] = []
        var inbox = InboxResponse(pending: [], recent: [])
        var signals = DashboardSignals()
        var attention: [AttentionItem] = []
        var nextActions: [NextActionItem] = []
        var recentChanges: [RecentChangeItem] = []
    }

    @Published var snapshot = Snapshot()
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var sync = SyncSnapshot()
    @Published var askAnswer: String?
    @Published var lastCaptureMessage: String?
    private var replayedEnabledModules: [ModuleKind] = []

    var showingCachedData: Bool { sync.hasCachedData && !isLoading }

    private let api: any APIClientProtocol
    private let captureService: CaptureService
    private var refreshGate = RefreshGate()

    init(api: any APIClientProtocol) {
        self.api = api
        self.captureService = CaptureService(api: api)
    }

    var apiClient: any APIClientProtocol { api }

    func refresh() async {
        let generation = refreshGate.begin()
        isLoading = true
        errorMessage = nil
        defer {
            if refreshGate.isCurrent(generation) { isLoading = false }
        }

        if let cached: APIResult<DashboardSummaryResponse> = try? await api.cached(APIEndpoints.dashboardSummary) {
            apply(cached, generation: generation, animated: false)
        }

        appendReplayedEnabledModules(await captureService.flushOfflineDrafts())

        do {
            let result: APIResult<DashboardSummaryResponse> = try await api.getWithMetadata(APIEndpoints.dashboardSummary)
            apply(result, generation: generation, animated: true)
        } catch {
            guard refreshGate.isCurrent(generation), !RefreshSupport.isCancellation(error) else { return }
            sync = SyncSnapshot(sections: [.failed("dashboard", title: "Dashboard snapshot", message: error.localizedDescription)], lastCompletedAt: Date())
            errorMessage = error.localizedDescription
        }
    }

    func toggle(task: TaskItem) async {
        do {
            let _: TaskItem = try await api.put(APIEndpoints.taskToggle(task.id), body: EmptyBody())
            DataChangeBus.shared.publish(.tasks)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func delete(task: TaskItem) async {
        do {
            try await api.delete(APIEndpoints.task(task.id))
            DataChangeBus.shared.publish(.tasks)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func confirmIngestion(_ ingestion: Ingestion) async {
        do {
            let confirmed: Ingestion = try await api.post(APIEndpoints.inboxConfirm(ingestion.id))
            DataChangeBus.shared.publish(confirmed.scopedDataChange)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func saveCapture(type: CaptureKind, title: String, body: String, dueDate: String?) async throws -> CaptureOutcome {
        let outcome = try await captureService.save(type: type, title: title, body: body, dueDate: dueDate)
        lastCaptureMessage = outcome.message
        DataChangeBus.shared.publish(outcome.change)
        return outcome
    }

    func showModuleEnabledToast(_ module: ModuleKind) {
        let message = "\(module.title) added · manage in Settings"
        lastCaptureMessage = message
        Task {
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            await MainActor.run {
                if self.lastCaptureMessage == message {
                    withAnimation { self.lastCaptureMessage = nil }
                }
            }
        }
    }

    func consumeReplayedEnabledModules() -> [ModuleKind] {
        defer { replayedEnabledModules.removeAll() }
        return replayedEnabledModules
    }

    private func appendReplayedEnabledModules(_ modules: [ModuleKind]) {
        for module in modules where !replayedEnabledModules.contains(module) {
            replayedEnabledModules.append(module)
        }
    }

    func askDesk(_ question: String) async throws {
        askAnswer = nil
        let response: AskResponse = try await api.post(APIEndpoints.dashboardAsk, body: AskPayload(question: question))
        askAnswer = response.reply
    }

    private func apply(_ result: APIResult<DashboardSummaryResponse>, generation: Int, animated: Bool) {
        guard refreshGate.isCurrent(generation) else { return }
        let nextSnapshot = Snapshot(
            meta: result.value.meta,
            context: result.value.context,
            priority: result.value.priority,
            recentNotes: result.value.recentNotes,
            inbox: result.value.inbox,
            signals: result.value.signals,
            attention: result.value.attention,
            nextActions: result.value.nextActions,
            recentChanges: result.value.recentChanges
        )
        if animated {
            withAnimation(.spring(response: 0.45, dampingFraction: 0.86)) {
                snapshot = nextSnapshot
            }
        } else {
            snapshot = nextSnapshot
        }
        sync = SyncSnapshot(sections: [.from(result.metadata, id: "dashboard", title: "Dashboard snapshot")], lastCompletedAt: Date())
        errorMessage = result.metadata.message
    }
}

@MainActor
final class TasksViewModel: ObservableObject {
    @Published var openTasks: [TaskItem] = []
    @Published var completedTasks: [TaskItem] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var sync = SyncSnapshot()

    private let api: any APIClientProtocol
    private var refreshGate = RefreshGate()

    init(api: any APIClientProtocol) { self.api = api }

    func refresh() async {
        let generation = refreshGate.begin()
        isLoading = true
        defer {
            if refreshGate.isCurrent(generation) { isLoading = false }
        }
        if let open: APIResult<[TaskItem]> = try? await api.cached(APIEndpoints.tasks(completed: false, limit: APIEndpoints.maxTaskListLimit)),
           let completed: APIResult<[TaskItem]> = try? await api.cached(APIEndpoints.tasks(completed: true, limit: APIEndpoints.maxTaskListLimit)) {
            apply(open: open, completed: completed, generation: generation)
        }
        do {
            async let open: APIResult<[TaskItem]> = api.getWithMetadata(APIEndpoints.tasks(completed: false, limit: APIEndpoints.maxTaskListLimit))
            async let completed: APIResult<[TaskItem]> = api.getWithMetadata(APIEndpoints.tasks(completed: true, limit: APIEndpoints.maxTaskListLimit))
            let (openResult, completedResult) = try await (open, completed)
            apply(open: openResult, completed: completedResult, generation: generation)
        } catch {
            guard refreshGate.isCurrent(generation), !RefreshSupport.isCancellation(error) else { return }
            errorMessage = error.localizedDescription
            sync = SyncSnapshot(sections: [.failed("tasks", title: "Tasks", message: error.localizedDescription)], lastCompletedAt: Date())
        }
    }

    func save(id: Int?, content: String, type: TaskKind, dueDate: String?) async throws {
        let errors = Validators.validateTask(content: content)
        guard errors.isEmpty else { throw errors[0] }
        let payload = TaskPayload(content: content, type: type, dueDate: dueDate?.nilIfBlank)
        if let id {
            let _: TaskItem = try await api.patch(APIEndpoints.task(id), body: payload)
        } else {
            let _: TaskItem = try await api.post(APIEndpoints.tasks, body: payload)
        }
        DataChangeBus.shared.publish(.tasks)
    }

    func toggle(_ task: TaskItem) async throws {
        let _: TaskItem = try await api.put(APIEndpoints.taskToggle(task.id), body: EmptyBody())
        DataChangeBus.shared.publish(.tasks)
    }

    func delete(_ task: TaskItem) async throws {
        try await api.delete(APIEndpoints.task(task.id))
        DataChangeBus.shared.publish(.tasks)
    }

    private func apply(open: APIResult<[TaskItem]>, completed: APIResult<[TaskItem]>, generation: Int) {
        guard refreshGate.isCurrent(generation) else { return }
        openTasks = open.value
        completedTasks = completed.value
        sync = SyncSnapshot(sections: [
            .from(open.metadata, id: "openTasks", title: "Open tasks"),
            .from(completed.metadata, id: "completedTasks", title: "Completed tasks")
        ], lastCompletedAt: Date())
        errorMessage = nil
    }
}

@MainActor
struct CaptureService {
    let api: any APIClientProtocol
    private static var offlineReplayTask: Task<[ModuleKind], Never>?

    func save(type: CaptureKind, title: String, body: String, dueDate: String?) async throws -> CaptureOutcome {
        let trimmedBody = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedBody.isEmpty else { throw ValidationError.required("Capture text") }
        let resolvedType = type == .smart ? CaptureInterpreter.inferKind(from: trimmedBody) : type

        do {
            var outcome = try await saveOnline(type: resolvedType, title: title, body: trimmedBody, dueDate: dueDate)
            outcome.replayedEnabledModules = await flushOfflineDrafts()
            return outcome
        } catch let error as APIError where error.isTransportLike {
            OfflineCaptureStore.append(.init(kind: resolvedType, title: title, body: trimmedBody, dueDate: dueDate))
            return CaptureOutcome(kind: resolvedType, message: "Saved offline draft", change: resolvedType.dataChange, enabledModule: nil)
        }
    }

    func flushOfflineDrafts() async -> [ModuleKind] {
        if let offlineReplayTask = Self.offlineReplayTask {
            _ = await offlineReplayTask.value
            return []
        }
        let task = Task { @MainActor in
            await replayOfflineDrafts()
        }
        Self.offlineReplayTask = task
        let enabledModules = await task.value
        Self.offlineReplayTask = nil
        return enabledModules
    }

    private func replayOfflineDrafts() async -> [ModuleKind] {
        let drafts = OfflineCaptureStore.load()
        guard !drafts.isEmpty else { return [] }
        var replayedIDs = Set<UUID>()
        var enabledModules: [ModuleKind] = []
        for draft in drafts {
            do {
                let outcome = try await saveOnline(type: draft.kind, title: draft.title, body: draft.body, dueDate: draft.dueDate)
                if let module = outcome.enabledModule, !enabledModules.contains(module) {
                    enabledModules.append(module)
                }
                replayedIDs.insert(draft.id)
            } catch let error as APIError where error.isTransportLike {
                continue
            } catch {
                continue
            }
        }
        let remaining = OfflineCaptureStore.load().filter { !replayedIDs.contains($0.id) }
        OfflineCaptureStore.replace(remaining)
        return enabledModules
    }

    private func saveOnline(type resolvedType: CaptureKind, title: String, body trimmedBody: String, dueDate: String?) async throws -> CaptureOutcome {
        switch resolvedType {
        case .smart:
            assertionFailure("Smart capture should resolve before saving.")
            return try await saveOnline(type: .note, title: title, body: trimmedBody, dueDate: dueDate)
        case .note, .journal:
            let noteTitle = title.nilIfBlank ?? CaptureInterpreter.defaultTitle(for: resolvedType, body: trimmedBody)
            let errors = Validators.validateNote(title: noteTitle)
            guard errors.isEmpty else { throw errors[0] }
            let payload = NotePayload(title: noteTitle, content: RichTextCodec.html(fromPlainText: trimmedBody), kind: resolvedType == .journal ? .journal : .note, isPinned: nil)
            let _: Note = try await api.post(APIEndpoints.notes, body: payload)
            return CaptureOutcome(kind: resolvedType, message: "Saved note", change: .notes, enabledModule: nil)
        case .reminder, .focus, .task:
            let errors = Validators.validateTask(content: trimmedBody)
            guard errors.isEmpty else { throw errors[0] }
            let taskType: TaskKind = resolvedType == .reminder ? .reminder : resolvedType == .focus ? .focus : .general
            let inferredDue = dueDate?.nilIfBlank ?? CaptureInterpreter.inferDueDate(from: trimmedBody)
            let _: TaskItem = try await api.post(APIEndpoints.tasks, body: TaskPayload(content: trimmedBody, type: taskType, dueDate: inferredDue))
            return CaptureOutcome(kind: resolvedType, message: inferredDue == nil ? "Added task" : "Added task with due date", change: .tasks, enabledModule: nil)
        case .expense, .income:
            let amount = try CaptureInterpreter.amount(from: trimmedBody)
            let kind: FinanceKind = resolvedType == .income ? .income : .expense
            let category = try await category(named: CaptureInterpreter.categoryName(from: trimmedBody, kind: kind), kind: kind)
            let note = title.nilIfBlank ?? trimmedBody
            let _: FinanceTransaction = try await api.post(APIEndpoints.financeTransactions, body: TransactionPayload(categoryId: category.id, amount: amount, date: DateUtilities.localDateString(), note: note))
            return CaptureOutcome(kind: resolvedType, message: kind == .income ? "Logged income" : "Logged expense", change: .finance, enabledModule: .finance)
        case .workout:
            let minutes = CaptureInterpreter.minutes(from: trimmedBody) ?? 0
            let workoutType = CaptureInterpreter.workoutType(from: trimmedBody)
            let _: Workout = try await api.post(APIEndpoints.fitnessWorkouts, body: WorkoutPayload(date: DateUtilities.localDateString(), type: workoutType, durationMinutes: minutes, caloriesBurned: 0, steps: CaptureInterpreter.steps(from: trimmedBody) ?? 0, note: trimmedBody))
            return CaptureOutcome(kind: resolvedType, message: "Logged movement", change: .fitness, enabledModule: .fitness)
        case .meal:
            let mealType = CaptureInterpreter.mealType(from: trimmedBody)
            let _: MealPlan = try await api.post(APIEndpoints.mealPlans, body: MealPlanPayload(date: DateUtilities.localDateString(), type: mealType, recipeId: nil, note: trimmedBody))
            return CaptureOutcome(kind: resolvedType, message: "Planned meal", change: .meals, enabledModule: .meal)
        }
    }

    private func category(named proposedName: String, kind: FinanceKind) async throws -> FinanceCategory {
        let categories: [FinanceCategory] = try await api.get(APIEndpoints.financeCategories)
        if let match = categories.first(where: { $0.kind == kind && $0.name.localizedCaseInsensitiveCompare(proposedName) == .orderedSame }) {
            return match
        }
        if let fallback = categories.first(where: { $0.kind == kind && ["capture", "general", "uncategorized"].contains($0.name.lowercased()) }) {
            return fallback
        }
        let created: FinanceCategory = try await api.post(APIEndpoints.financeCategories, body: CategoryPayload(name: proposedName, kind: kind))
        return created
    }
}

struct OfflineCaptureDraft: Codable, Equatable, Identifiable, Sendable {
    var id = UUID()
    var kind: CaptureKind
    var title: String
    var body: String
    var dueDate: String?
    var createdAt = Date()
}

enum OfflineCaptureStore {
    private static let key = "offlineCaptureDrafts.v3"
    private static let decoder = JSONDecoder()
    private static let encoder = JSONEncoder()

    static func load() -> [OfflineCaptureDraft] {
        guard let data = UserDefaults.standard.data(forKey: key) else { return [] }
        return (try? decoder.decode([OfflineCaptureDraft].self, from: data)) ?? []
    }

    static func append(_ draft: OfflineCaptureDraft) {
        var drafts = load()
        drafts.append(draft)
        replace(drafts)
    }

    static func replace(_ drafts: [OfflineCaptureDraft]) {
        guard !drafts.isEmpty else {
            clear()
            return
        }
        if let data = try? encoder.encode(drafts) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }

    static func clear() {
        UserDefaults.standard.removeObject(forKey: key)
    }
}

struct CaptureOutcome: Equatable, Sendable {
    var kind: CaptureKind
    var message: String
    var change: DataChange
    var enabledModule: ModuleKind? = nil
    var replayedEnabledModules: [ModuleKind] = []
}

enum CaptureKind: String, CaseIterable, Identifiable, Codable, Sendable {
    case smart
    case note
    case journal
    case reminder
    case focus
    case task
    case expense
    case income
    case workout
    case meal

    var id: String { rawValue }

    var title: String {
        switch self {
        case .smart: return "Smart"
        case .note: return "Note"
        case .journal: return "Journal"
        case .reminder: return "Reminder"
        case .focus: return "Focus"
        case .task: return "Task"
        case .expense: return "Expense"
        case .income: return "Income"
        case .workout: return "Workout"
        case .meal: return "Meal"
        }
    }

    var systemImage: String {
        switch self {
        case .smart: return "sparkles"
        case .note: return "note.text"
        case .journal: return "book.closed"
        case .reminder: return "bell"
        case .focus: return "target"
        case .task: return "checkmark.circle"
        case .expense: return "creditcard"
        case .income: return "arrow.down.circle"
        case .workout: return "figure.run"
        case .meal: return "fork.knife"
        }
    }

    var dataChange: DataChange {
        switch self {
        case .smart:
            return .workspace
        case .note, .journal:
            return .notes
        case .reminder, .focus, .task:
            return .tasks
        case .expense, .income:
            return .finance
        case .workout:
            return .fitness
        case .meal:
            return .meals
        }
    }
}

enum CaptureInterpreter {
    static func inferKind(from text: String) -> CaptureKind {
        let lower = text.lowercased()
        if lower.contains("paid") || lower.contains("spent") || lower.contains("bought") || lower.contains("expense") { return .expense }
        if lower.contains("received") || lower.contains("income") || lower.contains("invoice paid") { return .income }
        if lower.contains("workout") || lower.contains("ran") || lower.contains("walked") || lower.contains("cycling") || lower.contains("gym") { return .workout }
        if lower.contains("breakfast") || lower.contains("lunch") || lower.contains("dinner") || lower.contains("meal") { return .meal }
        if lower.contains("tomorrow") || lower.contains("todo") || lower.contains("call ") || lower.contains("email ") { return .task }
        return .note
    }

    static func inferDueDate(from text: String) -> String? {
        let lower = text.lowercased()
        if lower.contains("tomorrow") { return DateUtilities.localDateString(DateUtilities.addingDays(1)) }
        if lower.contains("today") { return DateUtilities.localDateString() }
        return nil
    }

    static func defaultTitle(for kind: CaptureKind, body: String) -> String {
        let firstLine = body.components(separatedBy: .newlines).first?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfBlank
        if let firstLine { return String(firstLine.prefix(80)) }
        return kind == .journal ? "Journal entry" : "Quick note"
    }

    static func amount(from text: String) throws -> Double {
        let patterns = [#"(?:[$€£])?\s*(\d+(?:[.,]\d{1,2})?)"#]
        for pattern in patterns {
            guard let regex = try? NSRegularExpression(pattern: pattern) else { continue }
            let range = NSRange(text.startIndex..<text.endIndex, in: text)
            if let match = regex.firstMatch(in: text, range: range), match.numberOfRanges > 1, let valueRange = Range(match.range(at: 1), in: text) {
                let value = text[valueRange].replacingOccurrences(of: ",", with: ".")
                if let amount = Double(value), amount > 0 { return amount }
            }
        }
        throw ValidationError.required("Amount")
    }

    static func minutes(from text: String) -> Int? {
        let lower = text.lowercased()
        let patterns: [(String, Int)] = [
            (#"(\d+)\s*(?:m|min|mins|minutes)"#, 1),
            (#"(\d+)\s*(?:h|hr|hour|hours)"#, 60)
        ]
        for (pattern, multiplier) in patterns {
            guard let regex = try? NSRegularExpression(pattern: pattern) else { continue }
            let range = NSRange(lower.startIndex..<lower.endIndex, in: lower)
            if let match = regex.firstMatch(in: lower, range: range), match.numberOfRanges > 1, let valueRange = Range(match.range(at: 1), in: lower), let value = Int(lower[valueRange]) {
                return value * multiplier
            }
        }
        return nil
    }

    static func steps(from text: String) -> Int? {
        let lower = text.lowercased().replacingOccurrences(of: ",", with: "")
        guard let regex = try? NSRegularExpression(pattern: #"(\d+)\s*(?:steps)"#) else { return nil }
        let range = NSRange(lower.startIndex..<lower.endIndex, in: lower)
        guard let match = regex.firstMatch(in: lower, range: range), let valueRange = Range(match.range(at: 1), in: lower) else { return nil }
        return Int(lower[valueRange])
    }

    static func workoutType(from text: String) -> String {
        let lower = text.lowercased()
        if lower.contains("run") || lower.contains("ran") { return "Running" }
        if lower.contains("walk") { return "Walking" }
        if lower.contains("cycle") || lower.contains("bike") { return "Cycling" }
        if lower.contains("yoga") { return "Yoga" }
        if lower.contains("gym") { return "Gym" }
        return "Movement"
    }

    static func mealType(from text: String) -> MealType {
        let lower = text.lowercased()
        if lower.contains("breakfast") { return .breakfast }
        if lower.contains("lunch") { return .lunch }
        if lower.contains("snack") { return .snack }
        return .dinner
    }

    static func categoryName(from text: String, kind: FinanceKind) -> String {
        let lower = text.lowercased()
        if kind == .income { return "Income" }
        if lower.contains("lunch") || lower.contains("dinner") || lower.contains("coffee") || lower.contains("food") || lower.contains("grocer") { return "Food" }
        if lower.contains("uber") || lower.contains("taxi") || lower.contains("train") || lower.contains("transport") { return "Transport" }
        return "Capture"
    }
}

private extension APIResponseMetadata {
    func with(source: SyncSource, message: String?) -> APIResponseMetadata {
        APIResponseMetadata(path: path, source: source, receivedAt: receivedAt, cachedAt: cachedAt, statusCode: statusCode, message: message)
    }
}
