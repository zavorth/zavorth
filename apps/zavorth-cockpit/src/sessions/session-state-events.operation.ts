import { assertSessionEntriesCurrentAdmission } from "../config/sessions/session-entry-current-admission.js";
import type { SessionEntriesCurrentCheck } from "../config/sessions/session-entry-current.types.js";
import { createSqliteWorkerOperationAdmission } from "../infra/sqlite-worker-operation-admission.js";
import type { ZavorthStateDatabaseOptions } from "../state/zavorth-state-db.js";
import type { ZavorthStateWorkerContext } from "../state/zavorth-state-worker-context.types.js";
import { runZavorthStateWorkerOperation } from "../state/zavorth-state-worker-store.js";

export type SessionWatchOptions = Pick<ZavorthStateDatabaseOptions, "path" | "env"> & {
  now?: number;
  assertCurrent?: () => void;
  sessionEntriesCurrent?: SessionEntriesCurrentCheck;
};

export function runSessionWatchOperation<T>(
  context: ZavorthStateWorkerContext,
  operation: Parameters<typeof runZavorthStateWorkerOperation<T>>[1],
  assertCurrent: () => void,
  sessionEntriesCurrent?: SessionEntriesCurrentCheck,
): Promise<T> {
  return runZavorthStateWorkerOperation(context, operation, {
    assertCurrent,
    createAdmission: () => ({
      nativeLocations: [context.admission.databasePath],
      admission: createSqliteWorkerOperationAdmission((request, grant) => {
        if (
          request.stage !== "prepare" &&
          request.stage !== "transaction" &&
          request.stage !== "commit"
        ) {
          throw new Error("Session watch operation requires worker admission");
        }
        context.admission.assertCurrent();
        assertSessionEntriesCurrentAdmission(request, sessionEntriesCurrent);
        assertCurrent();
        grant();
      }),
    }),
  });
}
