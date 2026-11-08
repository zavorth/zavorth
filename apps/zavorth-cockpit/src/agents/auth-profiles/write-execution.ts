import { readDatabasePathIdentitySync } from "../../infra/sqlite-worker-identity.js";
import type { ZavorthAgentDatabaseOptions } from "../../state/zavorth-agent-db-contract.js";
import { toAgentExecutionConstraints } from "../../state/zavorth-agent-execution-scope.js";
import { captureZavorthAgentDatabaseExecution } from "../../state/zavorth-agent-execution.js";

/** Pin an existing inode before preparation yields; the executor owns first creation. */
export function captureAuthProfileWriteExecution(
  target: ZavorthAgentDatabaseOptions & { path: string },
) {
  const identity = readDatabasePathIdentitySync(target.path);
  return captureZavorthAgentDatabaseExecution(
    target,
    identity.key.startsWith("file:") ? toAgentExecutionConstraints(identity) : {},
  );
}
