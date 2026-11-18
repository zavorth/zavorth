import { describe, expect, it } from "vitest";
import {
  resolveGatewayIpcMethod,
  resolveRendererGatewayMethod,
  UNSERVED_GATEWAY_IPC_CHANNELS,
  UNSERVED_RENDERER_GATEWAY_METHODS,
} from "./GatewayIpcMethodTable.js";

describe("resolveGatewayIpcMethod", () => {
  it("maps the session channels onto the canonical methods", () => {
    expect(resolveGatewayIpcMethod("gateway:session-list", [])).toEqual({
      ok: false,
      reason: "bad-params",
      channel: "gateway:session-list",
    });
    expect(resolveGatewayIpcMethod("gateway:session-list", [{ agentId: "main" }])).toEqual({
      ok: true,
      request: { method: "sessions.list", params: { agentId: "main" } },
    });
    expect(resolveGatewayIpcMethod("gateway:session-send", [{ sessionKey: "session-a", message: "hi" }])).toEqual({
      ok: true,
      request: { method: "chat.send", params: { sessionKey: "session-a", message: "hi" } },
    });
    expect(resolveGatewayIpcMethod("gateway:session-history", [{ sessionKey: "session-a" }])).toEqual({
      ok: true,
      request: { method: "chat.history", params: { sessionKey: "session-a" } },
    });
  });

  it("closes and deletes a session by key", () => {
    expect(resolveGatewayIpcMethod("gateway:session-close", ["session-a"])).toEqual({
      ok: true,
      request: { method: "sessions.close", params: { key: "session-a" } },
    });
    expect(resolveGatewayIpcMethod("gateway:session-close", [7])).toEqual({
      ok: false,
      reason: "bad-params",
      channel: "gateway:session-close",
    });
  });

  it("maps the legacy group channels onto the canonical rooms", () => {
    expect(resolveGatewayIpcMethod("gateway:group-list", [])).toEqual({
      ok: true,
      request: { method: "rooms.list", params: {} },
    });
    expect(resolveGatewayIpcMethod("gateway:group-create", [{ name: "Launch", routing: "lead" }])).toEqual({
      ok: true,
      request: { method: "rooms.create", params: { name: "Launch", routing: "lead" } },
    });
    expect(resolveGatewayIpcMethod("gateway:group-set-leader", [{ groupId: "room-1", leaderSessionId: "session-a" }])).toEqual({
      ok: true,
      request: { method: "rooms.update", params: { roomId: "room-1", leaderSessionId: "session-a" } },
    });
    // Clearing a leader is a real operation: null must survive.
    expect(resolveGatewayIpcMethod("gateway:group-set-leader", [{ groupId: "room-1", leaderSessionId: null }])).toEqual({
      ok: true,
      request: { method: "rooms.update", params: { roomId: "room-1", leaderSessionId: null } },
    });
    expect(resolveGatewayIpcMethod("gateway:group-delete", ["room-1"])).toEqual({
      ok: true,
      request: { method: "rooms.delete", params: { roomId: "room-1" } },
    });
  });

  it("keeps lifecycle operations out of the wire", () => {
    for (const channel of ["gateway:connect", "gateway:disconnect", "gateway:get-state", "gateway:wait-until-ready", "gateway:get-capabilities"]) {
      expect(resolveGatewayIpcMethod(channel, []).ok).toBe(true);
    }
  });

  it("fails closed for operations the canonical Gateway does not serve", () => {
    expect(UNSERVED_GATEWAY_IPC_CHANNELS).toContain("gateway:mcp-catalog");
    expect(UNSERVED_GATEWAY_IPC_CHANNELS).toContain("gateway:spend-approve");
    expect(UNSERVED_GATEWAY_IPC_CHANNELS).toContain("gateway:cost-estimate");
    for (const channel of UNSERVED_GATEWAY_IPC_CHANNELS) {
      expect(resolveGatewayIpcMethod(channel, [{}])).toEqual({
        ok: false,
        reason: "unserved",
        channel,
      });
    }
  });

  it("refuses an unknown channel rather than guessing a method", () => {
    expect(resolveGatewayIpcMethod("gateway:not-a-channel", [{}])).toEqual({
      ok: false,
      reason: "unserved",
      channel: "gateway:not-a-channel",
    });
  });
});

describe("resolveRendererGatewayMethod", () => {
  it("resolves renderer method names onto the canonical wire", () => {
    expect(resolveRendererGatewayMethod("session.create", { label: "x" })).toEqual({
      ok: true,
      request: { method: "sessions.create", params: { label: "x" } },
    });
    expect(resolveRendererGatewayMethod("session.list", { agentId: "main" })).toEqual({
      ok: true,
      request: { method: "sessions.list", params: { agentId: "main" } },
    });
    expect(resolveRendererGatewayMethod("chat.send", { sessionKey: "session-a", message: "hi" })).toEqual({
      ok: true,
      request: { method: "chat.send", params: { sessionKey: "session-a", message: "hi" } },
    });
    expect(resolveRendererGatewayMethod("room.send", { roomId: "room-1", message: "hi" })).toEqual({
      ok: true,
      request: { method: "room.send", params: { roomId: "room-1", message: "hi" } },
    });
    expect(resolveRendererGatewayMethod("agents.list", {})).toEqual({
      ok: true,
      request: { method: "agents.list", params: {} },
    });
    expect(resolveRendererGatewayMethod("approval.resolve", { id: "a", decision: "allow-once" })).toEqual({
      ok: true,
      request: { method: "approval.resolve", params: { id: "a", decision: "allow-once" } },
    });
  });

  it("keeps the lifecycle handshake off the wire", () => {
    expect(resolveRendererGatewayMethod("gateway.ready", undefined)).toEqual({
      ok: true,
      request: { method: "connect" },
    });
    expect(resolveRendererGatewayMethod("gateway.capabilities", undefined)).toEqual({
      ok: true,
      request: { method: "capabilities" },
    });
  });

  it("fails closed for renderer methods the canonical Gateway does not serve", () => {
    expect(UNSERVED_RENDERER_GATEWAY_METHODS).toContain("mcp.catalog");
    expect(UNSERVED_RENDERER_GATEWAY_METHODS).not.toContain("config.set");
    expect(resolveRendererGatewayMethod("config.set", { values: {} })).toEqual({
      ok: true,
      request: { method: "config.set", params: { values: {} } },
    });
    expect(resolveRendererGatewayMethod("mcp.catalog", {})).toEqual({
      ok: false,
      reason: "unserved",
      channel: "mcp.catalog",
    });
    expect(resolveRendererGatewayMethod("spend.approve", {})).toEqual({
      ok: false,
      reason: "unserved",
      channel: "spend.approve",
    });
  });

  it("refuses a renderer call whose params are not an object", () => {
    expect(resolveRendererGatewayMethod("session.list", "main")).toEqual({
      ok: false,
      reason: "bad-params",
      channel: "session.list",
    });
  });
});