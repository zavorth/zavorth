import { ExecutionGateway } from '../../../../execution/ExecutionGateway.js';
import { ExternalAgentGatewayExecutorAdapter } from '../executors/ExternalAgentGatewayExecutorAdapter.js';
import { resolveExternalAgentGateway } from '../executors/resolveExternalAgentGateway.js';
import { SwarmExecutor } from '../../../../execution/SwarmExecutor.js';
import { getRuntimeCompositionRoot } from '../../../../runtime/agent/RuntimeCompositionRoot.js';

export function createMultiAgentExecutionGateway(): ExecutionGateway {
  const gateway = new ExecutionGateway({ log: () => undefined } as never);
  const agentGateway = resolveExternalAgentGateway();
  if (agentGateway) {
    gateway.registerExecutor('codex', new ExternalAgentGatewayExecutorAdapter({ profileId: 'codex-cli', gateway: agentGateway, executorName: 'codex' }));
    gateway.registerExecutor('aistudio', new ExternalAgentGatewayExecutorAdapter({ profileId: 'ai-studio', gateway: agentGateway, executorName: 'aistudio' }));
  }
  gateway.registerExecutor('swarm', new SwarmExecutor(getRuntimeCompositionRoot('pipeline').getLlmRuntimeService()));
  return gateway;
}
