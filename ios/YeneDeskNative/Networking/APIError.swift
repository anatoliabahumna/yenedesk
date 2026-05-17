import Foundation

enum APIError: LocalizedError, Equatable, Sendable {
    case invalidConfiguration(String)
    case invalidURL
    case transport(String)
    case unauthorized
    case server(status: Int, message: String)
    case decoding(String)
    case emptyResponse

    var errorDescription: String? {
        switch self {
        case .invalidConfiguration(let message): return message
        case .invalidURL: return "The server URL could not be built."
        case .transport(let message): return message
        case .unauthorized: return "The local backend rejected this request. Check the server routes and retry."
        case .server(_, let message): return message
        case .decoding(let message): return "Could not read the server response: \(message)"
        case .emptyResponse: return "The server returned an empty response."
        }
    }
}

struct EmptyBody: Encodable {}
struct EmptyResponse: Decodable, Sendable {}

struct ServerErrorResponse: Decodable, Sendable {
    let error: String?
    let details: [ValidationDetail]?
}

struct ValidationDetail: Decodable, Hashable, Sendable {
    let field: String?
    let message: String?
    let path: [String]?
}
