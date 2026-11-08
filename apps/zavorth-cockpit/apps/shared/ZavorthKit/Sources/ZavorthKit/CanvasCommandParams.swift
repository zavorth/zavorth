import Foundation

public struct ZavorthCanvasNavigateParams: Codable, Sendable, Equatable {
    public var url: String

    public init(url: String) {
        self.url = url
    }
}

public struct ZavorthCanvasPlacement: Codable, Sendable, Equatable {
    public var x: Double?
    public var y: Double?
    public var width: Double?
    public var height: Double?
}

public struct ZavorthCanvasPresentParams: Codable, Sendable, Equatable {
    public var url: String?
    public var placement: ZavorthCanvasPlacement?

    public init(url: String? = nil, placement: ZavorthCanvasPlacement? = nil) {
        self.url = url
        self.placement = placement
    }
}
