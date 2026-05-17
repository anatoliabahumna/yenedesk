import Foundation

enum ValidationError: LocalizedError, Equatable, Sendable {
    case required(String)
    case tooLong(String, Int)
    case positive(String)
    case invalidURL

    var errorDescription: String? {
        switch self {
        case .required(let field): return "\(field) is required."
        case .tooLong(let field, let limit): return "\(field) must be under \(limit) characters."
        case .positive(let field): return "\(field) must be greater than 0."
        case .invalidURL: return "Enter a valid URL."
        }
    }
}

enum Validators {
    static func require(_ value: String, field: String) -> ValidationError? {
        value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? .required(field) : nil
    }

    static func maxLength(_ value: String, field: String, limit: Int) -> ValidationError? {
        value.count > limit ? .tooLong(field, limit) : nil
    }

    static func positive(_ value: Double, field: String) -> ValidationError? {
        value > 0 ? nil : .positive(field)
    }

    static func validateNote(title: String) -> [ValidationError] {
        [require(title, field: "Title"), maxLength(title, field: "Title", limit: 100)].compactMap { $0 }
    }

    static func validateTask(content: String) -> [ValidationError] {
        [require(content, field: "Task")].compactMap { $0 }
    }

    static func validateCategory(name: String) -> [ValidationError] {
        [require(name, field: "Category name"), maxLength(name, field: "Category name", limit: 50)].compactMap { $0 }
    }

    static func validateTransaction(categoryId: Int?, amount: Double, date: String) -> [ValidationError] {
        var errors: [ValidationError] = []
        if categoryId == nil { errors.append(.required("Category")) }
        if let error = positive(amount, field: "Amount") { errors.append(error) }
        if let error = require(date, field: "Date") { errors.append(error) }
        return errors
    }
}
