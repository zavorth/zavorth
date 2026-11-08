import { AgentSelectionRequiredError, listAgentIds } from "../../agents/agent-scope-config.js";
import { SessionStoreMigrationRequiredError } from "../../config/sessions/migration-required.js";
import { resolveSessionStorePathCore } from "../../config/sessions/paths.js";
import {
  resolveSqliteReadScope,
  toDatabaseOptions,
} from "../../config/sessions/session-accessor.sqlite-scope.js";
import { withSessionEntryReadOnlyInWorker } from "../../config/sessions/session-entry-read-runtime.js";
import type { ZavorthConfig } from "../../config/types.zavorth.js";
import {
  listAgentDatabaseAdmissionRefusals,
  readAgentDatabaseAdmissionRefusal,
} from "../../state/agent-database-admission.js";
import type { ZavorthAgentDatabaseOptions } from "../../state/zavorth-agent-db.js";
import {
  createZavorthAgentDatabasePathMatcher,
  resolveZavorthAgentSqlitePath,
} from "../../state/zavorth-agent-db.paths.js";
import { executeExistingZavorthStateRead } from "../../state/zavorth-state-db-readonly.js";
import { acpSessionRowMatchesEntry, buildAcpDatabaseSessionKey } from "./session-meta-keys.js";
import { legacyAcpSessionKeyCandidates } from "./session-meta-migration-keys.js";
import { resolveSessionStorePathForAcp } from "./session-meta-store.js";

function migrationRequired(source: string): never {
  throw new SessionStoreMigrationRequiredError(
    `ACP metadata requires offline migration at ${source}. Stop the Gateway and run "zavorth doctor --fix" against the same state/config before starting Zavorth.`,
  );
}

/** Initial boot defers isolated stores; live readmission checks only its physical store. */
export async function assertAcpSessionKeysMigratedForStartup(
  cfg: ZavorthConfig,
  env: NodeJS.ProcessEnv,
  admittedAgentIds: readonly string[],
  admittedDatabase: ZavorthAgentDatabaseOptions | undefined,
  assertCurrent?: () => void,
): Promise<void> {
  assertCurrent?.();
  const result = await executeExistingZavorthStateRead({ env }, { type: "acpSessions.list" });
  assertCurrent?.();
  if (!result) {
    return;
  }
  const candidateAgentIds = [...new Set([...listAgentIds(cfg), ...admittedAgentIds])];
  const admittedPath = admittedDatabase
    ? resolveZavorthAgentSqlitePath(admittedDatabase)
    : undefined;
  // Unknown owners still require validation. Only the admission owner's explicit
  // refusals defer a physical store, and its preparation borrow restores the check.
  const refusedPaths = admittedDatabase
    ? []
    : listAgentDatabaseAdmissionRefusals({ env }).flatMap(
        ({ agentId }) => readAgentDatabaseAdmissionRefusal(agentId, { env })?.paths ?? [],
      );
  const matchesPath = createZavorthAgentDatabasePathMatcher();
  const candidatePath = (agentId: string, storePath: string, sessionKey: string) =>
    resolveZavorthAgentSqlitePath(
      toDatabaseOptions(resolveSqliteReadScope({ agentId, storePath, sessionKey, env })),
    );
  const ownsPath = (agentId: string, storePath: string, sessionKey: string) => {
    if (admittedPath === undefined && refusedPaths.length === 0) {
      return true;
    }
    const pathname = candidatePath(agentId, storePath, sessionKey);
    return admittedPath === undefined
      ? !refusedPaths.some((refusedPath) => matchesPath(pathname, refusedPath))
      : matchesPath(pathname, admittedPath);
  };
  for (const row of result.rows) {
    const identities = legacyAcpSessionKeyCandidates(row.session_key, candidateAgentIds);
    const candidates: Array<{
      owner: ReturnType<typeof resolveSessionStorePathForAcp>;
      ownerRecorded: boolean;
      local: boolean;
    }> = [];
    for (const identity of identities) {
      let owner: ReturnType<typeof resolveSessionStorePathForAcp>;
      try {
        owner = resolveSessionStorePathForAcp({
          cfg,
          env,
          sessionKey: identity.storeSessionKey,
          agentId: identity.agentId,
        });
      } catch (error) {
        if (!(error instanceof AgentSelectionRequiredError)) {
          throw error;
        }
        const storePath = resolveSessionStorePathCore(cfg.session?.store, {
          agentId: identity.agentId,
          env,
        });
        if (identity.ownerRecorded && ownsPath(identity.agentId, storePath, "")) {
          migrationRequired(`unresolved shared ACP owner ${JSON.stringify(row.session_key)}`);
        }
        continue;
      }
      candidates.push({
        owner,
        ownerRecorded: identity.ownerRecorded,
        local: ownsPath(owner.agentId, owner.storePath, owner.storeSessionKey),
      });
    }
    for (const candidate of candidates) {
      if (!candidate.local) {
        continue;
      }
      if (
        candidate.ownerRecorded &&
        buildAcpDatabaseSessionKey(candidate.owner.storeSessionKey, candidate.owner.agentId) ===
          row.session_key
      ) {
        continue;
      }
      // Doctor retains unbound historical rows. Only a current binding needs
      // migration; runtime never consumes these noncanonical rows directly.
      const { owner } = candidate;
      await withSessionEntryReadOnlyInWorker(
        {
          agentId: owner.agentId,
          storePath: owner.storePath,
          env,
          sessionKey: owner.storeSessionKey,
        },
        () => assertCurrent?.(),
        async (read) => {
          if (!read.ok) {
            migrationRequired(`unreadable ACP candidate store ${JSON.stringify(owner.storePath)}`);
          }
          if (read.value && acpSessionRowMatchesEntry(row, read.value)) {
            migrationRequired(`historical ACP key ${JSON.stringify(row.session_key)}`);
          }
        },
      );
      assertCurrent?.();
    }
  }
  if (!matchesPath.isCurrent()) {
    throw new Error("ACP session store ownership changed during startup; retry admission.");
  }
}

/** Refuse the startup scan's finding after legacy repair and canonical admission. */
export function assertEmbeddedAcpMetadataMigratedForStartup(
  options: ZavorthAgentDatabaseOptions,
  sessionKey: string | undefined,
): void {
  if (sessionKey !== undefined) {
    migrationRequired(
      `agent ${JSON.stringify(options.agentId)} session ${JSON.stringify(sessionKey)}`,
    );
  }
}
