import { createSqliteWorkerWriteAdmission } from "../infra/sqlite-worker-store.js";
import type { StateSchemaPublicationBlocker } from "./zavorth-state-schema-publication.js";
import { captureZavorthStateWorkerContext } from "./zavorth-state-worker-context.js";
import { runZavorthStateWorkerOperation } from "./zavorth-state-worker-store.js";

/** Publish deferred schema metadata through the existing shared-state writer. */
export function reconcileZavorthStateSchemaPublicationAsync(
  options: { path?: string; env?: NodeJS.ProcessEnv; signal?: AbortSignal } = {},
): Promise<StateSchemaPublicationBlocker | undefined> {
  const context = captureZavorthStateWorkerContext(options);
  return runZavorthStateWorkerOperation(
    context,
    (scope) => scope.execute({ type: "database.publishSchema", input: undefined }),
    {
      existingOnly: true,
      signal: options.signal,
      createAdmission: createSqliteWorkerWriteAdmission(context.admission.assertCurrent, [
        context.admission.databasePath,
      ]),
    },
  );
}
