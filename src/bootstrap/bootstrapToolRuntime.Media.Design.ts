import type { ToolRegistry } from '../tools/ToolRegistry.js';
import type { ILlmProvider } from '../providers/ILlmProvider.js';
import { DesignGenerateTool } from '../tools/DesignGenerateTool.js';
import { DesignCommentTool } from '../tools/DesignCommentTool.js';
import { DesignTweakTool } from '../tools/DesignTweakTool.js';
import { DesignDirectEditTool } from '../tools/DesignDirectEditTool.js';
import { DesignCritiqueTool } from '../tools/DesignCritiqueTool.js';
import { DesignShareTool } from '../tools/DesignShareTool.js';
import { DesignPreviewTool } from '../tools/DesignPreviewTool.js';
import { DesignTokenTool } from '../tools/DesignTokenTool.js';
import { StudioProposalTool } from '../domain/ecosystem/tools/StudioProposalTool.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';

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
  toolRegistry.register(new StudioProposalTool());
}
