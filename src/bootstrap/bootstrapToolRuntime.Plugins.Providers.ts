import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthToolAdapter } from '../tools/ZavorthToolAdapter.js';
import { ProviderNovitaTool } from '../services/plugins/ProviderNovitaTool.js';
import { ProviderReplicateTool } from '../services/plugins/ProviderReplicateTool.js';
import { ProviderHuggingFaceTool } from '../services/plugins/ProviderHuggingFaceTool.js';
import { ProviderAuthorTool } from '../domain/ecosystem/tool-runtime/tools/providers/ProviderAuthorTool.js';
import { ProviderAuthoringService } from '../domain/providers/infrastructure/authoring/ProviderAuthoringService.js';
import {
  bindProviderAuthoringApprovalListener,
  createProviderAuthoringApprovalPort,
} from '../shared/infrastructure/providers/ProviderAuthoringApprovalAdapter.js';
import { createProviderAuthoringBudgetPort } from '../shared/infrastructure/providers/ProviderAuthoringBudgetAdapter.js';

let approvalListenerBound = false;

export function registerPluginProviderTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ProviderNovitaTool());
  toolRegistry.register(new ProviderReplicateTool());
  toolRegistry.register(new ProviderHuggingFaceTool());
  // The authoring tool drafts and verifies a provider plugin; the publication
  // waits for an operator decision in the unified approval harness.
  toolRegistry.register(new ZavorthToolAdapter(new ProviderAuthorTool({
    authoringService: new ProviderAuthoringService({
      approval: createProviderAuthoringApprovalPort(),
      budget: createProviderAuthoringBudgetPort({ request: 'Author a provider plugin' }),
    }),
  })));

  // Chat-first lifecycle: an approval decision publishes the drafted provider.
  // The runtime is built more than once per process, so the listener is bound
  // once.
  if (!approvalListenerBound) {
    approvalListenerBound = true;
    bindProviderAuthoringApprovalListener();
  }
}
