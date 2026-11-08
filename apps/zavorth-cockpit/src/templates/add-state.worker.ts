import { mergeWorkspaceSetupStateInDatabase } from "../agents/workspace-state-store.worker.js";
import type { ZavorthStateDatabase } from "../state/zavorth-state-db-contract.js";
import { assertZavorthStateLeasesWorkerOwnedInTransaction } from "../state/zavorth-state-lease-worker.js";
import type { WorkerWriteOperationContext } from "../state/worker-operation-registry.js";
import type { TemplateAddStateCommand } from "./add-state-worker-contract.js";

/** One finite Template Add state change runs entirely on the shared SQLite actor. */
export function executeTemplateAddStateCommand(
  command: TemplateAddStateCommand,
  { write, writeAdmitted }: WorkerWriteOperationContext,
) {
  const mergeSetupState = (database: ZavorthStateDatabase) =>
    mergeWorkspaceSetupStateInDatabase(
      database,
      command.input.workspaceDir,
      { bootstrapSeededAt: command.input.bootstrapSeededAt },
      command.input.nowMs,
    );
  const { leases } = command.input;
  if (leases) {
    return write((database) => {
      assertZavorthStateLeasesWorkerOwnedInTransaction(database.db, leases);
      const result = mergeSetupState(database);
      assertZavorthStateLeasesWorkerOwnedInTransaction(database.db, leases, "commit");
      return result;
    });
  }
  return writeAdmitted(mergeSetupState, { transactionEnvironment: "process" });
}
