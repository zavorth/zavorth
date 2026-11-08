import { createSessionWorkerExecutionSource } from "../config/sessions/session-worker-execution-source.js";
import { readDatabasePathIdentitySync } from "../infra/sqlite-worker-identity.js";
import { normalizeAgentId } from "../routing/session-key.js";
import { assertAgentSessionWriteAdmission } from "../sessions/session-agent-work-admission.js";
import { resolveGlobalSingleton } from "../shared/global-singleton.js";
import * as creationClaims from "./agent-creation-claim.js";
import { isAgentDatabaseStartupReadReady } from "./agent-database-admission.js";
import {
  assertAgentDeletionCleanupAliases,
  assertAgentDeletionExecutionCleanupAccess,
  getAgentDeletionDatabaseCleanup,
} from "./agent-deletion-cleanup.js";
import type { ZavorthAgentDatabaseOptions } from "./zavorth-agent-db-contract.js";
import {
  isSameZavorthAgentDatabasePath,
  resolveZavorthAgentSqlitePath,
} from "./zavorth-agent-db.paths.js";
import type { ZavorthAgentDatabaseExecution } from "./zavorth-agent-execution-contract.js";
import {
  createAgentDatabaseExecution,
  type AgentDatabaseExecutionState,
} from "./zavorth-agent-execution-owner.js";
import {
  assertAgentDatabaseExecutionCreationIdentity,
  assertAgentDatabaseExecutionSharedState,
  type AgentDatabaseExecutionCaptureConstraints,
  supportsZavorthAgentDatabaseExecution,
} from "./zavorth-agent-execution-scope.js";
import { runZavorthAgentWorkerWrite } from "./zavorth-agent-write-admission.js";

export { supportsZavorthAgentDatabaseExecution } from "./zavorth-agent-execution-scope.js";

// References are derived; the canonical agent and shared resource owners govern retirement.
const executionState = resolveGlobalSingleton<AgentDatabaseExecutionState>(
  Symbol.for("zavorth.agentDatabaseExecutionOwners"),
  () => ({ owners: new Map(), idle: new Set() }),
);
const executions = executionState.owners;

/** Observe initial schema and registry publication through an already-captured physical path. */
export function getPendingZavorthAgentDatabasePreparation(
  physicalPath: string,
  admission: "read" | "write" = "write",
): Promise<void> | undefined {
  const pending = executions.get(physicalPath)?.getPendingPreparation();
  return pending && admission === "read" && isAgentDatabaseStartupReadReady(physicalPath)
    ? undefined
    : pending;
}

/** Explicit preparation joins the file owner's already-captured creation target. */
export function captureZavorthAgentDatabasePreparationExecution(
  options: ZavorthAgentDatabaseOptions,
  expectedIdentity?: AgentDatabaseExecutionCaptureConstraints["expectedIdentity"],
  requestedPath?: string,
): ZavorthAgentDatabaseExecution {
  return captureZavorthAgentDatabaseExecution(options, { expectedIdentity, requestedPath }, true);
}

/** Only the deleted agent's store needs a fresh, exclusive cleanup owner. */
export async function captureAgentDeletionDatabaseExecution(
  options: ZavorthAgentDatabaseOptions,
): Promise<ZavorthAgentDatabaseExecution> {
  const cleanup = getAgentDeletionDatabaseCleanup(options);
  if (cleanup?.worker && cleanup.ownsDatabase) {
    cleanup.assertCurrentHost();
    const pathname = resolveZavorthAgentSqlitePath(options);
    const previous =
      executions.get(pathname) ??
      executions.get(readDatabasePathIdentitySync(pathname).canonicalPath);
    if (previous) {
      assertAgentDatabaseExecutionSharedState(options, previous.sharedDatabaseKey);
      assertAgentDeletionExecutionCleanupAccess(previous, options);
      await previous.retireForCleanup();
      cleanup.assertCurrentHost();
    }
  }
  return captureZavorthAgentDatabaseExecution(options);
}

/** Finish native initialization before publishing a newly available agent to readers. */
export async function prepareZavorthAgentDatabaseExecution(
  options: ZavorthAgentDatabaseOptions,
  assertCurrent: () => void,
  signal?: AbortSignal,
): Promise<void> {
  assertCurrent();
  const execution = captureZavorthAgentDatabaseExecution(options);
  try {
    await runZavorthAgentWorkerWrite(
      options,
      () =>
        execution.prepare(
          createSessionWorkerExecutionSource(
            assertCurrent,
            `Agent ${options.agentId} database preparation admission expired`,
          ),
          signal,
        ),
      undefined,
      signal,
    );
  } finally {
    await execution.release();
  }
}

/** Borrow before callers yield; native opening stays lazy and release joins owned work. */
export function captureZavorthAgentDatabaseExecution(
  options: ZavorthAgentDatabaseOptions,
  constraints: AgentDatabaseExecutionCaptureConstraints = {},
  inheritCreationIdentity = false,
): ZavorthAgentDatabaseExecution {
  assertAgentSessionWriteAdmission(options);
  assertAgentDeletionCleanupAliases(options, isSameZavorthAgentDatabasePath);
  const agentId = normalizeAgentId(options.agentId);
  const pathname = resolveZavorthAgentSqlitePath(options);
  creationClaims.assertAgentCreationClaimAliases(options);
  if (!supportsZavorthAgentDatabaseExecution(options)) {
    throw new Error("This agent database scope still requires its existing native owner");
  }
  let existing = executions.get(pathname);
  const expectedCreationIdentity = constraints.expectedCreationIdentity
    ? Object.freeze({ ...constraints.expectedCreationIdentity })
    : undefined;
  if (!existing || expectedCreationIdentity) {
    const identity = readDatabasePathIdentitySync(pathname);
    existing ??= executions.get(identity.canonicalPath);
    if (expectedCreationIdentity) {
      assertAgentDatabaseExecutionCreationIdentity(
        pathname,
        expectedCreationIdentity,
        expectedCreationIdentity.key.startsWith("path:") && existing
          ? (existing.creationIdentity ?? identity)
          : identity,
        constraints.expectedIdentity,
      );
    }
    if (!existing) {
      return createAgentDatabaseExecution(
        options,
        {
          agentId,
          pathname,
          identity,
          initialIdentity: constraints.expectedIdentity,
          expectedCreationIdentity:
            expectedCreationIdentity ??
            (inheritCreationIdentity && identity.key.startsWith("path:") ? identity : undefined),
          requestedPath: constraints.requestedPath,
        },
        executionState,
      );
    }
  }
  if (existing.agentId !== agentId) {
    throw new Error(
      `Zavorth agent database ${pathname} is already open for agent ${existing.agentId}; requested agent ${agentId}.`,
    );
  }
  assertAgentDatabaseExecutionSharedState(options, existing.sharedDatabaseKey);
  assertAgentDeletionExecutionCleanupAccess(existing, options);
  return existing.borrow(
    pathname,
    constraints.expectedIdentity,
    expectedCreationIdentity ?? (inheritCreationIdentity ? existing.creationIdentity : undefined),
    constraints.requestedPath,
  );
}
