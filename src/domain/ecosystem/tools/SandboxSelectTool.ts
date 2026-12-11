import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import {
  getSandboxMoldSelectionService,
  type SandboxMoldSelectionService,
} from '../selection/SandboxMoldSelectionService.js';
import type { SandboxMoldLanguage } from '../selection/SandboxMoldCatalog.js';

/**
 * SandboxSelectTool (P8/S8 — LLM-decide-o-sandbox).
 *
 * The agent-facing surface of the mold selection: list the declarative
 * catalog (honest capabilities + live availability + hints), then CHOOSE a
 * mold. The choice is validated by the SelectionPlane/GrantKernel gates
 * inside the service — a choice is a candidate, never an order. Subagents
 * ride the same request path — every caller resolving a sandbox goes through
 * the same catalog, gates and preparer.
 */
export class SandboxSelectTool extends BaseTool {
  public readonly name = 'sandbox_select';
  public readonly description =
    'Lists the declarative sandbox mold catalog and validates the LLM-chosen mold for a code execution. '
    + 'action=list returns every mold with HONEST capabilities, live availability and a hint about when to '
    + 'choose it; action=select validates the choice through the SelectionPlane constraint gate and the '
    + 'GrantKernel grant gate, then reports the prepared sandbox (ready, or the precise gap with the '
    + 'governed provisioning fix).';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'sandbox-selection',
      requiredTrustLevel: 'read_only',
      tags: ['sandbox', 'selection', 'governance'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'select'],
        description: 'list shows the catalog; select validates the chosen mold for the run.',
      },
      mold: {
        type: 'string',
        description: 'Mold capability id for action=select (e.g. "sandbox.docker"). Required for select.',
      },
      language: {
        type: 'string',
        enum: ['javascript', 'python', 'shell', 'wasm'],
        description: 'The language the execution will run (select validates it against the mold capabilities).',
      },
      needs_network: {
        type: 'boolean',
        description: 'Whether the execution needs network access (select eliminates no-network molds).',
      },
    },
    required: ['action'],
  };

  private readonly service: SandboxMoldSelectionService;

  constructor(service?: SandboxMoldSelectionService) {
    super();
    this.service = service ?? getSandboxMoldSelectionService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim();
    if (action === 'list') {
      return JSON.stringify({ molds: this.service.listMolds() }, null, 2);
    }
    if (action === 'select') {
      const mold = String(args.mold || '').trim();
      const language = String(args.language || '').trim() as SandboxMoldLanguage;
      if (!mold) {
        return JSON.stringify({ error: 'action=select requires the chosen "mold" id (run action=list first).' });
      }
      if (!language) {
        return JSON.stringify({ error: 'action=select requires the "language" the execution will run.' });
      }
      try {
        const prepared = this.service.select({
          moldId: mold,
          language,
          sessionTrustLevel: 'workspace_write',
          needsNetwork: args.needs_network === true,
        });
        return JSON.stringify({ selected: true, prepared }, null, 2);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return JSON.stringify({ selected: false, blockedBy: message }, null, 2);
      }
    }
    return JSON.stringify({ error: 'Action is invalid. Use "list" or "select".' });
  }
}
