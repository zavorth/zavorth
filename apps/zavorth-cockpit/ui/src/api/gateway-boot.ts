import type { GatewaySessionMessageSubscriptionOptions as SovereignSubscriptionOptions } from "@zavorth/gateway-client/browser";
import * as SovereignBootSequenceModule from "../domains/gateway/boot/GatewayBootSequenceCoordinator.ts";
import type { GatewayBrowserClient as SovereignGatewayClient } from "./gateway.ts";

export const EarlyGateway = SovereignBootSequenceModule.EarlyGateway;

export const takeEarlyGatewaySubscription = (
  activeClient: SovereignGatewayClient,
  targetSessionKey: string,
  subscriptionOptions: SovereignSubscriptionOptions,
) => SovereignBootSequenceModule.takeEarlyGatewaySubscription(activeClient, targetSessionKey, subscriptionOptions);
