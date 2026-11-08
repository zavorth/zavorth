import {
  executeExistingZavorthStateRead,
  withArtifactPreservingStateReads,
} from "../state/zavorth-state-db-readonly.js";
import type { ZavorthStateWorkerContext } from "../state/zavorth-state-worker-context.types.js";
import { runZavorthStateWorkerOperation } from "../state/zavorth-state-worker-store.js";
import { createSqliteWorkerWriteAdmission } from "./sqlite-worker-store.js";
import type { UpdateRunLedgerOptions } from "./update-run-codec.js";
import type { InterruptedUpdateSettlement } from "./update-run-interruption-contract.js";

export async function readInterruptedUpdateCandidateAsync(
  options: UpdateRunLedgerOptions,
  context?: ZavorthStateWorkerContext,
) {
  const reply = await withArtifactPreservingStateReads(() =>
    executeExistingZavorthStateRead(
      options,
      { type: "updateRuns.interruptedCandidate" },
      { context, preferIndependentWarmRead: true },
    ),
  );
  if (!reply) {
    return undefined;
  }
  return reply.run;
}

export function persistInterruptedUpdateObservationAsync(
  context: ZavorthStateWorkerContext,
  input: InterruptedUpdateSettlement,
  signal?: AbortSignal,
) {
  const assertCurrent = () => {
    context.admission.assertCurrent();
    signal?.throwIfAborted();
  };
  return runZavorthStateWorkerOperation(
    context,
    (scope) => scope.execute({ type: "updateRuns.reconcileInterrupted", input }),
    {
      existingOnly: true,
      assertCurrent,
      createAdmission: createSqliteWorkerWriteAdmission(assertCurrent, [
        context.admission.databasePath,
      ]),
    },
  );
}
