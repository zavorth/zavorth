import Foundation

public enum ZavorthDeviceCommand: String, Codable, Sendable {
    case status = "device.status"
    case info = "device.info"
}

public enum ZavorthBatteryState: String, Codable, Sendable {
    case unknown
    case unplugged
    case charging
    case full
}

public enum ZavorthThermalState: String, Codable, Sendable {
    case nominal
    case fair
    case serious
    case critical
}

public enum ZavorthNetworkPathStatus: String, Codable, Sendable {
    case satisfied
    case unsatisfied
    case requiresConnection
}

public enum ZavorthNetworkInterfaceType: String, Codable, Sendable {
    case wifi
    case cellular
    case wired
    case other
}

public struct ZavorthBatteryStatusPayload: Codable, Sendable, Equatable {
    /// Battery charge level as a normalized fraction of full charge, 0.0–1.0.
    /// Not a percentage: 1.0 == fully charged. `nil` when unavailable.
    public var level: Double?
    /// Convenience percentage view of `level`, 0–100 (rounded). `nil` when `level` is `nil`.
    public var levelPercent: Int?
    public var state: ZavorthBatteryState
    public var lowPowerModeEnabled: Bool

    public init(
        level: Double?,
        state: ZavorthBatteryState,
        lowPowerModeEnabled: Bool,
        levelPercent: Int? = nil)
    {
        self.level = level
        self.levelPercent = levelPercent
        self.state = state
        self.lowPowerModeEnabled = lowPowerModeEnabled
    }
}

public struct ZavorthThermalStatusPayload: Codable, Sendable, Equatable {
    public var state: ZavorthThermalState

    public init(state: ZavorthThermalState) {
        self.state = state
    }
}

public struct ZavorthStorageStatusPayload: Codable, Sendable, Equatable {
    public var totalBytes: Int64
    public var freeBytes: Int64
    public var usedBytes: Int64

    public init(totalBytes: Int64, freeBytes: Int64, usedBytes: Int64) {
        self.totalBytes = totalBytes
        self.freeBytes = freeBytes
        self.usedBytes = usedBytes
    }
}

public struct ZavorthNetworkStatusPayload: Codable, Sendable, Equatable {
    public var status: ZavorthNetworkPathStatus
    public var isExpensive: Bool
    public var isConstrained: Bool
    public var interfaces: [ZavorthNetworkInterfaceType]

    public init(
        status: ZavorthNetworkPathStatus,
        isExpensive: Bool,
        isConstrained: Bool,
        interfaces: [ZavorthNetworkInterfaceType])
    {
        self.status = status
        self.isExpensive = isExpensive
        self.isConstrained = isConstrained
        self.interfaces = interfaces
    }
}

public struct ZavorthDeviceStatusPayload: Codable, Sendable, Equatable {
    public var battery: ZavorthBatteryStatusPayload
    public var thermal: ZavorthThermalStatusPayload
    public var storage: ZavorthStorageStatusPayload
    public var network: ZavorthNetworkStatusPayload
    public var uptimeSeconds: Double

    public init(
        battery: ZavorthBatteryStatusPayload,
        thermal: ZavorthThermalStatusPayload,
        storage: ZavorthStorageStatusPayload,
        network: ZavorthNetworkStatusPayload,
        uptimeSeconds: Double)
    {
        self.battery = battery
        self.thermal = thermal
        self.storage = storage
        self.network = network
        self.uptimeSeconds = uptimeSeconds
    }
}

public struct ZavorthDeviceInfoPayload: Codable, Sendable, Equatable {
    public var deviceName: String
    public var modelIdentifier: String
    public var systemName: String
    public var systemVersion: String
    public var appVersion: String
    public var appBuild: String
    public var locale: String

    public init(
        deviceName: String,
        modelIdentifier: String,
        systemName: String,
        systemVersion: String,
        appVersion: String,
        appBuild: String,
        locale: String)
    {
        self.deviceName = deviceName
        self.modelIdentifier = modelIdentifier
        self.systemName = systemName
        self.systemVersion = systemVersion
        self.appVersion = appVersion
        self.appBuild = appBuild
        self.locale = locale
    }
}
