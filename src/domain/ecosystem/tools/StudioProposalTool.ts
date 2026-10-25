import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { getCanvasStudioRuntimeService } from '../../../domain/surface/studio/CanvasStudioRuntimeService.js';

export class StudioProposalTool extends BaseTool {
  public readonly name = 'zavorth_studio_propose';
  public readonly description = 'Creates a reviewable, revision-bound proposal for the Zavorth Studio item provided in the active Studio context. This tool never applies changes; a user must review and decide the proposal.';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      capability: { type: 'string', description: 'One-time proposal capability supplied in the active Studio context.' },
      summary: { type: 'string', description: 'Short, user-facing summary of the proposed change.' },
      operations: {
        type: 'array',
        description: 'Format-owned operations. For artifact.design use artifact.mutation version 1 operations validated against the active ArtifactTree schema.',
        items: { type: 'object', description: 'A StudioProposalOperation with id, type, schemaVersion, target, and payload fields.' },
      },
    },
    required: ['capability', 'summary', 'operations'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const capability = typeof args.capability === 'string' ? args.capability.trim() : '';
    const summary = typeof args.summary === 'string' ? args.summary.trim() : '';
    const operations = Array.isArray(args.operations) ? args.operations : [];
    if (!capability || !summary || operations.length === 0) {
      throw new Error('zavorth_studio_propose requires a capability, summary, and at least one operation.');
    }
    const proposal = await getCanvasStudioRuntimeService().createAgentProposal(capability, summary, operations);
    return `Studio proposal ${proposal.id} was saved for review. The proposal has not been applied.`;
  }
}
