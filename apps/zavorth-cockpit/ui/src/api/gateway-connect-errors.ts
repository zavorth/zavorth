import type {
  ErrorShape as SovereignErrorShape,
  GatewayProtocolCloseContext as SovereignCloseContext,
} from "@zavorth/gateway-client/browser";
import * as SovereignConnectionErrorsModule from "../domains/gateway/planning/GatewayConnectionErrors.ts";

export type GatewayBrowserCloseInfo = SovereignConnectionErrorsModule.GatewayBrowserCloseInfo;
export const GatewayRequestError = SovereignConnectionErrorsModule.GatewayRequestError;

export const toGatewayErrorInfo = (
  errorTarget: SovereignConnectionErrorsModule.GatewayRequestError,
): SovereignErrorShape => SovereignConnectionErrorsModule.toGatewayErrorInfo(errorTarget);

export const isTrustedRetryEndpoint = (remoteUrlCandidate: string): boolean =>
  SovereignConnectionErrorsModule.isTrustedRetryEndpoint(remoteUrlCandidate);

export const resolveBrowserGatewayClose = (
  sessionContext: SovereignCloseContext,
  authErrorInstance: SovereignConnectionErrorsModule.GatewayRequestError | null,
  pairingFailureInstance: SovereignConnectionErrorsModule.GatewayRequestError | null,
  retryDeviceTokenPending: boolean,
) => SovereignConnectionErrorsModule.resolveBrowserGatewayClose(sessionContext, authErrorInstance, pairingFailureInstance, retryDeviceTokenPending);

export const notifyBrowserWebSocketError = (
  incomingError: Error,
  notificationOptions: {
    url: string;
    onClose?: (closePayload: SovereignConnectionErrorsModule.GatewayBrowserCloseInfo) => void;
  },
): void => SovereignConnectionErrorsModule.notifyBrowserWebSocketError(incomingError, notificationOptions);

export const resolveGatewayErrorDetailCode = (
  errorCandidate: { details?: unknown } | null | undefined,
): string | null => SovereignConnectionErrorsModule.resolveGatewayErrorDetailCode(errorCandidate);
