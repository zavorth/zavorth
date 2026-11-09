import type {
  ErrorShape as SovereignErrorShape,
  GatewayProtocolSocket as SovereignProtocolSocket,
  GatewayProtocolSocketHandlers as SovereignProtocolSocketHandlers,
} from "@zavorth/gateway-client/browser";
import * as SovereignBrowserSocketModule from "../domains/gateway/transport/GatewayBrowserSocket.ts";

export const BROWSER_WEBSOCKET_SECURITY_ERROR_CODE =
  SovereignBrowserSocketModule.BROWSER_WEBSOCKET_SECURITY_ERROR_CODE;

export const formatBrowserWebSocketConstructorError = (
  underlyingError: unknown,
  remoteGatewayUrl: string,
): SovereignErrorShape =>
  SovereignBrowserSocketModule.formatBrowserWebSocketConstructorError(underlyingError, remoteGatewayUrl);

export const probeGatewayReachability = (
  endpointLocation: string,
  abortSignalRef: AbortSignal,
): Promise<boolean> =>
  SovereignBrowserSocketModule.probeGatewayReachability(endpointLocation, abortSignalRef);

export const createBrowserGatewaySocket = (
  socketTargetUrl: string,
  eventHandlersMap: SovereignProtocolSocketHandlers,
): SovereignProtocolSocket =>
  SovereignBrowserSocketModule.createBrowserGatewaySocket(socketTargetUrl, eventHandlersMap);
