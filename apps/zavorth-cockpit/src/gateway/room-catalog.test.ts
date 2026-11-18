import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RoomCatalogService } from "./room-catalog.js";

describe("RoomCatalogService", () => {
  let tempDir: string;
  let filePath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zavorth-rooms-"));
    filePath = path.join(tempDir, "gateway-rooms.json");
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("creates a room with deduplicated session ids and persists it", () => {
    const catalog = new RoomCatalogService(filePath);
    const created = catalog.create({
      name: "Launch Team",
      sessionIds: ["session-a", "session-b", "session-a"],
      leaderSessionId: "session-a",
    });

    expect(created.id).toMatch(/^room-/);
    expect(created.routing).toBe("everyone");
    expect(created.sessionIds).toEqual(["session-a", "session-b"]);
    expect(catalog.find(created.id)?.name).toBe("Launch Team");
  });

  it("keeps an absent leader and clears an explicit null", () => {
    const catalog = new RoomCatalogService(filePath);
    const created = catalog.create({
      name: "Launch Team",
      sessionIds: ["session-a"],
      leaderSessionId: "session-a",
    });

    const kept = catalog.update(created.id, { name: "Renamed" });
    expect(kept?.leaderSessionId).toBe("session-a");

    const cleared = catalog.update(created.id, { leaderSessionId: null });
    expect(cleared?.leaderSessionId).toBeNull();
  });

  it("refuses a lead room whose leader is not a member", () => {
    const catalog = new RoomCatalogService(filePath);
    expect(() =>
      catalog.create({
        name: "Launch Team",
        sessionIds: ["session-a"],
        leaderSessionId: "session-b",
        routing: "everyone",
      }),
    ).toThrow(/leader that is not one of its members/u);
  });

  it("refuses to drop the leader of a lead room", () => {
    const catalog = new RoomCatalogService(filePath);
    const created = catalog.create({
      name: "Launch Team",
      sessionIds: ["session-a"],
      leaderSessionId: "session-a",
      routing: "lead",
    });

    expect(() => catalog.update(created.id, { leaderSessionId: null })).toThrow(
      /needs a leader session/u,
    );
  });

  it("deletes a room and reports an unknown id", () => {
    const catalog = new RoomCatalogService(filePath);
    const created = catalog.create({ name: "Launch Team" });

    expect(catalog.delete(created.id)).toBe(true);
    expect(catalog.delete(created.id)).toBe(false);
    expect(catalog.update(created.id, { name: "Renamed" })).toBeNull();
  });

  it("migrates an unversioned catalog file to the explicit everyone policy", () => {
    fs.writeFileSync(
      filePath,
      `${JSON.stringify({
        rooms: [{ id: "group-1", name: "Legacy Room", sessionIds: ["session-a"], leaderSessionId: null }],
      })}\n`,
      "utf8",
    );

    const migrated = new RoomCatalogService(filePath).list();
    expect(migrated).toHaveLength(1);
    expect(migrated[0]?.id).toBe("group-1");
    expect(migrated[0]?.routing).toBe("everyone");

    const reloaded = new RoomCatalogService(filePath).list();
    expect(reloaded[0]?.routing).toBe("everyone");
    expect(JSON.parse(fs.readFileSync(filePath, "utf8")).version).toBe(2);
  });

  it("starts empty when the catalog file is missing", () => {
    expect(new RoomCatalogService(filePath).list()).toEqual([]);
  });
});