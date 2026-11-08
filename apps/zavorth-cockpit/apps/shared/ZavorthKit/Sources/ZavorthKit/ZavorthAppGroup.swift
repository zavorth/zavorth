import Foundation

public enum ZavorthAppGroup {
    public static let canonicalIdentifier = "group.ai.zavorthfoundation.app.shared"

    public static var identifier: String {
        let raw = Bundle.main.object(forInfoDictionaryKey: "ZavorthAppGroupIdentifier") as? String
        return raw?.trimmedNonEmpty ?? self.canonicalIdentifier
    }
}
