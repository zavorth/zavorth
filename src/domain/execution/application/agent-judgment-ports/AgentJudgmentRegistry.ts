import type { AgentJudgmentPort } from './AgentJudgmentPort.js';

/** Registry-first binding so bootstrap or tests can install their own judgment port. */
export class AgentJudgmentRegistry {
  private static instance: AgentJudgmentRegistry | null = null;
  private port: AgentJudgmentPort | null = null;

  public static getInstance(): AgentJudgmentRegistry {
    if (!AgentJudgmentRegistry.instance) {
      AgentJudgmentRegistry.instance = new AgentJudgmentRegistry();
    }
    return AgentJudgmentRegistry.instance;
  }

  public register(port: AgentJudgmentPort): void {
    this.port = port;
  }

  public resolveOrNull(): AgentJudgmentPort | null {
    return this.port;
  }
}
