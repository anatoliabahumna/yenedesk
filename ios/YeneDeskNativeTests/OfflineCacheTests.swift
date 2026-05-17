import SwiftData
import XCTest
@testable import YeneDeskNative

@MainActor
final class OfflineCacheTests: XCTestCase {
    func testStoreReadAndReplace() throws {
        let harness = try makeCache()
        let cache = harness.cache
        let key = "https://example.com/api/dashboard/summary"

        XCTAssertTrue(cache.store(Data("first".utf8), forKey: key))
        XCTAssertEqual(cache.data(forKey: key), Data("first".utf8))

        XCTAssertTrue(cache.store(Data("second".utf8), forKey: key))
        XCTAssertEqual(cache.data(forKey: key), Data("second".utf8))
    }

    func testRemoveAllClearsEntries() throws {
        let harness = try makeCache()
        let cache = harness.cache
        cache.store(Data("payload".utf8), forKey: "one")

        cache.removeAll()

        XCTAssertNil(cache.data(forKey: "one"))
    }

    private func makeCache() throws -> (cache: OfflineCache, container: ModelContainer) {
        let container = try ModelContainer(
            for: CachedResponse.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        return (OfflineCache(context: container.mainContext), container)
    }
}
