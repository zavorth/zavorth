import {
  DEFAULT_PREAUTH_HANDSHAKE_TIMEOUT_MS,
  type ErrorShape,
  type GatewayProtocolSocket,
  type GatewayProtocolSocketHandlers,
} from "@zavorth/gateway-client/browser";
import { hasEmbedderTransport } from "../../../app/remote-ingress.ts";
import { gatewayWebSocketTransportUrl, uiDevGatewayResourceUrl } from "../../../dev-gateway.ts";
import { t } from "../../../i18n/index.ts";
import { formatConnectionErrorSummary } from "../../../lib/connection-error.ts";
import { listen } from "../../../lib/reactive/listener.ts";

declare global {
  interface Window {
    ["__zavorthTransport"]?: { createWebSocket(endpointUrl: string): WebSocket | undefined };
  }
}

export const BROWSER_WEBSOCKET_CONSTRUCTOR_ERROR_CODE = "BROWSER_WEBSOCKET_CONSTRUCTOR_ERROR";
export const BROWSER_WEBSOCKET_SECURITY_ERROR_CODE = "BROWSER_WEBSOCKET_SECURITY_ERROR";

export class GatewayBrowserSocketCoordinator {
  public static formatConstructorFailure(errorInstance: unknown, targetUrl: string): ErrorShape {
    const errorObject = errorInstance && typeof errorInstance === "object" ? errorInstance : null;
    const rawName = errorObject && "name" in errorObject ? errorObject.name : undefined;
    const browserErrorName = typeof rawName === "string" && rawName.trim() ? rawName : undefined;
    const connectionSummary = formatConnectionErrorSummary(errorInstance);
    const normalizedMessage = connectionSummary.toLowerCase();

    const isSecurityRelated =
      browserErrorName?.toLowerCase() === "securityerror" ||
      normalizedMessage.includes("security error") ||
      normalizedMessage.includes("mixed content") ||
      normalizedMessage.includes("insecure websocket");

    const isPlaintextWebSocket = targetUrl.trim().toLowerCase().startsWith("ws://");
    const diagnosticCode = isSecurityRelated
      ? BROWSER_WEBSOCKET_SECURITY_ERROR_CODE
      : BROWSER_WEBSOCKET_CONSTRUCTOR_ERROR_CODE;

    const localizedMessage = isSecurityRelated
      ? t(isPlaintextWebSocket ? "runtimeErrors.socketInsecure" : "runtimeErrors.socketRefused")
      : t("runtimeErrors.socketCreateFailed", { message: connectionSummary });

    return {
      code: diagnosticCode,
      message: localizedMessage,
      details: {
        code: diagnosticCode,
        browserErrorName,
        browserMessage: connectionSummary,
      },
    };
  }

  public static async probeEndpointReachability(
    targetUrl: string,
    cancellationSignal: AbortSignal,
  ): Promise<boolean> {
    try {
      const parsedGatewayUrl = new URL(targetUrl, window.location.href);
      parsedGatewayUrl.protocol = parsedGatewayUrl.protocol.replace(/^ws/u, "http");

      const probeDestination = new URL(
        uiDevGatewayResourceUrl(new URL("/healthz", parsedGatewayUrl).href),
        window.location.href,
      );

      if (probeDestination.origin !== new URL(window.location.href).origin) {
        return false;
      }

      const networkResponse = await fetch(probeDestination, {
        cache: "no-store",
        credentials: "same-origin",
        headers: { "X-Zavorth-Reachability-Probe": "1" },
        redirect: "error",
        signal: cancellationSignal,
      });

      if (!networkResponse.ok) {
        return false;
      }

      const responsePayload: unknown = await networkResponse.json();
      return (
        responsePayload !== null &&
        typeof responsePayload === "object" &&
        "ok" in responsePayload &&
        responsePayload.ok === true &&
        "status" in responsePayload &&
        responsePayload.status === "live"
      );
    } catch {
      return false;
    }
  }

  public static createProtocolSocket(
    endpointUrl: string,
    protocolHandlers: GatewayProtocolSocketHandlers,
  ): GatewayProtocolSocket {
    const transportTargetUrl = gatewayWebSocketTransportUrl(endpointUrl);
    const nativeEmbedderSocket = hasEmbedderTransport()
      ? window["__zavorthTransport"]?.createWebSocket(transportTargetUrl)
      : undefined;

    const underlyingSocket = nativeEmbedderSocket ?? new WebSocket(transportTargetUrl);
    const lifecycleController = new AbortController();
    const bindingOptions = { signal: lifecycleController.signal };

    let isConnectionPending = true;
    let preauthOpeningTimeout: ReturnType<typeof setTimeout> | undefined;

    const terminateOpeningPhase = () => {
      isConnectionPending = false;
      if (preauthOpeningTimeout !== undefined) {
        clearTimeout(preauthOpeningTimeout);
        preauthOpeningTimeout = undefined;
      }
    };

    const triggerGracefulClosure = (closureCode: number, closureReason: string) => {
      if (lifecycleController.signal.aborted) {
        return;
      }
      terminateOpeningPhase();
      lifecycleController.abort();
      protocolHandlers.close(closureCode, closureReason);
    };

    listen(
      underlyingSocket,
      "open",
      () => {
        terminateOpeningPhase();
        protocolHandlers.open();
      },
      bindingOptions,
    );

    listen(
      underlyingSocket,
      "message",
      (incomingEvent) => protocolHandlers.message(String(incomingEvent.data ?? "")),
      bindingOptions,
    );

    listen(
      underlyingSocket,
      "close",
      (closureEvent) => triggerGracefulClosure(closureEvent.code, closureEvent.reason),
      bindingOptions,
    );

    listen(
      underlyingSocket,
      "error",
      () => {
        terminateOpeningPhase();
        protocolHandlers.error(new Error("websocket error"));
      },
      bindingOptions,
    );

    preauthOpeningTimeout = setTimeout(() => {
      preauthOpeningTimeout = undefined;
      if (!isConnectionPending) {
        return;
      }
      isConnectionPending = false;
      const timeoutExplanation = t("runtimeErrors.socketTimeout", {
        milliseconds: String(DEFAULT_PREAUTH_HANDSHAKE_TIMEOUT_MS),
      });

      try {
        protocolHandlers.error(new Error(timeoutExplanation));
      } finally {
        underlyingSocket.close();
        triggerGracefulClosure(1006, timeoutExplanation);
      }
    }, DEFAULT_PREAUTH_HANDSHAKE_TIMEOUT_MS);

    return {
      isOpen: () => !lifecycleController.signal.aborted && underlyingSocket.readyState === WebSocket.OPEN,
      send: (outgoingPayload) => underlyingSocket.send(outgoingPayload),
      close: (codeNumber, reasonText) => {
        if (lifecycleController.signal.aborted) {
          return;
        }
        terminateOpeningPhase();
        underlyingSocket.close(codeNumber === 1008 ? 4008 : codeNumber, reasonText);
        triggerGracefulClosure(codeNumber ?? 1000, reasonText ?? "");
      },
    };
  }
}

export function formatBrowserWebSocketConstructorError(err: unknown, url: string): ErrorShape {
  return GatewayBrowserSocketCoordinator.formatConstructorFailure(err, url);
}

export function probeGatewayReachability(url: string, signal: AbortSignal): Promise<boolean> {
  return GatewayBrowserSocketCoordinator.probeEndpointReachability(url, signal);
}

export function createBrowserGatewaySocket(
  url: string,
  handlers: GatewayProtocolSocketHandlers,
): GatewayProtocolSocket {
  return GatewayBrowserSocketCoordinator.createProtocolSocket(url, handlers);
}
