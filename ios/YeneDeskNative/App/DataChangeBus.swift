import Foundation

enum DataChange: Equatable, Hashable, Sendable {
    case tasks
    case notes
    case inbox
    case finance
    case fitness
    case meals
    case settings
    case workspace

    func affectsDashboard(modules: ModuleFlags) -> Bool {
        switch self {
        case .tasks, .notes, .inbox, .settings, .workspace:
            return true
        case .finance:
            return modules.finance
        case .fitness:
            return modules.fitness
        case .meals:
            return modules.meal
        }
    }

    func affectsReview(modules: ModuleFlags) -> Bool {
        switch self {
        case .tasks, .notes, .inbox, .workspace:
            return true
        case .finance:
            return modules.finance
        case .fitness:
            return modules.fitness
        case .meals:
            return modules.meal
        case .settings:
            return false
        }
    }
}

extension Ingestion {
    var scopedDataChange: DataChange {
        let changes = Set(draftActions.map(\.scopedDataChange))
        guard changes.count == 1, let change = changes.first else { return .workspace }
        return change
    }
}

extension DraftAction {
    var scopedDataChange: DataChange {
        switch self {
        case .note:
            return .notes
        case .reminder, .task:
            return .tasks
        case .workout:
            return .fitness
        case .expense:
            return .finance
        case .meal:
            return .meals
        case .unknown:
            return .workspace
        }
    }
}

@MainActor
final class DataChangeBus: ObservableObject {
    static let shared = DataChangeBus()

    @Published private(set) var revision = 0
    @Published private(set) var lastChange: DataChange?

    func publish(_ change: DataChange = .workspace) {
        lastChange = change
        revision += 1
    }

    #if DEBUG
    func resetForTesting() {
        lastChange = nil
        revision = 0
    }
    #endif
}

@MainActor
struct RefreshGate {
    private(set) var generation = 0

    mutating func begin() -> Int {
        generation += 1
        return generation
    }

    func isCurrent(_ candidate: Int) -> Bool {
        candidate == generation && !Task.isCancelled
    }
}

enum RefreshSupport {
    static func isCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        let nsError = error as NSError
        return nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled
    }
}
