import Foundation

public enum ZavorthNodeErrorCode: String, Codable, Sendable {
    case notPaired = "NOT_PAIRED"
    case unauthorized = "UNAUTHORIZED"
    case backgroundUnavailable = "NODE_BACKGROUND_UNAVAILABLE"
    case invalidRequest = "INVALID_REQUEST"
    case unavailable = "UNAVAILABLE"
    /// Rejected before a command handler or progress frame; safe for bounded admission recovery.
    case notReady = "NODE_NOT_READY"
    case systemRunDenied = "SYSTEM_RUN_DENIED"
    case permissionMissing = "PERMISSION_MISSING"
}

public enum ZavorthPermissionState: String, Codable, Sendable {
    case notDetermined = "not-determined"
    case denied
    case restartRequired = "restart-required"
    case staleGrant = "stale-grant"
    case disabledInZavorth = "disabled-in-zavorth"
}

public struct ZavorthPermissionDetails: Codable, Sendable, Equatable {
    public var capabilities: [String]
    public var state: ZavorthPermissionState

    public init(capabilities: [String], state: ZavorthPermissionState) {
        self.capabilities = capabilities
        self.state = state
    }
}

public struct ZavorthNodeError: Error, Codable, Sendable, Equatable {
    public var code: ZavorthNodeErrorCode
    public var message: String
    public var retryable: Bool?
    public var retryAfterMs: Int?
    public var details: ZavorthPermissionDetails?

    public init(
        code: ZavorthNodeErrorCode,
        message: String,
        retryable: Bool? = nil,
        retryAfterMs: Int? = nil,
        details: ZavorthPermissionDetails? = nil)
    {
        self.code = code
        self.message = message
        self.retryable = retryable
        self.retryAfterMs = retryAfterMs
        self.details = details
    }
}
