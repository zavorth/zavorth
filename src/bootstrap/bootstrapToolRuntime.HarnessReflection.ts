import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import type { ILlmProvider } from '../domain/providers/domain/ports/ILanguageModelProvider.js';
import { ReflectHarnessTool } from '../domain/agent-control/tools/ReflectHarnessTool.js';
import { PermissionHarnessApproval } from '../domain/agent-control/harness-reflection/infrastructure/PermissionHarnessApproval.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';

export function registerHarnessReflectionTools(toolRegistry: ToolRegistry): void {
  const runtime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
  const provider: ILlmProvider = {
    name: 'zavorth-harness-reflection-llm-runtime',
    chat: (messages, tools, options) => {
      return runtime.chat(messages, tools, {
        modelName: options?.modelName,
        temperature: options?.temperature,
        maxTokens: options?.maxTokens,
        signal: options?.signal,
      });
    },
  };

  const approvalPort = ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)
    ? createApprovalAdapter()
    : null;

  toolRegistry.register(
    new ReflectHarnessTool({
      provider,
      ...(approvalPort ? { approvalPort } : {}),
    }),
    undefined,
  );
}

function createApprovalAdapter(): PermissionHarnessApproval {
  const permissionService = ServiceRegistry.resolve(ServiceTokens.OperatorSurfacePermissionService);
  return new PermissionHarnessApproval({
    createRequest: async (input) => {
      const request = await permissionService.createRequest({
        executor: input.executor,
        kind: input.kind,
        scope: input.scope,
        reason: input.reason,
        requested_value: input.requestedValue,
      });
      return { permission_id: request.permission_id };
    },
    getRequest: async (permissionId: string) => {
      const request = await permissionService.getRequest(permissionId);
      if (!request) return undefined;
      return { status: request.status };
    },
    timeoutMs: 5 * 60 * 1000,
    pollIntervalMs: 2000,
  });
}
