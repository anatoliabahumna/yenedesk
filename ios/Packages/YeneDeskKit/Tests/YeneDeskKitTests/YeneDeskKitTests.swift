import XCTest
import YeneDeskAPI
import YeneDeskApplication
import YeneDeskDomain
import YeneDeskPersistence

final class YeneDeskKitTests: XCTestCase {
    func testTypedEndpointsUseBackendPaths() {
        XCTAssertEqual(YeneDeskEndpoint.integrationStatus.path, "/api/integrations/status")
        XCTAssertEqual(YeneDeskEndpoint.collection(.tasks).path, "/api/tasks")
        XCTAssertEqual(YeneDeskEndpoint.weatherSearch("New York").path, "/api/dashboard/weather-search?q=New%20York")
    }

    func testMemoryCacheStoresAndClearsEntries() async {
        let cache = MemoryCache<String>()
        await cache.store("snapshot", forKey: "dashboard")

        let entry = await cache.value(forKey: "dashboard")
        XCTAssertEqual(entry?.value, "snapshot")

        await cache.removeAll()
        let cleared = await cache.value(forKey: "dashboard")
        XCTAssertNil(cleared)
    }

    func testDataChangeBusPublishesRevisions() async {
        let bus = DataChangeBus()
        let first = await bus.publish(.module(.tasks))
        let second = await bus.publish(.module(.notes))
        let snapshot = await bus.snapshot()

        XCTAssertEqual(first, 1)
        XCTAssertEqual(second, 2)
        XCTAssertEqual(snapshot.revision, 2)
        XCTAssertEqual(snapshot.latestChange, .module(.notes))
    }
}
