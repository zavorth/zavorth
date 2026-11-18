import { describe, expect, it } from "vitest";
import {
  DESKTOP_GATEWAY_METHODS,
  resolveDesktopGatewayMethod,
} from "./DesktopGatewayMethodTable.js";

describe("resolveDesktopGatewayMethod", () => {
  it("resolves every desktop surface method onto the canonical wire", () => {
    expect(DESKTOP_GATEWAY_METHODS).toContain("listSessions");
    expect(resolveDesktopGatewayMethod("listSessions", {})).toEqual({
      ok: true,
      request: { method: "sessions.list", params: {} },
    });
    expect(resolveDesktopGatewayMethod("listAgents", {})).toEqual({
      ok: true,
      request: { method: "agents.list", params: {} },
    });
    expect(resolveDesktopGatewayMethod("createSession", { title: "Launch", kind: "chat" })).toEqual({
      ok: true,
      request: { method: "sessions.create", params: { label: "Launch" } },
    });
    expect(resolveDesktopGatewayMethod("sendMessage", { sessionId: "session-a", message: "hi" })).toEqual({
      ok: true,
      request: { method: "chat.send", params: { sessionKey: "session-a", message: "hi" } },
    });
    expect(resolveDesktopGatewayMethod("getSessionHistory", { sessionId: "session-a" })).toEqual({
      ok: true,
      request: { method: "chat.history", params: { sessionKey: "session-a" } },
    });
    expect(resolveDesktopGatewayMethod("subscribeSession", { sessionId: "session-a" })).toEqual({
      ok: true,
      request: { method: "sessions.messages.subscribe", params: { key: "session-a" } },
    });
  });

  it("maps the legacy group surface onto the canonical rooms", () => {
    expect(resolveDesktopGatewayMethod("listGroups", {})).toEqual({
      ok: true,
      request: { method: "rooms.list", params: {} },
    });
    expect(
      resolveDesktopGatewayMethod("createGroup", {
        name: "Launch",
        sessionIds: ["session-a"],
        routing: "lead",
      }),
    ).toEqual({
      ok: true,
      request: {
        method: "rooms.create",
        params: { name: "Launch", sessionIds: ["session-a"], routing: "lead" },
      },
    });
    // An explicitly cleared leader must survive translation as null.
    expect(
      resolveDesktopGatewayMethod("createGroup", { name: "Launch", leaderSessionId: null }),
    ).toEqual({
      ok: true,
      request: { method: "rooms.create", params: { name: "Launch", leaderSessionId: null } },
    });
    expect(resolveDesktopGatewayMethod("updateGroup", { groupId: "room-1", routing: "auto" })).toEqual({
      ok: true,
      request: { method: "rooms.update", params: { roomId: "room-1", routing: "auto" } },
    });
    expect(resolveDesktopGatewayMethod("sendRoomMessage", { groupId: "room-1", message: "hi" })).toEqual({
      ok: true,
      request: { method: "room.send", params: { roomId: "room-1", message: "hi" } },
    });
  });

  it("keeps approval calls on the canonical approval plane", () => {
    expect(resolveDesktopGatewayMethod("listApprovals", {})).toEqual({
      ok: true,
      request: { method: "approval.list", params: {} },
    });
    expect(resolveDesktopGatewayMethod("resolveApproval", { id: "a", decision: "allow-once" })).toEqual({
      ok: true,
      request: { method: "approval.resolve", params: { id: "a", decision: "allow-once" } },
    });
  });

  it("refuses an unknown desktop method instead of guessing one", () => {
    expect(resolveDesktopGatewayMethod("estimateToolCost", {})).toEqual({
      ok: false,
      reason: "unknown",
      method: "estimateToolCost",
    });
    expect(resolveDesktopGatewayMethod("setRuntimeConfig", {})).toEqual({
      ok: false,
      reason: "unknown",
      method: "setRuntimeConfig",
    });
  });

  it("treats a non-object payload as no params rather than crashing", () => {
    expect(resolveDesktopGatewayMethod("listSessions", "nope")).toEqual({
      ok: true,
      request: { method: "sessions.list", params: {} },
    });
    expect(resolveDesktopGatewayMethod("sendMessage", null)).toEqual({
      ok: true,
      request: { method: "chat.send", params: { sessionKey: undefined, message: undefined } },
    });
  });
});