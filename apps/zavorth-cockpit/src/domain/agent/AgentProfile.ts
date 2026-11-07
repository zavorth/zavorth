export type AgentOperationalRole =
  | 'chief_architect'
  | 'systems_engineer'
  | 'frontend_craftsman'
  | 'memory_custodian'
  | 'governance_sentry'
  | 'autonomous_worker';

export type AgentOperationalStatus = 'idle' | 'executing' | 'awaiting_input' | 'paused' | 'offline';

export interface AgentCapabilityScope {
  readonly canExecuteShell: boolean;
  readonly canMutateFilesystem: boolean;
  readonly canAccessNetwork: boolean;
  readonly canSpawnSubagents: boolean;
}

export interface AgentProfile {
  readonly agentId: string;
  readonly name: string;
  readonly role: AgentOperationalRole;
  readonly status: AgentOperationalStatus;
  readonly assignedModelId: string;
  readonly currentTaskId?: string;
  readonly uptimeSeconds: number;
  readonly capabilities: AgentCapabilityScope;
  readonly systemPromptSummary: string;
}
