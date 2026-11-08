import Foundation

public enum ZavorthPhotosCommand: String, Codable, Sendable {
    case latest = "photos.latest"
}

public struct ZavorthPhotosLatestParams: Codable, Sendable, Equatable {
    public var limit: Int?
    public var maxWidth: Int?
    public var quality: Double?

    public init(limit: Int? = nil, maxWidth: Int? = nil, quality: Double? = nil) {
        self.limit = limit
        self.maxWidth = maxWidth
        self.quality = quality
    }
}

public struct ZavorthPhotoPayload: Codable, Sendable, Equatable {
    public var format: String
    public var base64: String
    public var width: Int
    public var height: Int
    public var createdAt: String?

    public init(format: String, base64: String, width: Int, height: Int, createdAt: String? = nil) {
        self.format = format
        self.base64 = base64
        self.width = width
        self.height = height
        self.createdAt = createdAt
    }
}

public struct ZavorthPhotosLatestPayload: Codable, Sendable, Equatable {
    public var photos: [ZavorthPhotoPayload]

    public init(photos: [ZavorthPhotoPayload]) {
        self.photos = photos
    }
}
