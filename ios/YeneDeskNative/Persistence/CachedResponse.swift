import Foundation
import SwiftData

@Model
final class CachedResponse {
    @Attribute(.unique) var key: String
    var payload: Data
    var createdAt: Date

    init(key: String, payload: Data, createdAt: Date = Date()) {
        self.key = key
        self.payload = payload
        self.createdAt = createdAt
    }
}
