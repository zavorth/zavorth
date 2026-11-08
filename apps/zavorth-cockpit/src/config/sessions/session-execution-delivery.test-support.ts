import type {
  AgentDatabaseExecutionScope,
  ZavorthAgentDatabaseExecution,
} from "../../state/zavorth-agent-execution-contract.js";

type ExecutionModule = typeof import("../../state/zavorth-agent-execution.js");

/** Keep native execution real while each fixture owns its delivery hooks. */
export function decorateSessionExecutionCaptures(
  actual: ExecutionModule,
  decorateWorker: (worker: AgentDatabaseExecutionScope) => AgentDatabaseExecutionScope,
  release?: (owner: ZavorthAgentDatabaseExecution) => Promise<void>,
): Pick<
  ExecutionModule,
  "captureZavorthAgentDatabaseExecution" | "captureZavorthAgentDatabasePreparationExecution"
> {
  const decorate = (owner: ZavorthAgentDatabaseExecution): ZavorthAgentDatabaseExecution => ({
    ...owner,
    get fileIdentity() {
      return owner.fileIdentity;
    },
    runExisting: (source, operation, options) =>
      owner.runExisting(source, (worker) => operation(decorateWorker(worker)), options),
    ...(release ? { release: () => release(owner) } : {}),
  });
  return {
    captureZavorthAgentDatabaseExecution: (
      ...args: Parameters<typeof actual.captureZavorthAgentDatabaseExecution>
    ) => decorate(actual.captureZavorthAgentDatabaseExecution(...args)),
    captureZavorthAgentDatabasePreparationExecution: (
      ...args: Parameters<typeof actual.captureZavorthAgentDatabasePreparationExecution>
    ) => decorate(actual.captureZavorthAgentDatabasePreparationExecution(...args)),
  };
}
