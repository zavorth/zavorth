import { describe, expect, it } from "vitest";
import {
  ROOM_ROUTING_POLICIES,
  RoomRoutingError,
  RoomRoutingService,
  type RoomRoutingTarget,
} from "./room-routing.js";

const routing = new RoomRoutingService();

const room = (overrides: Partial<RoomRoutingTarget> = {}): RoomRoutingTarget => ({
  id: "room-1",
  routing: "everyone",
  sessionIds: ["session-a", "session-b"],
  leaderSessionId: null,
  ...overrides,
});

describe("RoomRoutingService", () => {
  it("publishes the policies the wire schema accepts", () => {
    expect(ROOM_ROUTING_POLICIES).toEqual(["everyone", "lead", "auto"]);
  });

  it("routes to every member under the everyone policy", () => {
    const decision = routing.resolve(room({ routing: "everyone" }), "hello room");

    expect(decision.policy).toBe("everyone");
    expect(decision.recipientSessionIds).toEqual(["session-a", "session-b"]);
    expect(decision.reason).toBe("policy=everyone");
  });

  it("routes only to the leader under the lead policy", () => {
    const decision = routing.resolve(
      room({ routing: "lead", leaderSessionId: "session-b" }),
      "hello room",
    );

    expect(decision.policy).toBe("lead");
    expect(decision.recipientSessionIds).toEqual(["session-b"]);
    expect(decision.reason).toBe("policy=lead");
  });

  it("refuses a lead room without a leader instead of guessing", () => {
    expect(() => routing.resolve(room({ routing: "lead" }), "hello")).toThrow(RoomRoutingError);
    try {
      routing.resolve(room({ routing: "lead" }), "hello");
    } catch (error) {
      expect((error as RoomRoutingError).code).toBe("no_leader");
    }
  });

  it("routes a mention under auto, matching member ids exactly", () => {
    const decision = routing.resolve(
      room({ routing: "auto" }),
      "@session-b please take this, not @session-alpha",
    );

    expect(decision.policy).toBe("auto");
    expect(decision.recipientSessionIds).toEqual(["session-b"]);
    expect(decision.mentionedSessionIds).toEqual(["session-b"]);
    expect(decision.reason).toBe("policy=auto; mention=session-b");
  });

  it("falls back to the leader under auto when nobody is mentioned", () => {
    const decision = routing.resolve(
      room({ routing: "auto", leaderSessionId: "session-a" }),
      "hello room",
    );

    expect(decision.recipientSessionIds).toEqual(["session-a"]);
    expect(decision.reason).toBe("policy=auto; fallback=leader");
  });

  it("falls back to every member under auto with no leader", () => {
    const decision = routing.resolve(room({ routing: "auto" }), "hello room");

    expect(decision.recipientSessionIds).toEqual(["session-a", "session-b"]);
    expect(decision.reason).toBe("policy=auto; fallback=everyone");
  });

  it("refuses a room with no members rather than inventing a recipient", () => {
    try {
      routing.resolve(room({ routing: "everyone", sessionIds: [] }), "hello");
      throw new Error("expected a routing failure");
    } catch (error) {
      expect((error as RoomRoutingError).code).toBe("no_recipients");
    }
  });

  it("rejects an unknown policy coming off an older catalog file", () => {
    try {
      routing.resolve(
        room({ routing: "broadcast" as RoomRoutingTarget["routing"] }),
        "hello",
      );
      throw new Error("expected a routing failure");
    } catch (error) {
      expect((error as RoomRoutingError).code).toBe("invalid_policy");
    }
  });
});