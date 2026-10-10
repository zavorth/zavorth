import type { AgentJudgmentPort } from './AgentJudgmentPort.js';
import { AgentJudgmentRegistry } from './AgentJudgmentRegistry.js';

/**
 * Resolve the judgment port: registry-first so a composition root or test
 * binding keeps precedence, with a lazy default-bridge fallback so the flow
 * machinery works even without explicit bootstrap wiring.
 */
export function resolveAgentJudgmentOps(): AgentJudgmentPort {
  const existing = AgentJudgmentRegistry.getInstance().resolveOrNull();
  if (existing) {
    return existing;
  }
  const { registerDefaultAgentJudgmentOps } =
    require('../../../../shared/infrastructure/execution/agent-judgment-bridge/AgentJudgmentAdapter.js') as typeof import('../../../../shared/infrastructure/execution/agent-judgment-bridge/AgentJudgmentAdapter.js');
  return registerDefaultAgentJudgmentOps();
}
