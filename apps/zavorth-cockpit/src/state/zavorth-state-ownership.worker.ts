import { routeLogsToStderr } from "../logging/console.js";
import type { ZavorthStateOwnershipWorkerReply } from "./zavorth-state-ownership-worker.js";
import {
  inspectZavorthStateOwnershipInProcess,
  type ZavorthExternalStateOwnership,
} from "./zavorth-state-ownership.js";
import { encodeZavorthStateWorkerError } from "./zavorth-state-worker-error.js";

function inspect(databasePath: string | undefined): ZavorthStateOwnershipWorkerReply {
  try {
    if (!databasePath) {
      throw new Error("Shared-state ownership worker requires a database path");
    }
    const ownership: ZavorthExternalStateOwnership | null =
      inspectZavorthStateOwnershipInProcess(databasePath);
    return { ok: true, ownershipJson: JSON.stringify(ownership) };
  } catch (error) {
    const workerError = encodeZavorthStateWorkerError(error, { includeOrdinary: true });
    if (!workerError) {
      throw error;
    }
    return { ok: false, workerError };
  }
}

// Stdout carries only the JSON reply; raised console levels must not prefix it.
routeLogsToStderr();
process.stdout.write(JSON.stringify(inspect(process.argv[2])));
