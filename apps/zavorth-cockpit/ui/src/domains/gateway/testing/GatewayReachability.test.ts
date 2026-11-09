/** @vitest-environment node */
import { DEFAULT_PREAUTH_HANDSHAKE_TIMEOUT_MS } from "@zavorth/gateway-client/browser";
import { beforeEach, expect, it, vi } from "vitest";
import { createDeferred } from "./GatewayDeferredPromise.ts";
import { useSocketHarness } from "./GatewayHandshakeTestSupport.ts";
import { getLatestWebSocket, wsInstances } from "./GatewaySocketTestSupport.ts";

const sovereignGatewayUrl = "ws://127.0.0.1:18789";
const createClientInstance = useSocketHarness();
const fetchProbeMock = vi.fn<() => Promise<Response>>();
const onCloseNotificationMock = vi.fn();

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  fetchProbeMock.mockReset();
  onCloseNotificationMock.mockReset();
  vi.stubGlobal("fetch", fetchProbeMock);
});

function connectSovereignClient(endpointLocation = sovereignGatewayUrl) {
  const activeClient = createClientInstance({
    url: endpointLocation,
    onClose: onCloseNotificationMock,
  });
  activeClient.start();
  return { client: activeClient, socket: getLatestWebSocket() };
}

it.each([
  { name: "live Gateway", body: { ok: true, status: "live" }, status: 200, busy: true },
  { name: "unavailable HTTP server", body: { ok: false }, status: 503, busy: false },
  { name: "unrelated HTTP server", body: { ok: true }, status: 200, busy: false },
  { name: "offline Gateway", body: null, status: 0, busy: false },
])("classifies a failed upgrade against a $name", async ({ body, status, busy }) => {
  fetchProbeMock.mockImplementation(() =>
    status
      ? Promise.resolve(Response.json(body, { status }))
      : Promise.reject(new TypeError("offline")),
  );
  const { socket } = connectSovereignClient();
  socket.emitClose(1006);
  await vi.advanceTimersByTimeAsync(0);
  expect(fetchProbeMock).toHaveBeenCalledExactlyOnceWith(
    new URL("http://127.0.0.1:18789/healthz"),
    expect.objectContaining({ cache: "no-store", credentials: "same-origin", redirect: "error" }),
  );
  expect(onCloseNotificationMock).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ code: 1006, willRetry: true, ...(busy ? { busy: true } : {}) }),
  );
  expect(onCloseNotificationMock.mock.calls[0]?.[0].busy === true).toBe(busy);
});

it.each(["cross-origin", "opened"])("does not probe a %s transport", async (kind) => {
  const { socket } = connectSovereignClient(kind === "cross-origin" ? "wss://gateway.example" : sovereignGatewayUrl);
  if (kind === "opened") {
    socket.emitOpen();
  }
  socket.emitClose(1006);
  await vi.advanceTimersByTimeAsync(0);
  expect(fetchProbeMock).not.toHaveBeenCalled();
  expect(onCloseNotificationMock).toHaveBeenCalledOnce();
  expect(onCloseNotificationMock.mock.calls[0]?.[0].busy).toBeUndefined();
});

it.each(["stop", "retry"])("discards a late liveness response after %s", async (action) => {
  const deferredResponse = createDeferred<Response>();
  fetchProbeMock.mockReturnValue(deferredResponse.promise);
  const { client, socket } = connectSovereignClient();
  socket.emitClose(1006);
  if (action === "stop") {
    client.stop();
  } else {
    await vi.advanceTimersByTimeAsync(800);
  }
  deferredResponse.resolve(Response.json({ ok: true, status: "live" }));
  await vi.advanceTimersByTimeAsync(0);
  expect(onCloseNotificationMock).not.toHaveBeenCalled();
});

it("reports an opening timeout before retrying even when the HTTP probe cannot finish", async () => {
  const deferredProbe = createDeferred<Response>();
  fetchProbeMock.mockReturnValue(deferredProbe.promise);
  const { socket } = connectSovereignClient();

  await vi.advanceTimersByTimeAsync(DEFAULT_PREAUTH_HANDSHAKE_TIMEOUT_MS);
  expect(socket.lastClose).not.toBeNull();
  socket.emitClose(1006);
  await vi.advanceTimersByTimeAsync(0);

  expect(onCloseNotificationMock).toHaveBeenCalledExactlyOnceWith({
    code: 1006,
    reason: "gateway websocket opening timed out after 30000ms",
    error: undefined,
    willRetry: true,
  });
  expect(fetchProbeMock).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(800);
  expect(wsInstances).toHaveLength(2);
  expect(onCloseNotificationMock).toHaveBeenCalledOnce();
});
