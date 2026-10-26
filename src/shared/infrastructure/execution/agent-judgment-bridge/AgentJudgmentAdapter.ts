import type {
  AgentApprovalPostureInput,
  AgentApprovalPostureResult,
  AgentHallucinationFacts,
  AgentHallucinationResult,
  AgentJudgmentPort,
} from '../../../../domain/execution/application/agent-judgment-ports/AgentJudgmentPort.js';
import { AgentJudgmentRegistry } from '../../../../domain/execution/application/agent-judgment-ports/AgentJudgmentRegistry.js';
import { classifyHallucinationTurn } from '../../../../domain/domain/security/HallucinationTurnClassifier.js';
import { ApprovalPostureResolver } from '../../../../domain/governance/posture/ApprovalPostureResolver.js';

/** 1:1 adapter delegating to the real security and governance implementations. */
export class AgentJudgmentAdapter implements AgentJudgmentPort {
  public classifyHallucinationTurn(facts: AgentHallucinationFacts): AgentHallucinationResult {
    return classifyHallucinationTurn(facts);
  }

  public resolveApprovalPosture(input: AgentApprovalPostureInput): AgentApprovalPostureResult {
    return ApprovalPostureResolver.resolve(input);
  }
}

let defaultOps: AgentJudgmentAdapter | null = null;

/**
 * Register (once) and return the default judgment-bridge binding. Existing
 * registrations are never overwritten: a composition root or a test that
 * bound its own port keeps precedence.
 */
export function registerDefaultAgentJudgmentOps(): AgentJudgmentPort {
  if (!defaultOps) {
    defaultOps = new AgentJudgmentAdapter();
  }
  const registry = AgentJudgmentRegistry.getInstance();
  if (!registry.resolveOrNull()) {
    registry.register(defaultOps);
  }
  return defaultOps;
}
