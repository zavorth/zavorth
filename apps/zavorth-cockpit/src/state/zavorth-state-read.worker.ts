import { serialize } from "node:v8";
import { zstdCompressSync } from "node:zlib";
import { toStringifiedError } from "@zavorth/normalization-core/error-coercion";
import type { WorkerTaskHandler } from "@zavorth/worker-runtime/worker";
import { getSqliteRuntimeCapabilities } from "../infra/bun-sqlite-library.js";
import {
  getDatabaseEngineSelection,
  withDatabaseEngineSelection,
} from "../infra/database-engine/context.js";
import { bunSqliteNativeCleanupPending } from "../infra/node-sqlite.js";
import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import { withSqliteReaderOwner } from "../infra/sqlite-reader-lifecycle.js";
import { runWithSqliteWorkerStateContext } from "../infra/sqlite-worker-state-context.js";
import { serveOwnedWorkerTasks } from "../infra/worker-task-server.js";
import { ownedWorkerBytes } from "../infra/worker-transfer-bytes.js";
import { createSubsystemLogger } from "../logging/subsystem.js";
import { pluginMetadataReadOperations } from "../plugins/plugin-metadata-state.read.worker.js";
import { openClawStateDatabaseCache } from "./zavorth-state-db-cache.js";
import { openDoctorStateSchemaReadAdmission } from "./zavorth-state-db-doctor-schema.js";
import {
  closeRetainedZavorthStateReadConnections,
  openZavorthStateReadConnection,
  readZavorthStateReadOnlyLocation,
  withZavorthStateReadOnlyLocation,
} from "./zavorth-state-db-read-connection.js";
import { resolveQuarantineStorePath } from "./zavorth-state-db.paths.js";
import { postgresStateReadSnapshot } from "./zavorth-state-postgres-snapshot-context.js";
import { stateReadRegistry } from "./zavorth-state-read-operation-registry.js";
import { prepareStateStream } from "./zavorth-state-read-stream.js";
import type {
  ZavorthStateReadReply,
  ZavorthStateReadRequest,
  ZavorthStateReadResult,
} from "./zavorth-state-read.types.js";
import { encodeZavorthStateWorkerError } from "./zavorth-state-worker-error.js";

const log = createSubsystemLogger("sqlite/transaction");

const read: WorkerTaskHandler<ZavorthStateReadReply> = async function read(
  message,
  channel,
  control,
): Promise<ZavorthStateReadReply> {
  // SAFETY: Only the typed state-read pool sends requests on this private worker port.
  const input = message as ZavorthStateReadRequest;
  let sourceAdmitted: true | undefined;
  let nativeCleanupFailure: ZavorthStateReadReply["nativeCleanupFailure"];
  try {
    const leaseReader =
      input.command.type === "gatewayOwnerLease.read"
        ? await import("../infra/gateway-owner-lease.worker.js")
        : undefined;
    const registryReader =
      input.command.type === "agentDatabaseRegistry.read"
        ? await import("./zavorth-agent-db-registry.read.js")
        : undefined;
    const deletionSnapshotReader =
      input.command.type === "agentDatabaseDeletion.snapshot"
        ? await import("./agent-deletion-journal.snapshot.worker.js")
        : undefined;
    const manifestReader =
      input.command.type === "localWorkspace.manifest"
        ? await import("../gateway/worker-environments/local-workspace-manifest-scan.js")
        : undefined;
    // Finish the selected owner's import before fresh admission, not during stream execution.
    const readStream =
      input.command.type === "subagents.restore" ||
      input.command.type === "meetingTranscripts.export"
        ? await prepareStateStream(input, input.command, channel, () => {
            sourceAdmitted = true;
          })
        : undefined;
    const dedicatedRead =
      readStream !== undefined ||
      input.command.type === "admit" ||
      input.command.type === "plugins.metadata.read" ||
      input.command.type === "gatewayOwnerLease.read" ||
      input.command.type === "localWorkspace.manifest" ||
      input.command.type === "agentDatabaseRegistry.read" ||
      input.command.type === "agentDatabaseDeletion.snapshot";
    const prepared = dedicatedRead ? undefined : stateReadRegistry.prepare(input.command.type);
    if (prepared) {
      return prepared.then(() => read(input, channel, control));
    }
    const handlers =
      dedicatedRead || stateReadRegistry.has(input.command)
        ? undefined
        : await import("./zavorth-state-read-handlers.js");
    const executeRead = async (): Promise<ZavorthStateReadReply> => {
      const quarantineStorePath = resolveQuarantineStorePath(input.context.environment);
      if (input.checkFreshAdmission) {
        openClawStateDatabaseCache.assertZavorthStateDatabaseFreshOpenAllowedAtPath(
          input.databasePath,
          input.context.environment,
          (error) => {
            nativeCleanupFailure = {
              error: encodeZavorthStateWorkerError(error, { includeOrdinary: true }),
            };
          },
          true,
        );
      }
      const { command } = input;
      if (command.type === "admit") {
        if (input.exportPostgresSnapshot) {
          if (!channel) {
            throw new Error("PostgreSQL discovery snapshot requires its retained receiver");
          }
          const connection = openZavorthStateReadConnection(
            input.databasePath,
            input.location,
            input.expectedIdentity,
          );
          const db = connection.database.db;
          try {
            if (!isPostgresSqlConnection(db)) {
              throw new Error("PostgreSQL discovery snapshot requires PostgreSQL state");
            }
            // sqlite-allow-raw: This PostgreSQL transaction must outlive the asynchronous snapshot consumer.
            db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
            const snapshot =
              /* sqlite-allow-raw: PostgreSQL exports the retained transaction's MVCC snapshot. */ db
                .prepare("SELECT pg_export_snapshot() AS snapshot")
                .get()?.snapshot;
            const response = await channel.request(snapshot);
            response.consumed();
          } finally {
            try {
              if (db.isTransaction) {
                // sqlite-allow-raw: Release the exporting PostgreSQL transaction after its consumer settles.
                db.exec("ROLLBACK");
              }
            } finally {
              connection.close();
            }
          }
        }
        return { ok: true, type: "admit" };
      }
      const locationArgs = [
        input.databasePath,
        input.location,
        command.type === "updateRuns.recoveryAdmission"
          ? openDoctorStateSchemaReadAdmission
          : undefined,
        input.expectedIdentity,
        input.snapshotRoot,
        true,
      ] as const;
      if (command.type === "localWorkspace.manifest") {
        if (!manifestReader) {
          throw new Error("Local workspace manifest reader is unavailable");
        }
        const snapshot = withZavorthStateReadOnlyLocation(
          ({ db }) => {
            sourceAdmitted = true;
            return manifestReader.readLocalWorkspaceManifestRows(db, command.input);
          },
          ...locationArgs,
          undefined,
          quarantineStorePath,
        );
        // Release the shared reader before filesystem discovery; forward encoded facts
        // through the host without expanding the inventory on the Gateway thread.
        return {
          ok: true,
          type: command.type,
          sourceAdmitted: true,
          snapshot: ownedWorkerBytes(zstdCompressSync(serialize([snapshot, command.input.action]))),
        };
      }
      if (command.type === "plugins.metadata.read") {
        const result = withZavorthStateReadOnlyLocation(
          ({ db }) => {
            sourceAdmitted = true;
            return pluginMetadataReadOperations[command.type](command.input, db);
          },
          ...locationArgs,
          undefined,
          quarantineStorePath,
        );
        return { ok: true, sourceAdmitted: true, ...result };
      }
      if (command.type === "gatewayOwnerLease.read") {
        if (!leaseReader) {
          throw new Error("Gateway owner lease reader is unavailable");
        }
        const lease = leaseReader.inspectGatewayOwnerLease(
          input,
          () => {
            sourceAdmitted = true;
          },
          command.schemaMaintenance,
        );
        return { ok: true, type: command.type, sourceAdmitted: true, lease };
      }
      if (stateReadRegistry.has(command)) {
        const result = withZavorthStateReadOnlyLocation(
          ({ db }) => {
            sourceAdmitted = true;
            return stateReadRegistry.execute(command, db);
          },
          ...locationArgs,
          undefined,
          quarantineStorePath,
        );
        return { ok: true, sourceAdmitted: true, ...result };
      }
      if (command.type === "agentDatabaseDeletion.snapshot") {
        if (!deletionSnapshotReader) {
          throw new Error("Agent database deletion snapshot reader is unavailable");
        }
        const snapshot = withZavorthStateReadOnlyLocation(
          ({ db }) => {
            sourceAdmitted = true;
            return deletionSnapshotReader.readAgentDatabaseDeletionWorkerSnapshot(
              db,
              input.databasePath,
              command.purpose,
            );
          },
          ...locationArgs,
          undefined,
          quarantineStorePath,
        );
        return { ok: true, type: command.type, sourceAdmitted: true, snapshot };
      }
      if (command.type === "agentDatabaseRegistry.read") {
        if (!registryReader) {
          throw new Error("Agent database registry reader is unavailable");
        }
        const result = readZavorthStateReadOnlyLocation(
          ({ db }) => {
            sourceAdmitted = true;
            return registryReader.readRegisteredAgentDatabaseRows(db, input.databasePath, false);
          },
          ...locationArgs,
          undefined,
          quarantineStorePath,
        );
        return {
          ok: true,
          type: command.type,
          sourceAdmitted,
          result:
            result.status === "available"
              ? { status: "available", entries: result.value }
              : { status: "unavailable" },
        };
      }
      if (command.type === "subagents.restore" || command.type === "meetingTranscripts.export") {
        if (!readStream) {
          throw new Error("State read stream is unavailable");
        }
        return await control.runNativeSection(readStream);
      }
      if (!handlers) {
        throw new Error("State read command handlers are unavailable");
      }
      if (command.type === "subagents.sessionList") {
        const result = readZavorthStateReadOnlyLocation(
          ({ db }) => {
            sourceAdmitted = true;
            return handlers.loadSubagentSessionListRunsFromSqlite(undefined, { db });
          },
          ...locationArgs,
          undefined,
          quarantineStorePath,
        );
        if (result.status === "unavailable" && sourceAdmitted !== true) {
          throw result.error;
        }
        return result.status === "available"
          ? { ok: true, type: command.type, sourceAdmitted: true, runs: result.value }
          : {
              ok: true,
              type: command.type,
              sourceAdmitted: true,
              unavailable: {
                message: String(result.error),
                error: encodeZavorthStateWorkerError(result.error, {
                  includeOrdinary: true,
                }),
              },
            };
      }
      const metadataRead =
        command.type === "acpSessions.metadata"
          ? handlers.prepareAcpSessionMetadataRead(command)
          : undefined;
      const result = withZavorthStateReadOnlyLocation(
        ({ db }): ZavorthStateReadResult => {
          sourceAdmitted = true;
          return handlers.readZavorthStateDatabaseCommand(db, input, command, metadataRead);
        },
        ...locationArgs,
        metadataRead?.readContentVersionRow,
        quarantineStorePath,
      );
      return { ok: true, sourceAdmitted: true, ...result };
    };
    const selection = input.context.databaseEngineSelection ?? getDatabaseEngineSelection();
    const execute = () =>
      withSqliteReaderOwner(
        { operation: input.command.type, ownerKind: "worker" },
        () => runWithSqliteWorkerStateContext(input.context, executeRead),
        undefined,
        log,
      );
    const run = () =>
      input.postgresSnapshot
        ? postgresStateReadSnapshot.run(
            { path: input.databasePath, snapshot: input.postgresSnapshot },
            execute,
          )
        : execute();
    const reply = await (selection ? withDatabaseEngineSelection(selection, run) : run());
    if (
      !getSqliteRuntimeCapabilities().explicitSqliteCloseReleasesNativeResources &&
      bunSqliteNativeCleanupPending
    ) {
      nativeCleanupFailure ??= { error: undefined };
    }
    return nativeCleanupFailure ? { ...reply, nativeCleanupFailure } : reply;
  } catch (value) {
    const error = toStringifiedError(value);
    return {
      ok: false,
      sourceAdmitted,
      message: error.message,
      error: encodeZavorthStateWorkerError(error, { includeOrdinary: true }),
      ...(nativeCleanupFailure ? { nativeCleanupFailure } : {}),
    };
  }
};

serveOwnedWorkerTasks(
  async (message, channel, control) => {
    // SAFETY: The typed state-read pool owns this private task input.
    const input = message as ZavorthStateReadRequest;
    const selection = input.context.databaseEngineSelection ?? getDatabaseEngineSelection();
    await using bridge =
      selection?.postgres && (input.command.type !== "admit" || input.exportPostgresSnapshot)
        ? (
            await import("../infra/database-engine/bridge-prestart.js")
          ).prepareAdmittedPostgresBridge(input.databasePath, selection, { reuse: true })
        : undefined;
    const run = () => read(message, channel, control);
    return await (bridge ? bridge.run(run) : run());
  },
  {
    closeResource: closeRetainedZavorthStateReadConnections,
    transferList: (reply) =>
      reply.ok && reply.type === "localWorkspace.manifest" ? [reply.snapshot.buffer] : [],
  },
);
