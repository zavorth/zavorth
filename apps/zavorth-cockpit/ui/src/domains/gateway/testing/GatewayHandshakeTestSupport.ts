import type { ConnectParams } from "@zavorth/gateway-client/browser";
import { afterEach, beforeEach, vi } from "vitest";
import { createStorageMock } from "../../../test-helpers/storage.ts";
import {
  getLatestWebSocket,
  MockWebSocket,
  stubWindowGlobals,
  useNodeFakeTimers,
  wsInstances,
} from "./GatewaySocketTestSupport.ts";
import { ZavorthGatewayClient } from "../client/ZavorthGatewayClient.ts";
import type { GatewayBrowserClientOptions } from "../planning/GatewayConnectionPlanner.ts";

export type ClientFactory = (options?: Partial<GatewayBrowserClientOptions>) => ZavorthGatewayClient;

export function useSocketHarness(): ClientFactory {
  const activeClients: ZavorthGatewayClient[] = [];

  beforeEach(() => {
    useNodeFakeTimers();
    stubWindowGlobals();
    vi.stubGlobal("WebSocket", MockWebSocket);
    wsInstances.length = 0;
  });

  afterEach(() => {
    for (const clientInstance of activeClients.splice(0)) {
      clientInstance.stop();
    }
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  return (partialOptions: Partial<GatewayBrowserClientOptions> = {}) => {
    const sovereignClient = new ZavorthGatewayClient({
      url: "ws://127.0.0.1:18789",
      ...partialOptions,
    });
    activeClients.push(sovereignClient);
    return sovereignClient;
  };
}

export function useHandshakeHarness(
  cryptoMock: unknown = { randomUUID: () => "handshake-request" },
): ClientFactory {
  const createClientInstance = useSocketHarness();

  beforeEach(() => {
    const storageMock = createStorageMock();
    vi.stubGlobal("localStorage", storageMock);
    stubWindowGlobals(storageMock);
    vi.stubGlobal("crypto", cryptoMock);
  });

  return createClientInstance;
}

export async function startConnect(
  clientInstance: ZavorthGatewayClient,
  challengeNonce = "handshake-challenge",
) {
  clientInstance.start();
  const socketInstance = getLatestWebSocket();
  socketInstance.emitOpen();
  socketInstance.emitConnectChallenge({ nonce: challengeNonce, ts: 1_800_000_000_000 });
  await vi.advanceTimersByTimeAsync(0);

  const parsedConnectFrame = JSON.parse(socketInstance.sent.at(-1) ?? "{}") as {
    id: string;
    method: string;
    params: ConnectParams;
  };

  return { ws: socketInstance, connectFrame: parsedConnectFrame };
}
