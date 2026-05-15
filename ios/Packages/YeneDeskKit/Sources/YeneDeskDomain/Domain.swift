import Foundation

public enum YeneDeskModule: String, CaseIterable, Sendable {
    case dashboard
    case tasks
    case notes
    case inbox
    case finance
    case fitness
    case meal
    case integrations
}

public enum DataChange: Equatable, Sendable {
    case workspace
    case module(YeneDeskModule)
}

public struct WeatherLocation: Codable, Equatable, Sendable {
    public var latitude: Double
    public var longitude: Double
    public var location: String
    public var timezone: String

    public init(latitude: Double, longitude: Double, location: String, timezone: String) {
        self.latitude = latitude
        self.longitude = longitude
        self.location = location
        self.timezone = timezone
    }
}
