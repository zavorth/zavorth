import { isDeepStrictEqual } from "node:util";
import { isSqliteLockError } from "../../infra/sqlite-error-diagnostics.js";
import { createSqliteWorkerWriteAdmission } from "../../infra/sqlite-worker-store.js";
import { captureZavorthStateWorkerContext } from "../../state/zavorth-state-worker-context.js";
import { runZavorthStateWorkerOperation } from "../../state/zavorth-state-worker-store.js";
import { assertPersonalAuthProfileRuntime } from "./runtime-scope.js";
import type { AuthProfileStore } from "./types.js";
import type { PersonalAuthProfileUsageReduction } from "./usage-reduction.js";

/** Bind the physical owner before probing or yielding to its writer queue. */
export function preparePersonalAuthProfileUsage(store: AuthProfileStore, profileId: string) {
  assertPersonalAuthProfileRuntime();
  const context = captureZavorthStateWorkerContext();
  const assertCurrent = () => {
    context.admission.assertCurrent();
    context.maintenanceScope?.assertAdmission();
    assertPersonalAuthProfileRuntime();
  };
  return {
    record(reduction: PersonalAuthProfileUsageReduction) {
      return runZavorthStateWorkerOperation(
        context,
        async (scope) => {
          const result = await scope.execute({
            type: "authProfiles.personalUsage",
            input: { profileId, reduction },
          });
          if (result && isDeepStrictEqual(store.profiles[profileId], reduction.expectedProfile)) {
            store.usageStats = { ...store.usageStats, [profileId]: result };
          }
          return result;
        },
        {
          assertCurrent,
          createAdmission: createSqliteWorkerWriteAdmission(assertCurrent, [
            context.admission.databasePath,
          ]),
        },
      ).catch((error: unknown) => {
        if (isSqliteLockError(error)) {
          return null;
        }
        throw error;
      });
    },
  };
}
