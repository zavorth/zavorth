import Foundation

extension ZavorthChatSQLiteTranscriptCache {
    nonisolated static func encodeSessionSettingsExpectation(
        _ expectation: ZavorthChatSessionSettingsExpectation?) -> String?
    {
        guard let expectation,
              let data = try? JSONEncoder().encode(expectation)
        else { return nil }
        return String(bytes: data, encoding: .utf8)
    }

    nonisolated static func decodeSessionSettingsExpectation(
        _ raw: String?) throws -> ZavorthChatSessionSettingsExpectation?
    {
        guard let raw, !raw.isEmpty else { return nil }
        return try JSONDecoder().decode(
            ZavorthChatSessionSettingsExpectation.self,
            from: Data(raw.utf8))
    }
}
