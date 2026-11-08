import Foundation

public enum ZavorthCameraCommand: String, Codable, Sendable {
    case list = "camera.list"
    case snap = "camera.snap"
    case clip = "camera.clip"
    case ptzStatus = "camera.ptz.status"
    case ptzControl = "camera.ptz.control"
}

public enum ZavorthCameraPTZOperation: String, Codable, Sendable {
    case set
    case move
    case home
}

public struct ZavorthCameraPTZAxisValues: Codable, Sendable, Equatable {
    public var panDegrees: Double?
    public var tiltDegrees: Double?
    public var zoomPercent: Double?

    public init(
        panDegrees: Double? = nil,
        tiltDegrees: Double? = nil,
        zoomPercent: Double? = nil)
    {
        self.panDegrees = panDegrees
        self.tiltDegrees = tiltDegrees
        self.zoomPercent = zoomPercent
    }
}

public struct ZavorthCameraPTZStatusParams: Codable, Sendable, Equatable {
    public var deviceId: String

    public init(deviceId: String) {
        self.deviceId = deviceId
    }
}

public struct ZavorthCameraPTZControlParams: Codable, Sendable, Equatable {
    public var deviceId: String
    public var operation: ZavorthCameraPTZOperation
    public var target: ZavorthCameraPTZAxisValues?
    public var delta: ZavorthCameraPTZAxisValues?

    public init(
        deviceId: String,
        operation: ZavorthCameraPTZOperation,
        target: ZavorthCameraPTZAxisValues? = nil,
        delta: ZavorthCameraPTZAxisValues? = nil)
    {
        self.deviceId = deviceId
        self.operation = operation
        self.target = target
        self.delta = delta
    }
}

public enum ZavorthCameraFacing: String, Codable, Sendable {
    case back
    case front
}

public enum ZavorthCameraImageFormat: String, Codable, Sendable {
    case jpg
    case jpeg
}

public enum ZavorthCameraVideoFormat: String, Codable, Sendable {
    case mp4
}

public struct ZavorthCameraSnapParams: Codable, Sendable, Equatable {
    public var facing: ZavorthCameraFacing?
    public var maxWidth: Int?
    public var quality: Double?
    public var format: ZavorthCameraImageFormat?
    public var deviceId: String?
    public var delayMs: Int?

    public init(
        facing: ZavorthCameraFacing? = nil,
        maxWidth: Int? = nil,
        quality: Double? = nil,
        format: ZavorthCameraImageFormat? = nil,
        deviceId: String? = nil,
        delayMs: Int? = nil)
    {
        self.facing = facing
        self.maxWidth = maxWidth
        self.quality = quality
        self.format = format
        self.deviceId = deviceId
        self.delayMs = delayMs
    }
}

public struct ZavorthCameraClipParams: Codable, Sendable, Equatable {
    public var facing: ZavorthCameraFacing?
    public var durationMs: Int?
    public var includeAudio: Bool?
    public var format: ZavorthCameraVideoFormat?
    public var deviceId: String?

    public init(
        facing: ZavorthCameraFacing? = nil,
        durationMs: Int? = nil,
        includeAudio: Bool? = nil,
        format: ZavorthCameraVideoFormat? = nil,
        deviceId: String? = nil)
    {
        self.facing = facing
        self.durationMs = durationMs
        self.includeAudio = includeAudio
        self.format = format
        self.deviceId = deviceId
    }
}
