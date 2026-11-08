import {
  buildAcpDatabaseSessionKey,
  readPublishedAcpSessionRows,
} from "../acp/runtime/session-meta-keys.js";
import { rowToAcpSessionMeta } from "../acp/runtime/session-meta-readonly.js";
import { normalizeStoreSessionKey } from "../config/sessions/store-entry.js";
import { executeExistingZavorthStateRead } from "../state/zavorth-state-db-readonly.js";
import { resolveZavorthStateSqlitePath } from "../state/zavorth-state-db.paths.js";
import type { ZavorthStateReadResult } from "../state/zavorth-state-read.types.js";
import type { captureZavorthStateReadWorkerContext } from "../state/zavorth-state-worker-context.js";
import {
  identity,
  type RetainedSessionRowDatabaseFacts,
  type Row,
} from "./session-row-projection-record.js";

export function prepareSessionRowSharedFacts({
  rows,
  facts,
  env,
  shared,
}: {
  rows: readonly Row[];
  facts: ReadonlyMap<string, RetainedSessionRowDatabaseFacts>;
  env: NodeJS.ProcessEnv;
  shared: ReturnType<typeof captureZavorthStateReadWorkerContext>;
}) {
  const databasePath = resolveZavorthStateSqlitePath(env);
  const sharedRows = rows.flatMap((row) => {
    const prepared = facts.get(identity(row));
    if (!prepared) {
      return [];
    }
    if (!prepared.entry) {
      prepared.acpMeta = null;
    }
    if (prepared.acpMeta === undefined) {
      const published = readPublishedAcpSessionRows(databasePath, [
        {
          keys: [buildAcpDatabaseSessionKey(normalizeStoreSessionKey(row.key), row.agentId)],
          entry: prepared.entry,
        },
      ]);
      if (published) {
        prepared.acpMeta = published[0] ? rowToAcpSessionMeta(published[0]) : null;
      }
    }
    if (!prepared.entry?.repositoryWorkspaceId) {
      prepared.repositoryWorkspace = null;
    }
    return prepared.acpMeta !== undefined && prepared.repositoryWorkspace !== undefined
      ? []
      : [{ row, prepared }];
  });
  if (!sharedRows.length) {
    return undefined;
  }
  return {
    assertCurrent: () => shared.admission.assertCurrent(),
    reply: executeExistingZavorthStateRead(
      { env, path: databasePath },
      {
        type: "sessionRows.sharedFacts",
        entries: sharedRows.map(({ row, prepared }) => ({
          ...(prepared.acpMeta === undefined
            ? {
                acp: {
                  keys: [
                    buildAcpDatabaseSessionKey(normalizeStoreSessionKey(row.key), row.agentId),
                  ],
                  entry: {
                    sessionId: prepared.entry?.sessionId,
                    lifecycleRevision: prepared.entry?.lifecycleRevision,
                    sessionStartedAt: prepared.entry?.sessionStartedAt,
                  },
                },
              }
            : {}),
          ...(prepared.repositoryWorkspace === undefined && prepared.entry?.repositoryWorkspaceId
            ? {
                repositoryWorkspace: {
                  agentId: row.agentId,
                  sessionKey: row.key,
                  workspaceId: prepared.entry.repositoryWorkspaceId,
                },
              }
            : {}),
        })),
      },
      { context: shared },
    ),
    accept(
      reply: Extract<ZavorthStateReadResult, { type: "sessionRows.sharedFacts" }> | undefined,
    ) {
      for (const [index, { prepared }] of sharedRows.entries()) {
        const sharedFacts = reply?.rows[index];
        if (prepared.acpMeta === undefined) {
          prepared.acpMeta = sharedFacts?.acp ? rowToAcpSessionMeta(sharedFacts.acp) : null;
        }
        if (prepared.repositoryWorkspace === undefined) {
          prepared.repositoryWorkspace = sharedFacts?.repositoryWorkspace ?? null;
        }
      }
    },
  };
}
