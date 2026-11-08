import Foundation
import Testing
@testable import ZavorthKit

struct HealthCommandsTests {
    @Test func `health summary periods use the node command wire values`() throws {
        #expect(ZavorthHealthCommand.summary.rawValue == "health.summary")
        #expect(ZavorthHealthSummaryPeriod.allCases.map(\.rawValue) == ["today"])

        let params = ZavorthHealthSummaryParams(period: .today)
        let data = try JSONEncoder().encode(params)
        #expect(String(decoding: data, as: UTF8.self) == #"{"period":"today"}"#)
    }
}
