import Foundation

enum DisplayFormatters {
    static func currency(_ value: Double, code: String = "USD") -> String {
        value.formatted(.currency(code: code))
    }

    static func number(_ value: Int) -> String {
        value.formatted(.number)
    }

    static func minutes(_ value: Int) -> String {
        value > 0 ? "\(value.formatted())m" : "—"
    }
}
