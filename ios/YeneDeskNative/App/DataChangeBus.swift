import Foundation

enum DataChange: Equatable {
    case workspace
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
}
