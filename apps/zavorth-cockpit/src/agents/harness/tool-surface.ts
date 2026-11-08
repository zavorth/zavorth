/** Whether a plugin harness constructs Zavorth tools inside its runtime. */
export function agentHarnessBuildsZavorthTools(harnessId: string): boolean {
  return harnessId === "codex" || harnessId === "copilot";
}

export function agentHarnessExposesZavorthTools(harnessId: string): boolean {
  return harnessId === "zavorth" || agentHarnessBuildsZavorthTools(harnessId);
}
