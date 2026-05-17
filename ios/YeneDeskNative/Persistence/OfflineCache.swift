import Foundation
import SwiftData

struct CachedResponseEntry: Sendable {
    var payload: Data
    var createdAt: Date
}

@MainActor
final class OfflineCache {
    private let context: ModelContext

    init(context: ModelContext) {
        self.context = context
    }

    func data(forKey key: String) -> Data? {
        entry(forKey: key)?.payload
    }

    func entry(forKey key: String) -> CachedResponseEntry? {
        let lookupKey = key
        let descriptor = FetchDescriptor<CachedResponse>(
            predicate: #Predicate<CachedResponse> { item in
                item.key == lookupKey
            },
            sortBy: [SortDescriptor(\CachedResponse.createdAt, order: .reverse)]
        )
        guard let match = try? context.fetch(descriptor).first else { return nil }
        return CachedResponseEntry(payload: match.payload, createdAt: match.createdAt)
    }

    @discardableResult
    func store(_ data: Data, forKey key: String) -> Bool {
        let lookupKey = key
        let descriptor = FetchDescriptor<CachedResponse>(
            predicate: #Predicate<CachedResponse> { item in
                item.key == lookupKey
            }
        )
        if let existing = try? context.fetch(descriptor).first {
            existing.payload = data
            existing.createdAt = Date()
        } else {
            context.insert(CachedResponse(key: key, payload: data))
        }
        do {
            try context.save()
            return true
        } catch {
            assertionFailure("Failed to store offline cache entry: \(error.localizedDescription)")
            return false
        }
    }

    func removeAll() {
        do {
            try context.delete(model: CachedResponse.self)
            try context.save()
        } catch {
            assertionFailure("Failed to clear offline cache: \(error.localizedDescription)")
        }
    }
}
