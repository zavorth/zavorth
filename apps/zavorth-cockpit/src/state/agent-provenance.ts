import { executeSqliteQuerySync, getNodeSqliteKysely } from "../infra/kysely-sync.js";
import type { EngineConnection } from "../infra/sql-connection.js";
import { createSqliteWorkerWriteAdmission } from "../infra/sqlite-worker-store.js";
import { normalizeAgentId } from "../routing/session-key.js";
import {
  agentProvenancePublication,
  withAgentProvenancePublication,
} from "./agent-provenance-publication.js";
import type { AgentCreatedVia, AgentProvenance } from "./agent-provenance.types.js";
import { executeExistingZavorthStateRead } from "./zavorth-state-db-readonly.js";
import type { DB as ZavorthStateKyselyDatabase } from "./zavorth-state-db.generated.js";
import type { ZavorthStateDatabaseOptions } from "./zavorth-state-db.js";
import { captureZavorthStateWorkerContext } from "./zavorth-state-worker-context.js";

export type { AgentCreatedVia, AgentProvenance } from "./agent-provenance.types.js";

type AgentProvenanceDatabase = Pick<ZavorthStateKyselyDatabase, "agent_provenance">;
type AgentProvenanceOptions = ZavorthStateDatabaseOptions & { nowMs?: number };

export async function recordAgentProvenance(
  agentId: string,
  provenance: { createdVia: AgentCreatedVia; creatorAgentId?: string },
  options: AgentProvenanceOptions = {},
): Promise<void> {
  const context = captureZavorthStateWorkerContext({
    ...options,
    path: options.database?.path ?? options.path,
  });
  const input = {
    agentId: normalizeAgentId(agentId),
    createdVia: provenance.createdVia,
    creatorAgentId: provenance.creatorAgentId ? normalizeAgentId(provenance.creatorAgentId) : null,
    createdAtMs: options.nowMs ?? Date.now(),
  };
  const { runZavorthStateWorkerOperation } = await import("./zavorth-state-worker-store.js");
  await runZavorthStateWorkerOperation(
    context,
    (scope) => scope.execute({ type: "agentProvenance.record", input }),
    {
      createAdmission: withAgentProvenancePublication(
        createSqliteWorkerWriteAdmission(context.admission.assertCurrent, [
          context.admission.databasePath,
        ]),
        context,
      ),
    },
  );
}

type AgentProvenanceReadOptions = Pick<ZavorthStateDatabaseOptions, "env" | "path">;
const DISPLAY_PROVENANCE_BATCH_SIZE = 256;

/** Read provenance for the selected presentation roster in bounded worker batches. */
export async function readAgentProvenanceForDisplay(
  agentIds: readonly string[],
  options: AgentProvenanceReadOptions = {},
): Promise<AgentProvenance[]> {
  if (agentIds.length === 0) {
    return [];
  }
  const context = captureZavorthStateWorkerContext(options);
  const requestedIds = agentIds.map(normalizeAgentId);
  const records: AgentProvenance[] = [];
  // Canonical IDs are bounded; chunking keeps roster growth below broker input
  // admission limits while preserving caller order and the first read error.
  for (let offset = 0; offset < requestedIds.length; offset += DISPLAY_PROVENANCE_BATCH_SIZE) {
    const batch = await executeExistingZavorthStateRead(
      { path: context.admission.databasePath, env: context.environment },
      {
        type: "agentProvenance.readBatch",
        input: { agentIds: requestedIds.slice(offset, offset + DISPLAY_PROVENANCE_BATCH_SIZE) },
      },
      { context, current: true },
    );
    context.admission.assertCurrent();
    records.push(...(batch?.records ?? []));
  }
  return records;
}

export async function listAgentProvenance(
  options: AgentProvenanceReadOptions = {},
): Promise<AgentProvenance[]> {
  const context = captureZavorthStateWorkerContext(options);
  const reply = await executeExistingZavorthStateRead(
    { path: context.admission.databasePath, env: context.environment },
    { type: "agentProvenance.list", input: undefined },
    { context, current: true },
  );
  context.admission.assertCurrent();
  return reply?.records ?? [];
}

/** Delete one row inside the caller's authoritative state transaction. */
export function deleteAgentProvenanceForAgent(database: EngineConnection, agentId: string): void {
  const db = getNodeSqliteKysely<AgentProvenanceDatabase>(database);
  executeSqliteQuerySync(
    database,
    db.deleteFrom("agent_provenance").where("agent_id", "=", normalizeAgentId(agentId)),
  );
  agentProvenancePublication.stageDeletions(database, [normalizeAgentId(agentId)]);
}
