/**
 * Subagent read-policy support.
 *
 * Shared Policy Broker evaluation for read-only subagent runtime operations
 * (list, read, summarize, board/config/device projections). Spawn and send
 * evaluate their own policy inline because their risk signals differ.
 */

import type { SecurityPolicyBrokerDecision } from '../../../../domain/security/SecurityPolicyBroker.js';
import type { SubagentRuntimeActionContext, ZavorthSubagentRuntimeCommandInput } from './SubagentRuntimeTypes.js';

export function decideSubagentReadPolicy(
  ctx: SubagentRuntimeActionContext,
  operation: string,
  target: string,
  input: ZavorthSubagentRuntimeCommandInput,
): SecurityPolicyBrokerDecision {
  return ctx.decidePolicy(
    {
      surface: 'skill',
      operation,
      target,
      profile: input.securityProfile || undefined,
      workspace: ctx.projectRoot,
      sourceTrust: 'trusted',
      risk: 'safe',
      reasons: ['Read-only subagent runtime operation evaluated by Policy Broker.'],
    },
    { now: ctx.now },
  );
}
