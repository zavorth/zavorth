import Foundation
import ZavorthProtocol

enum GatewayConnectPayload {
    static func makeClient(
        options: GatewayConnectOptions,
        displayName: String,
        platform: String) -> [String: ZavorthProtocol.AnyCodable]
    {
        var client: [String: ZavorthProtocol.AnyCodable] = [
            "id": ZavorthProtocol.AnyCodable(options.clientId),
            "displayName": ZavorthProtocol.AnyCodable(displayName),
            "version": ZavorthProtocol.AnyCodable(
                Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "dev"),
            "platform": ZavorthProtocol.AnyCodable(platform),
            "mode": ZavorthProtocol.AnyCodable(options.clientMode),
            "instanceId": ZavorthProtocol.AnyCodable(InstanceIdentity.instanceId),
            "deviceFamily": ZavorthProtocol.AnyCodable(InstanceIdentity.deviceFamily),
        ]
        if let model = InstanceIdentity.modelIdentifier {
            client["modelIdentifier"] = ZavorthProtocol.AnyCodable(model)
        }
        return client
    }
}
