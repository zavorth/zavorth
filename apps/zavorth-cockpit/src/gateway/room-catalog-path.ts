/**
 * Room catalog location — where the Gateway-owned room catalog lives.
 *
 * The state directory is the owner of durable runtime state, so the path is
 * resolved here (once, by the owner) and injected into the catalog. The
 * Engine RD-181 override stays addressable for operators who relocate the
 * state directory, and a missing override follows the resolved state dir.
 */
import path from "node:path";
import { resolveStateDir } from "../config/state-dir.js";
import { createSubsystemLogger } from "../logging/subsystem.js";
import { resolveRoomCatalog, type RoomCatalogService } from "./room-catalog.js";

const log = createSubsystemLogger("gateway/rooms");

const CATALOG_DIR_NAME = "runtime";
const CATALOG_FILE_NAME = "gateway-rooms.json";

export function resolveRoomCatalogFilePath(): string {
  const override = process.env.ZAVORTH_GATEWAY_ROOMS_FILE?.trim();
  return override && override.length > 0
    ? override
    : path.join(resolveStateDir(), CATALOG_DIR_NAME, CATALOG_FILE_NAME);
}

/** Process-wide catalog loaded from the Gateway's own state directory. */
export function resolveGatewayRoomCatalog(): RoomCatalogService {
  return resolveRoomCatalog(resolveRoomCatalogFilePath(), (report) => {
    log.warn("room catalog unreadable; starting empty", {
      file: report.file,
      error: report.error,
    });
  });
}