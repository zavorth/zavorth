import type { ToolRegistry } from '../tools/ToolRegistry.js';
import type { ILlmProvider } from '../providers/ILlmProvider.js';
import { ReflectHarnessTool } from '../domain/agent-control/tools/ReflectHarnessTool.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';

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

  toolRegistry.register(new ReflectHarnessTool({ provider }), undefined);
}
