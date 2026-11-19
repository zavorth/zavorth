import { describe, expect, it } from "vitest";
import {
  buildGatewayReadyEvent,
  mapCanonicalEvent,
  readCanonicalMessageText,
} from "./GatewayEventMapper.js";

describe("mapCanonicalEvent", () => {
  it("maps a chat delta to the desktop stream delta", () => {
    expect(
      mapCanonicalEvent({
        event: "chat",
        payload: {
          runId: "run-1",
          sessionKey: "agent:main:dashboard:abc",
          state: "delta",
          seq: 3,
          deltaText: "hello ",
        },
      }),
    ).toEqual({
      name: "message.delta",
      payload: { sessionId: "agent:main:dashboard:abc", text: "hello " },
    });
  });

  it("maps a chat final to a completed message with the assistant text", () => {
    expect(
      mapCanonicalEvent({
        event: "chat",
        payload: {
          runId: "run-1",
          sessionKey: "session-a",
          state: "final",
          seq: 9,
          message: { role: "assistant", content: "done" },
        },
      }),
    ).toEqual({
      name: "message.complete",
      payload: { sessionId: "session-a", rowId: "session-a", text: "done", outcome: "success" },
    });
  });

  it("maps a chat error to a failed message that keeps the reason", () => {
    expect(
      mapCanonicalEvent({
        event: "chat",
        payload: {
          runId: "run-1",
          sessionKey: "session-a",
          state: "error",
          seq: 9,
          errorKind: "rate_limit",
          errorMessage: "provider is rate limiting",
        },
      }),
    ).toEqual({
      name: "message.complete",
      payload: {
        sessionId: "session-a",
        rowId: "session-a",
        text: "",
        outcome: "error",
        error: "provider is rate limiting",
      },
    });
  });

  it("maps a chat abort to a stopped message", () => {
    expect(
      mapCanonicalEvent({
        event: "chat",
        payload: { runId: "run-1", sessionKey: "session-a", state: "aborted", seq: 4 },
      }),
    ).toEqual({
      name: "message.complete",
      payload: { sessionId: "session-a", rowId: "session-a", text: "", outcome: "stopped" },
    });
  });

  it("maps the room routing decision and the delivery outcome", () => {
    expect(
      mapCanonicalEvent({
        event: "room.routed",
        payload: {
          roomId: "room-1",
          policy: "auto",
          reason: "policy=auto; mention=session-a",
          recipients: ["session-a"],
          originSessionId: null,
          at: "2026-11-18T00:00:00.000Z",
        },
      }),
    ).toEqual({
      name: "room.routed",
      payload: {
        roomId: "room-1",
        policy: "auto",
        reason: "policy=auto; mention=session-a",
        recipients: ["session-a"],
      },
    });

    expect(
      mapCanonicalEvent({
        event: "room.assignment",
        payload: {
          roomId: "room-1",
          sessionId: "session-a",
          policy: "auto",
          reason: "policy=auto; mention=session-a",
          ok: false,
          error: "session not found",
          at: "2026-11-18T00:00:00.000Z",
        },
      }),
    ).toEqual({
      name: "room.assignment",
      payload: {
        roomId: "room-1",
        sessionId: "session-a",
        policy: "auto",
        reason: "policy=auto; mention=session-a",
        ok: false,
        error: "session not found",
      },
    });
  });

  it("drops canonical events with no desktop equivalent instead of guessing", () => {
    expect(mapCanonicalEvent({ event: "tick", payload: { ts: 1 } })).toBeNull();
    expect(mapCanonicalEvent({ event: "sessions.changed", payload: {} })).toBeNull();
    expect(mapCanonicalEvent({ event: "presence", payload: {} })).toBeNull();
    expect(mapCanonicalEvent({})).toBeNull();
    expect(mapCanonicalEvent(null)).toBeNull();
  });

  it("drops a chat frame that cannot identify its session", () => {
    expect(mapCanonicalEvent({ event: "chat", payload: { state: "delta", deltaText: "x" } })).toBeNull();
    expect(mapCanonicalEvent({ event: "chat", payload: { sessionKey: "session-a", state: "delta" } })).toBeNull();
  });
});

describe("buildGatewayReadyEvent", () => {
  it("carries only the facts the Gateway reports in its handshake answer", () => {
    expect(
      buildGatewayReadyEvent({
        type: "hello-ok",
        protocol: 4,
        server: { version: "2026.11.1", commit: "abc1234", connId: "conn-1" },
        features: { methods: ["chat.send"], events: ["tick"] },
        snapshot: { ts: 1 },
      }),
    ).toEqual({
      name: "gateway.ready",
      payload: {
        protocol: 4,
        server: { version: "2026.11.1", commit: "abc1234", connId: "conn-1" },
        features: { methods: ["chat.send"], events: ["tick"] },
      },
    });
  });

  it("refuses anything that is not the handshake answer", () => {
    expect(buildGatewayReadyEvent({ type: "challenge", protocol: 4 })).toBeNull();
    expect(buildGatewayReadyEvent(null)).toBeNull();
    expect(buildGatewayReadyEvent({ type: "hello-ok" })).toBeNull();
  });
});

describe("readCanonicalMessageText", () => {
  it("reads string content", () => {
    expect(readCanonicalMessageText({ role: "assistant", content: "hi" })).toBe("hi");
  });

  it("joins text blocks", () => {
    expect(
      readCanonicalMessageText({
        role: "assistant",
        content: [
          { type: "text", text: "a" },
          { type: "image", source: "x" },
          { type: "text", text: "b" },
        ],
      }),
    ).toBe("ab");
  });

  it("returns empty for an unknown shape", () => {
    expect(readCanonicalMessageText(null)).toBe("");
    expect(readCanonicalMessageText({ role: "assistant" })).toBe("");
  });
});