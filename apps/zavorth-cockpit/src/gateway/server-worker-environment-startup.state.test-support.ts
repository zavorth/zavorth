import {
  clearRuntimeConfigSnapshot,
  setRuntimeConfigSnapshot,
} from "../config/runtime-snapshot.js";
import { closeZavorthStateDatabaseByPathAsync } from "../state/zavorth-state-db.js";
import { resolveZavorthStateSqlitePath } from "../state/zavorth-state-db.paths.js";
import { withEnvAsync } from "../test-utils/env.js";

export async function withGatewayWorkerEnvironmentStartupState<T>(
  stateDir: string,
  run: () => Promise<T>,
): Promise<T> {
  const databasePath = resolveZavorthStateSqlitePath({ ZAVORTH_STATE_DIR: stateDir });
  return await withEnvAsync({ ZAVORTH_STATE_DIR: stateDir }, async () => {
    setRuntimeConfigSnapshot({});
    let result: T;
    try {
      result = await run();
    } catch (bodyError) {
      const [cleanup] = await Promise.allSettled([
        closeZavorthStateDatabaseByPathAsync(databasePath),
      ]);
      if (cleanup.status === "rejected") {
        throw new AggregateError(
          [bodyError, cleanup.reason],
          "Worker environment startup fixture and database cleanup failed",
          { cause: bodyError },
        );
      }
      throw bodyError;
    }
    await closeZavorthStateDatabaseByPathAsync(databasePath);
    return result;
  }).finally(clearRuntimeConfigSnapshot);
}
