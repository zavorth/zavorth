import { vi } from "vitest";
import type { createStorageMock } from "../../../test-helpers/storage.ts";

if (typeof (Uint8Array.prototype as any).toHex !== "function") {
  (Uint8Array.prototype as any).toHex = function (): string {
    return Array.from(this, (b: number) => b.toString(16).padStart(2, "0")).join("");
  };
}

export type MockWebSocketHandler = (payloadEvent?: {
  code?: number;
  data?: string;
  reason?: string;
}) => void;

export type MockHandlerRegistry = {
  close: MockWebSocketHandler[];
  error: MockWebSocketHandler[];
  message: MockWebSocketHandler[];
  open: MockWebSocketHandler[];
};

export const wsInstances: MockWebSocket[] = [];

export class MockWebSocket {
  public static readonly CONNECTING = 0;
  public static readonly OPEN = 1;
  public static readonly CLOSING = 2;
  public static readonly CLOSED = 3;

  public readonly handlers: MockHandlerRegistry = {
    close: [],
    error: [],
    message: [],
    open: [],
  };

  public readonly sent: string[] = [];
  public lastClose: { code?: number; reason?: string } | null = null;
  public readyState = MockWebSocket.CONNECTING;

  constructor(public readonly urlString: string) {
    wsInstances.push(this);
  }

  public addEventListener(eventType: keyof MockHandlerRegistry, callback: MockWebSocketHandler): void {
    this.handlers[eventType].push(callback);
  }

  public send(payload: string): void {
    this.sent.push(payload);
  }

  public close(code?: number, reason?: string): void {
    this.lastClose = { code, reason };
    this.readyState = MockWebSocket.CLOSED;
  }

  public emitClose(code = 1000, reason = ""): void {
    this.readyState = MockWebSocket.CLOSED;
    for (const closeHandler of this.handlers.close) {
      closeHandler({ code, reason });
    }
  }

  public emitOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    for (const openHandler of this.handlers.open) {
      openHandler();
    }
  }

  public emitMessage(messagePayload: unknown): void {
    const rawData = typeof messagePayload === "string" ? messagePayload : JSON.stringify(messagePayload);
    for (const messageHandler of this.handlers.message) {
      messageHandler({ data: rawData });
    }
  }

  public emitConnectChallenge(challengePayload: unknown): void {
    this.emitMessage({
      type: "event",
      event: "connect.challenge",
      payload: challengePayload,
    });
  }
}

export function stubWindowGlobals(storageMock?: ReturnType<typeof createStorageMock>): void {
  vi.stubGlobal("window", {
    location: { href: "http://127.0.0.1:18789/" },
    localStorage: storageMock,
    setTimeout: (callback: (...args: unknown[]) => void, timeoutMs?: number, ...args: unknown[]) => {
      const sanitizedTimeout = timeoutMs === 750 ? 0 : timeoutMs;
      return globalThis.setTimeout(() => callback(...args), sanitizedTimeout);
    },
    clearTimeout: (identifier: number | undefined) => globalThis.clearTimeout(identifier),
  });
}

export function getLatestWebSocket(): MockWebSocket {
  const activeSocket = wsInstances.at(-1);
  if (!activeSocket) {
    throw new Error("missing websocket instance");
  }
  return activeSocket;
}

export function useNodeFakeTimers(): void {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
}
