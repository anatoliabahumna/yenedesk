import XCTest
@testable import YeneDeskNative

final class DateUtilitiesTests: XCTestCase {
    func testLocalDateStringUsesISODay() {
        let components = DateComponents(calendar: Calendar(identifier: .gregorian), timeZone: TimeZone(secondsFromGMT: 0), year: 2026, month: 4, day: 30, hour: 12)
        let date = components.date!
        XCTAssertEqual(DateUtilities.localDateString(date), "2026-04-30")
    }

    func testWeekRangeStartsOnMonday() {
        let components = DateComponents(calendar: Calendar(identifier: .gregorian), timeZone: TimeZone(secondsFromGMT: 0), year: 2026, month: 4, day: 30, hour: 12)
        let date = components.date!
        let range = DateUtilities.weekRange(containing: date)
        XCTAssertEqual(DateUtilities.localDateString(range.start), "2026-04-27")
        XCTAssertEqual(DateUtilities.localDateString(range.end), "2026-05-03")
    }
}
