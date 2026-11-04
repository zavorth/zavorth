import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import type { ILlmProvider } from '../domain/providers/domain/ports/ILanguageModelProvider.js';
import { DesignGenerateTool } from '../domain/ecosystem/tools/DesignGenerateTool.js';
import { DesignCommentTool } from '../domain/ecosystem/tools/DesignCommentTool.js';
import { DesignTweakTool } from '../domain/ecosystem/tools/DesignTweakTool.js';
import { DesignDirectEditTool } from '../domain/ecosystem/tools/DesignDirectEditTool.js';
import { DesignCritiqueTool } from '../domain/ecosystem/tools/DesignCritiqueTool.js';
import { DesignShareTool } from '../domain/ecosystem/tools/DesignShareTool.js';
import { DesignPreviewTool } from '../domain/ecosystem/tools/DesignPreviewTool.js';
import { DesignTokenTool } from '../domain/ecosystem/tools/DesignTokenTool.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';

export function registerDesignTools(toolRegistry: ToolRegistry): void {
  const studioLlmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
  const studioLlmProvider: ILlmProvider = {
    name: 'zavorth-studio-llm-runtime',
    chat: (messages, tools, options) => {
      return studioLlmRuntime.chat(messages, tools, {
        modelName: options?.modelName,
        temperature: options?.temperature,
        maxTokens: options?.maxTokens,
        signal: options?.signal,
      });
    },
  };

  toolRegistry.register(new DesignGenerateTool({ llmProvider: studioLlmProvider }));
  toolRegistry.register(new DesignCommentTool({ llmProvider: studioLlmProvider }));
  toolRegistry.register(new DesignTweakTool());
  toolRegistry.register(new DesignDirectEditTool());
  toolRegistry.register(new DesignCritiqueTool());
  toolRegistry.register(new DesignShareTool());
  toolRegistry.register(new DesignPreviewTool());
  toolRegistry.register(new DesignTokenTool());
}
