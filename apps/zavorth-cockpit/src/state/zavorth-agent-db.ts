import path from "node:path";
import { isMainThread } from "node:worker_threads";
import { resolveStateDir } from "../config/paths.js";
import { assertEngineStoreExecutionAllowed } from "../infra/database-engine/admission-scope.js";
import { isGatewayExternallySupervised } from "../infra/gateway-supervision.js";
import { enableNodeSqliteKyselyStatementCache } from "../infra/kysely-sync.js";
import {
  openNodeSqliteDatabase,
  resolveExistingSqliteFileUri,
  supportsNodeSqliteExtensionLoading,
} from "../infra/node-sqlite.js";
import { registerProcessExitCleanup } from "../infra/process-exit-cleanup.js";
import {
  isPostgresSqlConnection,
  sqlPublicationAnchor,
  type EngineConnection,
} from "../infra/sql-connection.js";
import {
  readSqliteDatabaseIntegrityVerification,
  readSqliteDatabaseCleanCloseRefusal,
} from "../infra/sqlite-database-admission.js";
import { quarantineOrphanedSqliteSidecars } from "../infra/sqlite-files.js";
import {
  isTerminalSqliteIntegrityError,
  type SqliteIntegrityDiagnostics,
  type SqliteIntegrityOperation,
} from "../infra/sqlite-integrity.js";
import { admitSqliteSchema } from "../infra/sqlite-schema-facts.js";
import { isSqliteSchemaVersionError } from "../infra/sqlite-user-version.js";
import { prepareSqliteDatabaseDirectory } from "../infra/sqlite-wal-filesystem.js";
import { createSqliteWalReclamationResult } from "../infra/sqlite-wal-reclamation.js";
import {
  configureSqliteConnectionPragmas,
  configureSqlitePreSchemaPragmas,
  type SqliteWalMaintenance,
} from "../infra/sqlite-wal.js";
import { SqliteWorkerOpenRefusedError } from "../infra/sqlite-worker-contract.js";
import { assertExistingDatabaseIdentity } from "../infra/sqlite-worker-identity.js";
import { requestSqliteWorkerOperationAdmission } from "../infra/sqlite-worker-operation-admission.js";
import { normalizeAgentId } from "../routing/session-key.js";
import {
  assertAgentCreationClaimCurrent,
  registerAgentCreationClaimHandle,
  reserveAgentCreationClaimAdmission,
} from "./agent-creation-claim.js";
import { assertAgentDatabaseAdmitted } from "./agent-database-admission.js";
import {
  getAgentDeletionDatabaseCleanup,
  registerAgentDeletionDatabaseCleanup,
} from "./agent-deletion-cleanup.js";
import { assertCanonicalSessionValidationSchema } from "./zavorth-agent-canonical-validation-schema.js";
import { createZavorthAgentDatabaseAdmissionOwner } from "./zavorth-agent-db-admission.js";
import {
  getZavorthAgentDatabaseIfOpen,
  retainAgentDatabase,
} from "./zavorth-agent-db-borrower.js";
import type {
  ZavorthAgentDatabase,
  ZavorthAgentDatabaseOptions,
  ZavorthAgentDatabaseRegistrationObserver,
  ZavorthAgentDatabaseRepairAdmission,
} from "./zavorth-agent-db-contract.js";
import { agentEngineInput, openAgentEngineStore } from "./zavorth-agent-db-engine.js";
import {
  assertZavorthAgentDatabaseIdentity,
  registerZavorthAgentDatabaseIdentity,
} from "./zavorth-agent-db-identity.js";
import {
  agentDatabaseAdmissionProvenanceRefusal,
  readAgentDatabaseLeaseProvenance,
} from "./zavorth-agent-db-lease-provenance.js";
import {
  hasAgentDatabaseMaintenanceAuthority,
  assertZavorthAgentDatabaseLease,
  claimZavorthAgentDatabaseLease,
  recordZavorthAgentDatabaseAdmission,
  releaseZavorthAgentDatabaseLease,
  type ZavorthAgentIntegrityVerificationReceiver,
  type prepareZavorthAgentDatabaseWorkerLease,
} from "./zavorth-agent-db-lease.js";
import {
  agentDatabaseLifecycle as cache,
  startAgentDatabaseOpenTiming,
  recordZavorthAgentDatabaseOpenFailure,
  closeCachedZavorthAgentDatabase,
  createAgentDatabaseScopeOwnedClose,
  closeMaintenanceAgentDatabase,
  closeZavorthAgentDatabaseByPathAsync,
  closeZavorthAgentDatabases,
  refreshAgentDatabaseIdleTimer,
  registerAgentDatabaseHandle,
  retainFailedAgentDatabaseClose,
  revokePendingAgentDatabaseOpen,
  type PendingAgentDatabaseOpen,
} from "./zavorth-agent-db-lifecycle.js";
import { ensureZavorthAgentDatabasePermissions } from "./zavorth-agent-db-permissions.js";
import { closeIdleZavorthAgentDatabaseReadOnly } from "./zavorth-agent-db-readonly-scope.js";
import { hasRegisteredZavorthAgentDatabasePath } from "./zavorth-agent-db-registry-listing.js";
import { registerZavorthAgentDatabase } from "./zavorth-agent-db-registry.js";
import {
  assertAgentDatabaseResourceAdmission,
  matchesAgentDatabaseReadCandidatePath,
  type ZavorthAgentDatabaseReadCandidateResource,
} from "./zavorth-agent-db-resources.js";
import {
  assertCanonicalAgentPersistenceVersion,
  assertCurrentAgentSchemaMetadata,
  assertExistingAgentSchemaOwner,
  assertSupportedAgentSchemaVersion,
  readExistingAgentSchemaMeta,
} from "./zavorth-agent-db-schema-helpers.js";
import {
  agentDatabaseIntegrityBeforeMutationSteps,
  ensureZavorthAgentSchema,
} from "./zavorth-agent-db-schema.js";
import { revalidateAgentDatabaseTerminalOpen } from "./zavorth-agent-db-terminal.js";
import {
  adoptZavorthAgentDatabaseValidation,
  adoptZavorthAgentDatabaseSchema,
  getZavorthAgentDatabaseValidation,
  invalidateZavorthAgentDatabaseValidation,
  publishZavorthAgentDatabaseSchema,
  hasRevokedZavorthAgentDatabaseValidation,
  setZavorthAgentDatabaseValidation,
} from "./zavorth-agent-db-validation-cache.js";
import { resolveZavorthAgentSqlitePath } from "./zavorth-agent-db.paths.js";
import { registerZavorthAgentWalMaintenance } from "./zavorth-agent-db.wal.js";
import {
  clearZavorthDatabaseQuarantine,
  readZavorthDatabaseQuarantineFailure,
} from "./zavorth-quarantine-store.js";
import { getZavorthDatabaseMaintenanceScope } from "./zavorth-state-db-async-lifecycle.js";
import type { ZavorthStateDatabaseOptions } from "./zavorth-state-db-contract.js";
import { OPENCLAW_SQLITE_BUSY_TIMEOUT_MS } from "./zavorth-state-db.js";
import { resolveZavorthStateSqlitePath } from "./zavorth-state-db.paths.js";

export {
  OPENCLAW_AGENT_SCHEMA_VERSION,
  type ZavorthAgentDatabase,
  type ZavorthAgentDatabaseOptions,
} from "./zavorth-agent-db-contract.js";
export { deferZavorthAgentPostCommitPublication } from "./zavorth-agent-db-lifecycle.js";
export {
  listZavorthRegisteredAgentDatabases,
  readZavorthAgentDatabaseRegistryToken,
} from "./zavorth-agent-db-registry.js";
export { ensureZavorthAgentDatabaseSchema } from "./zavorth-agent-db-schema.js";
export {
  isIncognitoZavorthAgentSqlitePath,
  resolveIncognitoZavorthAgentSqlitePath,
  resolveZavorthAgentSqlitePath,
} from "./zavorth-agent-db.paths.js";

/**
 * Clear a terminal open failure after doctor rewrites the database file.
 * Returns false when the persisted quarantine row survived; callers must
 * surface that, or the next open re-quarantines the repaired file.
 */
export function clearZavorthAgentDatabaseOpenFailure(
  pathname: string,
  options: ZavorthStateDatabaseOptions = {},
): boolean {
  const resolvedPath = path.resolve(pathname);
  const cleared = clearZavorthDatabaseQuarantine(resolvedPath, { env: options.env });
  cache.terminal.clear(resolvedPath);
  return cleared;
}

export type { ZavorthAgentDatabaseWriteAdmission } from "./zavorth-agent-db-admission.js";
export const {
  openZavorthAgentDatabase,
  openZavorthAgentDatabaseInWorker,
  runZavorthAgentWriteTransaction,
  withZavorthAgentDatabaseAsync,
  withZavorthAgentDatabaseRuntime,
  withZavorthAgentDatabaseRuntimeFromExecution,
  withZavorthAgentDatabaseAdmission,
} = createZavorthAgentDatabaseAdmissionOwner(openZavorthAgentDatabaseSteps);

function* openZavorthAgentDatabaseSteps(
  options: ZavorthAgentDatabaseOptions,
  pending?: PendingAgentDatabaseOpen,
  preparedLease?: ReturnType<typeof prepareZavorthAgentDatabaseWorkerLease>,
  registrationObserver?: ZavorthAgentDatabaseRegistrationObserver,
  repairAdmission?: ZavorthAgentDatabaseRepairAdmission,
): SqliteIntegrityOperation<ZavorthAgentDatabase> {
  const engineInput = agentEngineInput();
  const integrityCheck = engineInput
    ? undefined
    : (repairAdmission?.integrityCheck ??
      getZavorthDatabaseMaintenanceScope()?.sqliteIntegrityCheck);
  if (engineInput) {
    assertEngineStoreExecutionAllowed();
  }
  const agentId = normalizeAgentId(options.agentId);
  assertAgentDatabaseAdmitted(agentId, { env: options.env });
  const databaseOptions = { ...options, agentId };
  const pathname = resolveZavorthAgentSqlitePath(databaseOptions);
  const assertCurrent = (database?: Pick<ZavorthAgentDatabase, "db" | "path">) => {
    repairAdmission?.assertCurrent?.();
    if (repairAdmission?.expectedIdentity) {
      if (database) {
        assertZavorthAgentDatabaseIdentity(database, repairAdmission.expectedIdentity);
      } else {
        assertExistingDatabaseIdentity(
          pathname,
          repairAdmission.expectedIdentity.key,
          repairAdmission.expectedIdentity.birthtime,
        );
      }
    }
  };
  assertCurrent();
  assertAgentCreationClaimCurrent(databaseOptions);
  getAgentDeletionDatabaseCleanup(databaseOptions)?.assertCurrent();
  // A live successful cache entry is authoritative; failed entries remain only for disposal.
  const opened = getZavorthAgentDatabaseIfOpen(databaseOptions);
  if (opened) {
    assertCurrent(opened);
    if (preparedLease) {
      throw new Error("A prepared Worker lease cannot adopt an existing agent database handle");
    }
    if (pending?.workerPrepared) {
      adoptZavorthAgentDatabaseSchema(opened, true, true);
    }
    return opened;
  }
  assertAgentDatabaseResourceAdmission({ agentId, path: pathname });
  if (!pending) {
    revokePendingAgentDatabaseOpen(pathname);
  }
  const cached = cache.databases.get(pathname);
  const allowExtension = !process.permission && supportsNodeSqliteExtensionLoading();
  if (!repairAdmission?.expectedIdentity) {
    quarantineOrphanedSqliteSidecars(pathname);
  }
  // Latched paths are quarantined; every fresh open fails fast here until
  // doctor repairs the file and clears the latch plus the persisted row.
  revalidateAgentDatabaseTerminalOpen(pathname);
  const persistedFailure = readZavorthDatabaseQuarantineFailure("agent", pathname, {
    env: databaseOptions.env,
  });
  if (persistedFailure) {
    recordZavorthAgentDatabaseOpenFailure(pathname, persistedFailure);
    throw persistedFailure;
  }
  if (cached) {
    // A closed handle can leave Kysely and WAL helpers cached; clear both before reopening.
    closeCachedZavorthAgentDatabase(cached);
    cache.databases.delete(pathname);
    cache.failures.delete(pathname);
  }
  // Lease release must retain its original state owner after ambient env changes.
  const leaseEnvironment = {
    ...(options.env ?? process.env),
    OPENCLAW_STATE_DIR: resolveStateDir(options.env ?? process.env),
    ...(isGatewayExternallySupervised(options.env ?? process.env)
      ? { OPENCLAW_SUPERVISOR_MODE: "external" }
      : {}),
  };
  if (
    preparedLease &&
    (preparedLease.receipt.agentId !== agentId || preparedLease.receipt.path !== pathname)
  ) {
    throw new Error("Prepared agent database lease belongs to another store");
  }
  let reuseIntegrity = false;
  let liveOwnerProvenance: string | undefined;
  let integrityRevoked = false;
  let processDeath = false;
  const diagnostics: SqliteIntegrityDiagnostics = {};
  const validation = pending?.validation ?? preparedLease?.validation;
  const previouslyRevoked =
    preparedLease?.integrityRevoked === true ||
    pending?.integrityRevoked === true ||
    hasRevokedZavorthAgentDatabaseValidation(pathname, validation);
  const claimProvenance = preparedLease
    ? preparedLease.provenance
    : readAgentDatabaseLeaseProvenance(pathname);
  const captureVerification: ZavorthAgentIntegrityVerificationReceiver = (
    runtimeIntegrityAllowed,
    invalidated,
    because,
    admittedFileProvenance,
  ) => {
    reuseIntegrity = runtimeIntegrityAllowed;
    liveOwnerProvenance = admittedFileProvenance;
    processDeath =
      invalidated && runtimeIntegrityAllowed && !previouslyRevoked && because === undefined;
    // A host refusal may have no positive validation receipt to transfer.
    integrityRevoked =
      invalidated || preparedLease?.integrityRevoked === true || pending?.integrityRevoked === true;
    diagnostics.because = invalidated ? because : undefined;
    if (invalidated && validation) {
      // Stale-peer cleanup precedes adoption of proof already transferred by the host.
      Atomics.store(new Int32Array(validation.valid), 0, 0);
    }
  };
  const releaseOptions = { env: leaseEnvironment, initializationAgentPaths: [pathname] };
  assertCurrent();
  const leaseId = preparedLease
    ? preparedLease.claim(captureVerification)
    : claimZavorthAgentDatabaseLease(
        { agentId, path: pathname, env: leaseEnvironment },
        undefined,
        captureVerification,
      );
  if (pending) {
    pending.assertHeld = () =>
      assertZavorthAgentDatabaseLease(leaseId, {
        agentId,
        path: pathname,
        env: leaseEnvironment,
      });
  }
  const finishPhase = startAgentDatabaseOpenTiming(
    agentId,
    pathname,
    pending ? "async" : "sync",
    diagnostics,
  );
  let openedDb: EngineConnection | undefined;
  let openedDatabase: ZavorthAgentDatabase | undefined;
  let openedWalMaintenance: SqliteWalMaintenance | undefined;
  let releaseCreationAdmission: (() => void) | undefined;
  try {
    assertCurrent();
    if (preparedLease && !isMainThread) {
      try {
        // Capture proof after stale-lease cleanup, but refuse before opening a native writer.
        requestSqliteWorkerOperationAdmission({
          stage: "prepare",
          facts: { kind: "agent-validation-start", lease: preparedLease.receipt },
        });
      } catch (error) {
        throw new SqliteWorkerOpenRefusedError(error);
      }
    }
    if (!repairAdmission?.expectedIdentity) {
      ensureZavorthAgentDatabasePermissions(pathname, databaseOptions);
      prepareSqliteDatabaseDirectory(pathname);
    }
    closeIdleZavorthAgentDatabaseReadOnly(pathname);
    // Ordinary agent state also works with SQLite builds that omit extensions.
    // Trusted borrowers may enable them only when both the runtime and permissions allow it.
    const db = openNodeSqliteDatabase(
      repairAdmission?.expectedIdentity ? resolveExistingSqliteFileUri(pathname) : pathname,
      { allowExtension, timeout: engineInput ? undefined : OPENCLAW_SQLITE_BUSY_TIMEOUT_MS },
    );
    openedDb = db;
    let selected: EngineConnection = db;
    registerZavorthAgentDatabaseIdentity(db, resolveZavorthStateSqlitePath(leaseEnvironment));
    assertCurrent({ db, path: pathname });
    if (repairAdmission?.expectedIdentity) {
      ensureZavorthAgentDatabasePermissions(pathname, databaseOptions);
    }
    db.enableLoadExtension(false);
    enableNodeSqliteKyselyStatementCache(db);
    if (preparedLease) {
      // Worker TEMP policy precedes schema/session caches and any exposed connection.
      db.exec("PRAGMA temp_store = FILE");
    }
    finishPhase("open");
    // Physical admission survives idle connection retirement for the process lifetime.
    const validationDatabase = { db, path: pathname, agentId };
    if (validation && !engineInput) {
      adoptZavorthAgentDatabaseValidation(validationDatabase, validation);
    }
    let isValidatedReopen = Boolean(getZavorthAgentDatabaseValidation(validationDatabase));
    // Lease history governs first admission; it cannot expire this process's checked file.
    const reuseAdmittedIntegrity =
      reuseIntegrity || (pending?.workerPrepared === true && !integrityRevoked);
    let reusedSchema = false;
    let walMaintenance: SqliteWalMaintenance;
    try {
      if (engineInput) {
        if (pending) {
          releaseCreationAdmission = reserveAgentCreationClaimAdmission(
            pending,
            databaseOptions,
            async () => {
              await closeZavorthAgentDatabaseByPathAsync(pathname, agentId);
            },
          );
        }
        selected = openAgentEngineStore(db, agentId, pathname, false, (connection, error) => {
          selected = openedDb = connection;
          throw error;
        });
        openedDb = selected;
        walMaintenance = {
          checkpoint: () => false,
          stop: async () => {},
          reclaimFreePages: createSqliteWalReclamationResult,
          close: () => true,
        };
        setZavorthAgentDatabaseValidation({ db: selected, path: pathname, agentId });
        isValidatedReopen = true;
        reusedSchema = true;
      } else {
        reusedSchema = adoptZavorthAgentDatabaseSchema(
          validationDatabase,
          reuseAdmittedIntegrity,
          pending?.workerPrepared,
        );
        if (!reusedSchema) {
          admitSqliteSchema(db, (userVersion) => {
            assertSupportedAgentSchemaVersion(db, pathname, userVersion);
          });
        }
        const existingSchema = readExistingAgentSchemaMeta(db);
        assertExistingAgentSchemaOwner(existingSchema, agentId, pathname);
        if (reusedSchema) {
          assertCurrentAgentSchemaMetadata(existingSchema, agentId, pathname);
        }
        if (pending) {
          releaseCreationAdmission = reserveAgentCreationClaimAdmission(
            pending,
            databaseOptions,
            async () => {
              await closeZavorthAgentDatabaseByPathAsync(pathname, agentId);
            },
          );
        }
        // The host grant can revoke transferred proof; decide reuse after it returns.
        diagnostics.integrityGateReason = integrityRevoked
          ? processDeath &&
            claimProvenance !== null &&
            readAgentDatabaseLeaseProvenance(pathname) === claimProvenance
            ? "process-death"
            : "stale-lease-full"
          : hasRevokedZavorthAgentDatabaseValidation(pathname, validation)
            ? "revoked"
            : reuseIntegrity
              ? (readSqliteDatabaseCleanCloseRefusal(db) ?? "no-proof")
              : "lease-class";
        diagnostics.because ??=
          diagnostics.integrityGateReason === "stale-lease-full"
            ? agentDatabaseAdmissionProvenanceRefusal(preparedLease?.provenance, pathname)
            : undefined;
        let verification: { verifiedAt: number } | undefined;
        if (
          diagnostics.integrityGateReason === "revoked" ||
          diagnostics.integrityGateReason === "process-death" ||
          diagnostics.integrityGateReason === "stale-lease-full"
        ) {
          isValidatedReopen = false;
          reusedSchema = false;
        } else if (reuseIntegrity) {
          // Path admission can precede replacement detection; borrow only this native file's proof.
          verification = readSqliteDatabaseIntegrityVerification(db);
        }
        if (
          integrityCheck !== "quick" &&
          (integrityCheck === "full" ||
            !["process-death", "lease-class", "no-proof"].includes(diagnostics.integrityGateReason))
        ) {
          // A missing seal alone is not corruption evidence; known refusals must survive death.
          recordZavorthAgentDatabaseAdmission(
            leaseId,
            { agentId, path: pathname, env: leaseEnvironment },
            "full-required",
          );
        }
        const requiresCurrentVersionConvergence = yield* agentDatabaseIntegrityBeforeMutationSteps(
          db,
          agentId,
          pathname,
          diagnostics,
          verification,
          (isValidatedReopen && reuseAdmittedIntegrity) ||
            (diagnostics.integrityGateReason === "lease-class" &&
              liveOwnerProvenance !== undefined &&
              // Re-read after the native open: the claim's file must be the one this handle opened.
              readAgentDatabaseLeaseProvenance(pathname) === liveOwnerProvenance),
          reusedSchema,
          integrityCheck,
          repairAdmission?.integrityTables ?? [],
          preparedLease?.startupIntegrity,
        );
        assertCurrent(validationDatabase);
        if (!diagnostics.integrityGateOutcome || diagnostics.integrityGateOutcome === "cached") {
          delete diagnostics.integrityGateReason;
        }
        if (isValidatedReopen && (!existingSchema || requiresCurrentVersionConvergence)) {
          // New files and same-version divergence cannot inherit an earlier validation.
          // The existing full path initializes or converges them before exposure.
          invalidateZavorthAgentDatabaseValidation(pathname);
          isValidatedReopen = false;
        }
        assertCanonicalAgentPersistenceVersion(db, pathname);
        finishPhase("validation");
        configureSqlitePreSchemaPragmas(db, {
          busyTimeoutMs: OPENCLAW_SQLITE_BUSY_TIMEOUT_MS,
        });
        walMaintenance = configureSqliteConnectionPragmas(db, {
          busyTimeoutMs: OPENCLAW_SQLITE_BUSY_TIMEOUT_MS,
          // Native workers already checkpoint on maintenance ticks, outside foreground commits.
          autoCheckpointPages: 0,
          databaseLabel: `zavorth-agent:${agentId}`,
          databasePath: pathname,
          foreignKeys: true,
          synchronous: "NORMAL",
        });
        openedWalMaintenance = walMaintenance;
        finishPhase("configuration");
        assertCurrent(validationDatabase);
        if (!isValidatedReopen) {
          ensureZavorthAgentSchema(
            db,
            agentId,
            pathname,
            undefined,
            undefined,
            undefined,
            false,
            integrityCheck,
          );
        }
        finishPhase("schema");
        selected = openAgentEngineStore(db, agentId, pathname);
      }
    } catch (err) {
      if (diagnostics.integrityGateOutcome === "failed") {
        finishPhase("validation");
      }
      openedWalMaintenance?.close();
      if (selected.isOpen) {
        selected.close();
      }
      if (isPostgresSqlConnection(selected) && db.isOpen) {
        db.close();
      }
      const current = cache.databases.get(pathname);
      if (!current || current.db === db) {
        invalidateZavorthAgentDatabaseValidation(pathname);
      }
      if (
        err instanceof Error &&
        (isSqliteSchemaVersionError(err) || isTerminalSqliteIntegrityError(err))
      ) {
        recordZavorthAgentDatabaseOpenFailure(pathname, err);
      }
      throw err;
    }
    assertCurrent({ db: selected, path: pathname });
    ensureZavorthAgentDatabasePermissions(pathname, databaseOptions);
    if (!reusedSchema) {
      admitSqliteSchema(db);
      assertCanonicalSessionValidationSchema(db);
    }
    const database = { agentId, db: selected, path: pathname, walMaintenance };
    openedDatabase = database;
    if (hasAgentDatabaseMaintenanceAuthority()) {
      throw new Error(
        "Agent database maintenance is in progress; retry after zavorth doctor --fix completes.",
      );
    }
    registerAgentDeletionDatabaseCleanup(database, databaseOptions)?.registerClose(
      createAgentDatabaseScopeOwnedClose(database, "Agent deletion cleanup"),
    );
    registerAgentCreationClaimHandle(database, databaseOptions)?.registerClose(
      createAgentDatabaseScopeOwnedClose(database, "Agent creation claim"),
    );
    if (
      !isValidatedReopen ||
      !hasRegisteredZavorthAgentDatabasePath(database, { env: options.env })
    ) {
      assertCurrent(database);
      registerZavorthAgentDatabase(
        {
          agentId,
          path: pathname,
          env: options.env,
          // Bounded admission retains process proof without minting a FULL receipt or seal.
          // Temporary QUICK repair handles still cannot publish runtime admission.
          admittedDb:
            integrityCheck === "quick" && diagnostics.integrityGateOutcome !== "pending"
              ? undefined
              : selected,
        },
        registrationObserver,
      );
    } else if (!reusedSchema) {
      publishZavorthAgentDatabaseSchema(database);
    }
    cache.terminal.clear(pathname);
    // Safety net for processes that end without an orderly close: agent DBs have
    // no shutdown owner like the ACP/gateway state DB closes. Closing unregisters.
    cache.unregisterExitClose ??= registerProcessExitCleanup(closeZavorthAgentDatabases);
    finishPhase("registration");
    registerAgentDatabaseHandle(database, leaseId, leaseEnvironment);
    assertCurrent(database);
    recordZavorthAgentDatabaseAdmission(leaseId, {
      agentId,
      path: pathname,
      env: leaseEnvironment,
    });
    refreshAgentDatabaseIdleTimer(database);
    if (isMainThread) {
      registerZavorthAgentWalMaintenance(database, leaseEnvironment);
    }
    getZavorthDatabaseMaintenanceScope()?.own(database.db, "agent-handles", () =>
      closeMaintenanceAgentDatabase(database),
    );
    releaseCreationAdmission?.();
    return database;
  } catch (error) {
    // The host releases a refused prepared worker's lease after native exit.
    const deferLeaseRelease =
      preparedLease !== undefined && !isMainThread && error instanceof SqliteWorkerOpenRefusedError;
    let closeError: unknown;
    if (openedDatabase) {
      try {
        closeCachedZavorthAgentDatabase(openedDatabase);
      } catch (caught) {
        closeError = caught;
      }
    }
    if (openedDb && (openedDb.isOpen || sqlPublicationAnchor(openedDb).isOpen)) {
      const successor = cache.databases.get(pathname);
      if (pending && successor && successor.db !== openedDb) {
        // A synchronous opener may supersede pending work. Retain failed cleanup
        // with its original native owner; never overwrite the replacement cache/lease.
        const retainedDb = openedDb;
        retainFailedAgentDatabaseClose(agentId, pathname, () => {
          openedWalMaintenance?.close();
          if (retainedDb.isOpen) {
            retainedDb.close();
          }
          const anchor = sqlPublicationAnchor(retainedDb);
          if (isPostgresSqlConnection(retainedDb) && anchor.isOpen) {
            anchor.close();
          }
          releaseZavorthAgentDatabaseLease(leaseId, releaseOptions);
        });
        throw error;
      }
      invalidateZavorthAgentDatabaseValidation(pathname);
      const retainedDatabase =
        openedDatabase ??
        ({
          agentId,
          db: openedDb,
          path: pathname,
          walMaintenance: openedWalMaintenance ?? {
            checkpoint: () => false,
            stop: async () => {},
            reclaimFreePages: createSqliteWalReclamationResult,
            close: () => false,
          },
        } satisfies ZavorthAgentDatabase);
      // Failed opens remain disposal-owned but cannot become successful cache hits.
      cache.databases.set(pathname, retainedDatabase);
      refreshAgentDatabaseIdleTimer(retainedDatabase);
      cache.leases.set(pathname, { leaseId, env: leaseEnvironment });
      cache.failures.set(pathname, closeError ?? error);
      getZavorthDatabaseMaintenanceScope()?.own(retainedDatabase.db, "agent-handles", () =>
        closeMaintenanceAgentDatabase(retainedDatabase),
      );
      cache.unregisterExitClose ??= registerProcessExitCleanup(closeZavorthAgentDatabases);
    } else if (!deferLeaseRelease) {
      const closeOutcome = error instanceof SqliteWorkerOpenRefusedError ? "read-only" : undefined;
      try {
        releaseZavorthAgentDatabaseLease(leaseId, releaseOptions, closeOutcome);
      } catch (releaseError) {
        retainFailedAgentDatabaseClose(agentId, pathname, () =>
          releaseZavorthAgentDatabaseLease(leaseId, releaseOptions, closeOutcome),
        );
        throw releaseError;
      }
    }
    throw closeError ?? error;
  }
}

/** Retain the exact verified connection across awaits; explicit disposal still revokes it. */
export function borrowZavorthAgentDatabase(options: ZavorthAgentDatabaseOptions): {
  db: EngineConnection;
  release: () => void;
} {
  const { db } = openZavorthAgentDatabase(options);
  return { db, release: retainAgentDatabase(db) };
}

export function isZavorthAgentDatabaseOpen(pathname: string): boolean {
  return cache.databases.get(path.resolve(pathname))?.db.isOpen === true;
}

/** Pin only admitted native readers already present in captured discovery families. */
export function retainZavorthAgentDatabaseReadCandidates(
  candidates: readonly Pick<ZavorthAgentDatabaseReadCandidateResource, "path" | "scope">[],
  env: NodeJS.ProcessEnv,
): { databases: readonly ZavorthAgentDatabase[]; release: () => void } {
  const retained: Array<{ database: ZavorthAgentDatabase; release: () => void }> = [];
  const release = () => {
    for (const reader of retained.toReversed()) {
      reader.release();
    }
  };
  try {
    for (const database of cache.databases.values()) {
      if (
        !database.db.isOpen ||
        database.db.isTransaction ||
        !candidates.some((candidate) =>
          matchesAgentDatabaseReadCandidatePath(candidate, database.path),
        )
      ) {
        continue;
      }
      let admitted: ZavorthAgentDatabase | undefined;
      try {
        admitted = getZavorthAgentDatabaseIfOpen({
          agentId: database.agentId,
          path: database.path,
          env,
        });
      } catch {
        // A refused cached writer cannot supply a read continuation. Fresh reads
        // retain the existing independent read-only schema and ownership checks.
        continue;
      }
      if (admitted === database) {
        retained.push({ database, release: retainAgentDatabase(database.db) });
      }
    }
    return { databases: retained.map(({ database }) => database), release };
  } catch (error) {
    release();
    throw error;
  }
}

export {
  closeZavorthAgentDatabaseByPath,
  closeZavorthAgentDatabaseByPathAsync,
  closeZavorthAgentDatabasesForTest,
  closeZavorthAgentDatabasesAsync,
  settleZavorthAgentDatabaseWorkerClose,
} from "./zavorth-agent-db-lifecycle.js";

export { getZavorthAgentDatabaseIfOpen } from "./zavorth-agent-db-borrower.js";
export { inspectZavorthAgentDatabaseOwner } from "./zavorth-agent-db-owner-read.js";
