/**
 * Room catalog — the Gateway-owned catalog of rooms.
 *
 * A room is an entity with a routing policy: it holds an ordered set of member
 * session ids and an optional leader, and the host (not any client) decides
 * who answers a message. The catalog is process-owned: loaded once, served
 * from memory, and written through on its own writes, so concurrent clients
 * always see one revision.
 *
 * The file format is versioned. A file without a version is treated as version
 * 1: those rooms had no routing policy and answered everyone, so the migration
 * to version 2 gives them the explicit `everyone` policy, preserving the old
 * behavior exactly. The engine RD-180 record id (`group-…`) is preserved as-is
 * so a room keeps its id across the port.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { RoomSummary } from "../../packages/gateway-protocol/src/schema/rooms.js";
import { resolveGlobalSingleton } from "../shared/global-singleton.js";
import {
  isRoomRoutingPolicy,
  normalizeSessionId,
  normalizeSessionIds,
  type RoomRoutingPolicy,
} from "./room-routing.js";

export type RoomRecord = RoomSummary;

export type RoomCreateInput = {
  readonly name: string;
  readonly sessionIds?: readonly string[] | null;
  readonly leaderSessionId?: string | null;
  readonly routing?: RoomRoutingPolicy;
};

export type RoomUpdateInput = {
  readonly name?: string | null;
  readonly sessionIds?: readonly string[] | null;
  /** Omitted keeps the current leader; null clears it; a string sets it. */
  readonly leaderSessionId?: string | null;
  /** Omitted keeps the current policy; a policy changes it. */
  readonly routing?: RoomRoutingPolicy;
};

const CATALOG_FILE_VERSION = 2;
const CATALOG_DIR_NAME = "runtime";
const CATALOG_FILE_NAME = "gateway-rooms.json";

type RoomCatalogFile = {
  readonly version: number;
  readonly rooms: readonly RoomRecord[];
};

/** What the host does when the stored catalog cannot be read. */
export type RoomCatalogUnreadableReport = {
  readonly file: string;
  readonly error: string;
};

/** The invariants every room must satisfy, checked on write. */
function assertValidRoomState(room: RoomRecord): void {
  if (!isRoomRoutingPolicy(room.routing)) {
    throw new Error(`Unknown room routing policy: ${String(room.routing)}.`);
  }
  if (room.routing === "lead" && !room.leaderSessionId) {
    throw new Error(
      `Room "${room.id}" uses the "lead" routing policy and needs a leader session.`,
    );
  }
  if (
    room.leaderSessionId &&
    room.sessionIds.length > 0 &&
    !room.sessionIds.includes(room.leaderSessionId)
  ) {
    throw new Error(`Room "${room.id}" has a leader that is not one of its members.`);
  }
}

function normalizeStoredRoom(room: unknown): RoomRecord {
  const record = (room ?? {}) as Record<string, unknown>;
  const id = String(record.id ?? "").trim();
  const name = String(record.name ?? "").trim();
  if (!id || !name) {
    throw new Error("Room catalog contains a record without id or name.");
  }
  const storedRouting = record.routing;
  if (
    storedRouting !== undefined &&
    storedRouting !== null &&
    !isRoomRoutingPolicy(storedRouting)
  ) {
    throw new Error(`Room "${id}" has an unknown routing policy: ${String(storedRouting)}.`);
  }
  // An unversioned room answered everyone; keep that behavior on migration.
  const routing: RoomRoutingPolicy =
    storedRouting === undefined || storedRouting === null ? "everyone" : storedRouting;
  const createdAt = String(record.createdAt ?? "").trim() || new Date().toISOString();
  return {
    id,
    name,
    routing,
    sessionIds: normalizeSessionIds(
      Array.isArray(record.sessionIds) ? (record.sessionIds as readonly unknown[]).map(String) : [],
    ),
    leaderSessionId: normalizeSessionId(
      typeof record.leaderSessionId === "string" ? record.leaderSessionId : null,
    ),
    createdAt,
    updatedAt: String(record.updatedAt ?? "").trim() || createdAt,
  };
}

export class RoomCatalogService {
  private readonly filePath: string;
  private readonly onUnreadableCatalog: (report: RoomCatalogUnreadableReport) => void;
  private rooms: readonly RoomRecord[] | null = null;

  /**
   * Both dependencies are injected: the Gateway's state directory owns where
   * durable state lives, and the host owns how a damaged catalog is reported.
   * The service itself stays a pure reader/writer of the file it is given.
   */
  constructor(
    filePath: string,
    onUnreadableCatalog: (report: RoomCatalogUnreadableReport) => void = () => undefined,
  ) {
    this.filePath = filePath;
    this.onUnreadableCatalog = onUnreadableCatalog;
  }

  public list(): readonly RoomRecord[] {
    return this.load();
  }

  /** One room by id; null when the id is unknown. */
  public find(id: string): RoomRecord | null {
    const roomId = String(id || "").trim();
    if (!roomId) {
      return null;
    }
    return this.load().find((room) => room.id === roomId) ?? null;
  }

  public create(input: RoomCreateInput): RoomRecord {
    const name = String(input.name || "").trim();
    if (!name) {
      throw new Error("rooms.create requires a name.");
    }

    const now = new Date().toISOString();
    const room: RoomRecord = {
      id: `room-${randomUUID()}`,
      name,
      routing: input.routing === undefined ? "everyone" : input.routing,
      sessionIds: normalizeSessionIds(input.sessionIds),
      leaderSessionId: normalizeSessionId(input.leaderSessionId),
      createdAt: now,
      updatedAt: now,
    };
    assertValidRoomState(room);
    this.commit([...this.load(), room]);
    return room;
  }

  public update(id: string, input: RoomUpdateInput): RoomRecord | null {
    const roomId = String(id || "").trim();
    if (!roomId) {
      throw new Error("rooms.update requires roomId.");
    }

    const current = this.load();
    const existing = current.find((room) => room.id === roomId);
    if (!existing) {
      return null;
    }

    const updated: RoomRecord = {
      ...existing,
      name: input.name === undefined ? existing.name : String(input.name || "").trim() || existing.name,
      // Absent keeps the members, null clears them, a list replaces them.
      sessionIds: input.sessionIds === undefined ? existing.sessionIds : normalizeSessionIds(input.sessionIds),
      leaderSessionId:
        input.leaderSessionId === undefined ? existing.leaderSessionId : normalizeSessionId(input.leaderSessionId),
      routing: input.routing === undefined ? existing.routing : input.routing,
      updatedAt: new Date().toISOString(),
    };
    assertValidRoomState(updated);
    this.commit(current.map((room) => (room.id === roomId ? updated : room)));
    return updated;
  }

  public delete(id: string): boolean {
    const roomId = String(id || "").trim();
    if (!roomId) {
      throw new Error("rooms.delete requires roomId.");
    }
    const current = this.load();
    const remaining = current.filter((room) => room.id !== roomId);
    if (remaining.length === current.length) {
      return false;
    }
    this.commit(remaining);
    return true;
  }

  private load(): readonly RoomRecord[] {
    if (this.rooms) {
      return this.rooms;
    }
    const raw = this.readCatalogFile();
    this.rooms = raw === null ? [] : this.migrate(raw);
    return this.rooms;
  }

  /**
   * Reads the stored file and brings it to the current version. An unversioned
   * file has no routing policy: those rooms answered everyone, so they get the
   * explicit `everyone` policy and the file is rewritten in place.
   */
  private migrate(raw: unknown): readonly RoomRecord[] {
    const file = (raw ?? {}) as { version?: unknown; rooms?: unknown };
    const rooms = Array.isArray(file.rooms) ? file.rooms : [];
    const records = rooms.map((room) => normalizeStoredRoom(room));
    if (Number(file.version ?? 1) < CATALOG_FILE_VERSION) {
      this.commit(records);
    }
    return records;
  }

  private readCatalogFile(): unknown | null {
    try {
      return JSON.parse(fs.readFileSync(this.filePath, "utf8"));
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        this.onUnreadableCatalog({
          file: this.filePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return null;
    }
  }

  /** Write-through: a temp file plus rename keeps a reader from seeing a torn catalog. */
  private commit(rooms: readonly RoomRecord[]): void {
    const payload: RoomCatalogFile = { version: CATALOG_FILE_VERSION, rooms };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    fs.renameSync(tempPath, this.filePath);
    this.rooms = rooms;
  }
}

const ROOM_CATALOG_KEY = Symbol.for("zavorth.gateway.roomCatalog");

/** Process-wide catalog: loaded once, written through on mutation. */
export function resolveRoomCatalog(
  filePath: string,
  onUnreadableCatalog?: (report: RoomCatalogUnreadableReport) => void,
): RoomCatalogService {
  return resolveGlobalSingleton(
    ROOM_CATALOG_KEY,
    () => new RoomCatalogService(filePath, onUnreadableCatalog),
    undefined,
    "shared-state",
  );
}