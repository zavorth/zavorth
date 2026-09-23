import type { Persona } from './PersonaContract.js';

export interface PersonaTaskRunnerInput {
  persona: Persona;
  prompt: string;
  sessionId?: string | null;
  /**
   * Optional per-subagent provider/model pin (plan Phase 8: a subagent may
   * run on a different provider than the parent). Absent means the canonical
   * late-bound default — never a hardcoded vendor.
   */
  providerName?: string | null;
  modelName?: string | null;
}

export interface PersonaTaskRunnerResult {
  ok: boolean;
  output: string;
  error?: string | null;
}

export interface RetrySubagentTaskOptions {
  maxRetries?: number;
  delayMs?: number;
}

export interface PersonaTaskRunner {
  runPersonaTask(input: PersonaTaskRunnerInput): Promise<PersonaTaskRunnerResult>;
  retrySubagentTask?(
    taskId: string,
    input: PersonaTaskRunnerInput,
    options?: RetrySubagentTaskOptions,
  ): Promise<PersonaTaskRunnerResult>;
}
