import Foundation

public struct ZavorthSessionsCompactResponse: Decodable, Sendable {
    public let ok: Bool
    public let reason: String?

    public static func requireSuccess(from data: Data) throws {
        let response = try JSONDecoder().decode(Self.self, from: data)
        guard response.ok else {
            throw ZavorthSessionsCompactError(reason: response.reason)
        }
    }
}

struct ZavorthSessionsCompactError: Error, LocalizedError, Sendable {
    let reason: String?

    var errorDescription: String? {
        self.reason?.trimmedNonEmpty ?? "Thread compaction failed"
    }
}
