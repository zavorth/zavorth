import { describe, expect, it } from "vitest";
import {
  validateRoomAssignmentEventPayload,
  validateRoomRoutedEventPayload,
  validateRoomSendParams,
  validateRoomSendResult,
  validateRoomsCreateParams,
  validateRoomsCreateResult,
  validateRoomsDeleteParams,
  validateRoomsListParams,
  validateRoomsListResult,
  validateRoomsUpdateParams,
} from "./index.js";

describe("room validators", () => {
  it("accepts only a closed empty rooms.list payload", () => {
    expect(validateRoomsListParams({})).toBe(true);
    for (const params of [{ agentId: "main" }, null, [], "rooms"]) {
      expect(validateRoomsListParams(params)).toBe(false);
    }
  });

  it("accepts a room creation with optional members, leader and policy", () => {
    expect(validateRoomsCreateParams({ name: "Launch Team" })).toBe(true);
    expect(
      validateRoomsCreateParams({
        name: "Launch Team",
        sessionIds: ["session-a", "session-b"],
        leaderSessionId: "session-a",
        routing: "lead",
      }),
    ).toBe(true);
    // A cleared leader is meaningful: null is distinct from absent.
    expect(validateRoomsCreateParams({ name: "Launch Team", leaderSessionId: null })).toBe(true);
    for (const params of [
      {},
      { name: "" },
      { name: "  " },
      { name: "Launch Team", routing: "broadcast" },
      { name: "Launch Team", sessionIds: "session-a" },
      { name: "Launch Team", unknown: true },
    ]) {
      expect(validateRoomsCreateParams(params)).toBe(false);
    }
  });

  it("accepts a partial room update and rejects an unknown routing policy", () => {
    expect(validateRoomsUpdateParams({ roomId: "room-1", name: "New name" })).toBe(true);
    expect(validateRoomsUpdateParams({ roomId: "room-1", leaderSessionId: null })).toBe(true);
    expect(validateRoomsUpdateParams({ roomId: "room-1", routing: "auto" })).toBe(true);
    expect(validateRoomsUpdateParams({ routing: "auto" })).toBe(false);
    expect(validateRoomsUpdateParams({ roomId: "room-1", routing: "everyone-else" })).toBe(false);
  });

  it("requires a room id to delete a room", () => {
    expect(validateRoomsDeleteParams({ roomId: "room-1" })).toBe(true);
    expect(validateRoomsDeleteParams({})).toBe(false);
  });

  it("requires a bounded nonblank message for room.send", () => {
    expect(validateRoomSendParams({ roomId: "room-1", message: "ship it" })).toBe(true);
    expect(
      validateRoomSendParams({ roomId: "room-1", message: "ship it", sessionId: "session-a" }),
    ).toBe(true);
    for (const params of [
      { roomId: "room-1" },
      { message: "ship it" },
      { roomId: "room-1", message: "" },
      { roomId: "room-1", message: "x".repeat(16_385) },
    ]) {
      expect(validateRoomSendParams(params)).toBe(false);
    }
  });

  it("validates the routing decision returned by the host", () => {
    expect(
      validateRoomSendResult({
        roomId: "room-1",
        policy: "lead",
        reason: "policy=lead",
        recipients: ["session-a"],
        assignments: [{ sessionId: "session-a", ok: true }],
      }),
    ).toBe(true);
    // At least one recipient must be delivered.
    expect(
      validateRoomSendResult({
        roomId: "room-1",
        policy: "lead",
        reason: "policy=lead",
        recipients: [],
        assignments: [],
      }),
    ).toBe(false);
  });

  it("validates the room list and creation summaries the host returns", () => {
    const room = {
      id: "room-1",
      name: "Launch Team",
      routing: "everyone" as const,
      sessionIds: ["session-a"],
      leaderSessionId: null,
      createdAt: "2026-11-17T00:00:00.000Z",
      updatedAt: "2026-11-17T00:00:00.000Z",
    };
    expect(validateRoomsListResult({ rooms: [room] })).toBe(true);
    expect(validateRoomsListResult({})).toBe(false);
    expect(validateRoomsCreateResult(room)).toBe(true);
  });

  it("validates the auditable room routing and assignment events", () => {
    expect(
      validateRoomRoutedEventPayload({
        roomId: "room-1",
        policy: "auto",
        reason: "mention=@session-a",
        recipients: ["session-a"],
        originSessionId: null,
        at: "2026-11-17T00:00:00.000Z",
      }),
    ).toBe(true);
    expect(
      validateRoomAssignmentEventPayload({
        roomId: "room-1",
        sessionId: "session-a",
        policy: "auto",
        reason: "mention=@session-a",
        ok: false,
        error: "session not found",
        at: "2026-11-17T00:00:00.000Z",
      }),
    ).toBe(true);
    // A failed delivery may or may not carry a host message, but must stay typed.
    expect(
      validateRoomAssignmentEventPayload({
        roomId: "room-1",
        sessionId: "session-a",
        policy: "auto",
        reason: "mention=@session-a",
        ok: false,
        at: "2026-11-17T00:00:00.000Z",
      }),
    ).toBe(true);
    expect(
      validateRoomAssignmentEventPayload({
        roomId: "room-1",
        sessionId: "session-a",
        policy: "auto",
        reason: "mention=@session-a",
        ok: false,
        error: 7,
        at: "2026-11-17T00:00:00.000Z",
      }),
    ).toBe(false);
  });
});
