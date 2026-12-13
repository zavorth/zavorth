import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { DesignGenerateTool } from '../domain/ecosystem/tools/DesignGenerateTool.js';
import { DesignCommentTool } from '../domain/ecosystem/tools/DesignCommentTool.js';
import { DesignTweakTool } from '../domain/ecosystem/tools/DesignTweakTool.js';
import { DesignDirectEditTool } from '../domain/ecosystem/tools/DesignDirectEditTool.js';
import { DesignCritiqueTool } from '../domain/ecosystem/tools/DesignCritiqueTool.js';
import { DesignShareTool } from '../domain/ecosystem/tools/DesignShareTool.js';
import { DesignPreviewTool } from '../domain/ecosystem/tools/DesignPreviewTool.js';
import { DesignTokenTool } from '../domain/ecosystem/tools/DesignTokenTool.js';
import { StudioProposalTool } from '../domain/ecosystem/tools/StudioProposalTool.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { createStudioLlmProvider } from '../domain/surface/design/StudioDesignLlmProvider.js';

export function registerDesignTools(toolRegistry: ToolRegistry): void {
  const studioLlmProvider = createStudioLlmProvider(
    getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService(),
  );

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
