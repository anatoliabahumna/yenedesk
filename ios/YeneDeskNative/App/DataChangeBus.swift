import Foundation

enum DataChange: Equatable, Sendable {
    case tasks
    case notes
    case inbox
    case finance
    case fitness
    case meals
    case settings
    case workspace

    var affectsDashboard: Bool {
        switch self {
        case .tasks, .notes, .inbox, .finance, .fitness, .meals, .settings, .workspace:
            return true
        }
    }

    var affectsReview: Bool {
        switch self {
        case .tasks, .notes, .inbox, .finance, .fitness, .meals, .workspace:
            return true
        case .settings:
            return false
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
