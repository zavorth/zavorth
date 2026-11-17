/**
 * Specialized flows installer (deprecated - ADR-001 / ADR-004).
 * All specialized flows are now composed into AgentRunService.flows via typed instances.
 */
export function installAgentRunSpecializedFlows(): void {
  // All flows now wired via typed composition (this.flows.*).
}
