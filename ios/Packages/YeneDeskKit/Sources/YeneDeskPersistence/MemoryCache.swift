import Foundation
import YeneDeskDomain

public struct CacheEntry<Value: Sendable>: Sendable {
    public var value: Value
    public var createdAt: Date

    public init(value: Value, createdAt: Date = Date()) {
        self.value = value
        self.createdAt = createdAt
    }
}

public actor MemoryCache<Value: Sendable> {
    private var storage: [String: CacheEntry<Value>] = [:]

    public init() {}

    public func value(forKey key: String) -> CacheEntry<Value>? {
        storage[key]
    }

    public func store(_ value: Value, forKey key: String, createdAt: Date = Date()) {
        storage[key] = CacheEntry(value: value, createdAt: createdAt)
    }

    public func removeAll() {
        storage.removeAll()
    }
}
