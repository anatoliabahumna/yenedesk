import Foundation

enum DateUtilities {
    private static func makeDateOnlyFormatter() -> DateFormatter {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }

    static func localDateString(_ date: Date = Date()) -> String {
        makeDateOnlyFormatter().string(from: date)
    }

    static func parseDateLike(_ value: String?) -> Date? {
        guard let value, !value.isEmpty else { return nil }
        if value.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil {
            return makeDateOnlyFormatter().date(from: value)
        }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let parsed = iso.date(from: value) { return parsed }
        iso.formatOptions = [.withInternetDateTime]
        if let parsed = iso.date(from: value) { return parsed }
        return nil
    }

    static func weekRange(containing date: Date = Date(), calendar inputCalendar: Calendar = .current) -> (start: Date, end: Date) {
        var calendar = inputCalendar
        calendar.firstWeekday = 2 // Monday
        let start = calendar.dateInterval(of: .weekOfYear, for: date)?.start ?? calendar.startOfDay(for: date)
        let end = calendar.date(byAdding: DateComponents(day: 7, second: -1), to: start) ?? date
        return (start, end)
    }

    static func isWithin(_ value: String?, start: Date, end: Date) -> Bool {
        guard let parsed = parseDateLike(value) else { return false }
        return parsed >= start && parsed <= end
    }

    static func addingDays(_ days: Int, to date: Date = Date()) -> Date {
        Calendar.current.date(byAdding: .day, value: days, to: date) ?? date
    }

    static func formatShort(_ value: String?) -> String {
        guard let date = parseDateLike(value) else { return "—" }
        return date.formatted(.dateTime.month(.abbreviated).day())
    }

    static func formatRelative(_ value: String?) -> String {
        guard let date = parseDateLike(value) else { return "No date" }
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: Date())
        let target = calendar.startOfDay(for: date)
        let days = calendar.dateComponents([.day], from: today, to: target).day ?? 0
        switch days {
        case 0: return "Today"
        case 1: return "Tomorrow"
        case -1: return "Yesterday"
        case let value where value > 1 && value <= 6: return "In \(value) days"
        case let value where value < -1 && value >= -6: return "\(abs(value)) days ago"
        default: return date.formatted(.dateTime.month(.abbreviated).day())
        }
    }

    static func formatDateTime(_ value: String?) -> String {
        guard let date = parseDateLike(value) else { return "—" }
        return date.formatted(.dateTime.month(.abbreviated).day().hour().minute())
    }
}
