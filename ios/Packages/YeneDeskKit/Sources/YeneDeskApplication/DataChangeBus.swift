import Foundation
import YeneDeskDomain

public actor DataChangeBus {
    private var revision = 0
    private var latestChange: DataChange?

    public init() {}

    @discardableResult
    public func publish(_ change: DataChange = .workspace) -> Int {
        latestChange = change
        revision += 1
        return revision
    }

    public func snapshot() -> (revision: Int, latestChange: DataChange?) {
        (revision, latestChange)
    }
}
