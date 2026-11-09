import {
  ConnectErrorDetailCodes,
  formatConnectErrorMessage,
  GatewayProtocolRequestError,
  MIN_CLIENT_PROTOCOL_VERSION,
  PROTOCOL_VERSION,
  readConnectErrorDetailCode,
  shouldPauseGatewayReconnect,
  type ErrorShape,
  type GatewayProtocolCloseContext,
} from "@zavorth/gateway-client/browser";
import { asOptionalRecord } from "@zavorth/normalization-core/record-coerce";
import { isLoopbackHostname } from "../../../lib/gateway-locality.ts";
import {
  BROWSER_WEBSOCKET_SECURITY_ERROR_CODE,
  formatBrowserWebSocketConstructorError,
} from "../transport/GatewayBrowserSocket.ts";

export type GatewayBrowserCloseInfo = {
  code: number;
  reason: string;
  error?: ErrorShape;
  willRetry: boolean;
  busy?: boolean;
};

export class GatewayRequestError extends GatewayProtocolRequestError {
  constructor(errorPayload: ErrorShape) {
    const contextualDetails = enrichProtocolMismatchDetails(
      errorPayload.message,
      errorPayload.details,
    );
    super({
      ...errorPayload,
      details: contextualDetails,
      message: formatConnectErrorMessage({
        message: errorPayload.message,
        details: contextualDetails,
      }),
    });
    this.name = "GatewayRequestError";
  }
}

export function toGatewayErrorInfo(errorInstance: GatewayRequestError): ErrorShape {
  const {
    gatewayCode: code,
    message,
    details,
    retryable,
    retryAfterMs,
  } = errorInstance;
  return { code, message, details, retryable, retryAfterMs };
}

export function isTrustedRetryEndpoint(endpointUrl: string): boolean {
  try {
    const parsedTarget = new URL(endpointUrl, window.location.href);
    return (
      isLoopbackHostname(parsedTarget.hostname) ||
      parsedTarget.host === new URL(window.location.href).host
    );
  } catch {
    return false;
  }
}

export function resolveBrowserGatewayClose(
  closeContext: GatewayProtocolCloseContext,
  nativeAuthError: GatewayRequestError | null,
  pairingFailure: GatewayRequestError | null,
  pendingDeviceTokenRetry: boolean,
) {
  if (nativeAuthError) {
    return {
      retry: nativeAuthError.retryable,
      notify: true,
      pendingError: nativeAuthError,
    };
  }

  const primaryFailure = pairingFailure ?? closeContext.connectFailure?.error;
  const initialReconnectDelayMs = closeContext.connectFailure?.reconnectDelayMs;
  if (initialReconnectDelayMs !== undefined) {
    return {
      retry: true,
      notify: true,
      reconnectDelayMs: initialReconnectDelayMs,
      pendingError: primaryFailure,
    };
  }

  const formattedError =
    primaryFailure instanceof GatewayRequestError
      ? toGatewayErrorInfo(primaryFailure)
      : undefined;
  const detailErrorCode = resolveGatewayErrorDetailCode(formattedError);

  const shouldTriggerRetry =
    detailErrorCode === ConnectErrorDetailCodes.AUTH_TOKEN_MISMATCH
      ? pendingDeviceTokenRetry
      : !shouldPauseGatewayReconnect({
          details: formattedError?.details,
          protocolMismatchIsTerminal: true,
        });

  return {
    retry: shouldTriggerRetry,
    notify: true,
    pendingError: primaryFailure,
  };
}

export function notifyBrowserWebSocketError(
  errorInstance: Error,
  notificationOptions: {
    url: string;
    onClose?: (closureInfo: GatewayBrowserCloseInfo) => void;
  },
): void {
  const structuredError = formatBrowserWebSocketConstructorError(
    errorInstance,
    notificationOptions.url,
  );
  try {
    notificationOptions.onClose?.({
      code: 1006,
      reason:
        structuredError.code === BROWSER_WEBSOCKET_SECURITY_ERROR_CODE
          ? "security error"
          : "websocket error",
      error: structuredError,
      willRetry: false,
    });
  } catch (handlerError) {
    console.error("[gateway] close handler error:", handlerError);
  }
}

function enrichProtocolMismatchDetails(
  rawMessage: string | undefined,
  rawDetails: unknown,
): unknown {
  if (readConnectErrorDetailCode(rawDetails)) {
    return rawDetails;
  }

  const detailRecord = asOptionalRecord(rawDetails);
  const minVersion = detailRecord?.minProtocol ?? detailRecord?.expectedProtocol;
  const maxVersion = detailRecord?.maxProtocol ?? detailRecord?.expectedProtocol;

  const protocolExcludesClient =
    typeof minVersion === "number" &&
    Number.isInteger(minVersion) &&
    minVersion > 0 &&
    typeof maxVersion === "number" &&
    Number.isInteger(maxVersion) &&
    maxVersion >= minVersion &&
    (minVersion > PROTOCOL_VERSION || maxVersion < MIN_CLIENT_PROTOCOL_VERSION);

  if (
    !rawMessage?.toLowerCase().includes("protocol mismatch") &&
    !protocolExcludesClient
  ) {
    return rawDetails;
  }

  return {
    ...detailRecord,
    code: ConnectErrorDetailCodes.PROTOCOL_MISMATCH,
    clientMinProtocol: MIN_CLIENT_PROTOCOL_VERSION,
    clientMaxProtocol: PROTOCOL_VERSION,
  };
}

export function resolveGatewayErrorDetailCode(
  errorCandidate: { details?: unknown } | null | undefined,
): string | null {
  return readConnectErrorDetailCode(errorCandidate?.details);
}
