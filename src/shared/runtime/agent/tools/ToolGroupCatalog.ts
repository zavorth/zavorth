import type { UniversalToolRiskLevel } from '../../../../domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import {
  globalCommandRegistry,
  initializeBuiltinCommands,
} from '../../../../domain/execution/infrastructure/commands/index.js';
import { CommandToToolAdapter } from '../../../../domain/execution/infrastructure/commands/CommandToToolAdapter.js';

export type RuntimeAgentToolGroup =
  | 'workspace'
  | 'memory'
  | 'network'
  | 'local_control'
  | 'selfmod'
  | 'general';

export type ToolGroupCatalogEntry = {
  id: string;
  group: RuntimeAgentToolGroup;
  risk: UniversalToolRiskLevel;
  requiresApproval: boolean;
  description: string;
  policyTags: string[];
};

const TOOL_GROUP_ENTRIES: ToolGroupCatalogEntry[] = [
  {
    id: 'agent_consensus_engine',
    group: 'general',
    risk: 'attention',
    requiresApproval: true,
    description: 'Multi-model consensus deliberation (fan-out reviewers + synthesizer) via LlmRuntimeService.',
    policyTags: [
      'capability:multi-model-consensus',
      'group:general',
      'risk:attention',
      'network',
      'approval-required',
    ],
  },
  {
    id: 'consensus_with_fallback',
    group: 'general',
    risk: 'attention',
    requiresApproval: true,
    description: 'Multi-model consensus with progressive per-reviewer fallback chain.',
    policyTags: [
      'capability:multi-model-consensus',
      'group:general',
      'risk:attention',
      'network',
      'approval-required',
    ],
  },
  {
    id: 'session_search',
    group: 'memory',
    risk: 'safe',
    requiresApproval: false,
    description: 'local session continuum search across prior turns (browse, discover, scroll) without provider calls.',
    policyTags: [
      'capability:session-continuum',
      'group:memory',
      'risk:safe',
      'local-only',
      'read-only',
    ],
  },
  {
    id: 'session_search_fts5',
    group: 'memory',
    risk: 'safe',
    requiresApproval: false,
    description: 'Alias for local full-text session search over the session continuum store.',
    policyTags: [
      'capability:session-continuum',
      'group:memory',
      'risk:safe',
      'local-only',
      'read-only',
      'alias:session_search',
    ],
  },
  {
    id: 'zavorth_session_search',
    group: 'memory',
    risk: 'safe',
    requiresApproval: false,
    description: 'Alias for local Zavorth session search over the shared continuum recall store.',
    policyTags: [
      'capability:session-continuum',
      'group:memory',
      'risk:safe',
      'local-only',
      'read-only',
      'alias:session_search',
    ],
  },
  {
    id: 'sessions.search',
    group: 'memory',
    risk: 'safe',
    requiresApproval: false,
    description: 'Alias for sessions.search over the session continuum store.',
    policyTags: [
      'capability:session-continuum',
      'group:memory',
      'risk:safe',
      'local-only',
      'read-only',
      'alias:session_search',
    ],
  },
  {
    id: 'codex_query',
    group: 'memory',
    risk: 'safe',
    requiresApproval: false,
    description: 'Query grounded sources, chunks, and citations from a MNEMOS Codex vault.',
    policyTags: [
      'capability:codex',
      'group:memory',
      'risk:safe',
      'local-only',
      'read-only',
    ],
  },
  {
    id: 'codex_ingest',
    group: 'memory',
    risk: 'attention',
    requiresApproval: false,
    description: 'Ingest raw documents, URLs, or notes into a MNEMOS Codex vault.',
    policyTags: [
      'capability:codex',
      'group:memory',
      'risk:attention',
      'local-only',
    ],
  },
  {
    id: 'codex_verify_claim',
    group: 'memory',
    risk: 'safe',
    requiresApproval: false,
    description: 'Verify factual assertions against active Codex sources using Natural Language Inference (NLI).',
    policyTags: [
      'capability:codex',
      'group:memory',
      'risk:safe',
      'local-only',
      'read-only',
    ],
  },
  {
    id: 'codex_synthesize_artifact',
    group: 'memory',
    risk: 'attention',
    requiresApproval: false,
    description: 'Synthesize high-order knowledge artifacts (reports, slides, mind maps, flashcards, quizzes) from a Codex.',
    policyTags: [
      'capability:codex',
      'group:memory',
      'risk:attention',
      'local-only',
    ],
  },
  {
    id: 'codex_render_audio',
    group: 'memory',
    risk: 'attention',
    requiresApproval: false,
    description: 'Generate dynamic multi-speaker conversational podcast audio overviews from a Codex.',
    policyTags: [
      'capability:codex',
      'group:memory',
      'risk:attention',
      'local-only',
    ],
  },
  {
    id: 'zavorth_action',
    group: 'general',
    risk: 'safe',
    requiresApproval: false,
    description: 'Action Harness routes lookup, preview, apply, and receipts for Zavorth actions; mutations remain blocked at the gateway until approval.',
    policyTags: [
      'capability:action-harness',
      'group:general',
      'risk:safe',
      'first-class-action',
      'preview-first',
    ],
  },
  {
    id: 'echo_hands',
    group: 'local_control',
    risk: 'danger',
    requiresApproval: true,
    description: 'Echo Hands controls local OS, browser or IoT actions and must go through approval/trust.',
    policyTags: [
      'capability:echo',
      'group:local_control',
      'risk:danger',
      'approval-required',
    ],
  },
  {
    id: 'watchmode.control',
    group: 'local_control',
    risk: 'danger',
    requiresApproval: true,
    description: 'Watch Mode/Computer Use controls visual UI and requires allowlisted policy, scope, and approval.',
    policyTags: [
      'capability:watch-mode',
      'capability:computer-use',
      'group:local_control',
      'risk:danger',
      'approval-required',
      'policy-allowlist-required',
      'visual-action',
    ],
  },
  {
    id: 'selfmod.preview',
    group: 'selfmod',
    risk: 'attention',
    requiresApproval: false,
    description: 'Selfmod preview generates an auditable proposal without applying changes.',
    policyTags: [
      'capability:selfmod',
      'group:selfmod',
      'risk:attention',
      'preview-first',
    ],
  },
  {
    id: 'selfmod.apply',
    group: 'selfmod',
    risk: 'danger',
    requiresApproval: true,
    description: 'Selfmod apply applies an existing preview and requires approval/trust.',
    policyTags: [
      'capability:selfmod',
      'group:selfmod',
      'risk:danger',
      'approval-required',
      'preview-required',
    ],
  },
  {
    id: 'selfmod.rollback',
    group: 'selfmod',
    risk: 'danger',
    requiresApproval: true,
    description: 'Selfmod rollback reverts an existing changeset and requires approval/trust.',
    policyTags: [
      'capability:selfmod',
      'group:selfmod',
      'risk:danger',
      'approval-required',
      'rollback',
    ],
  },
  {
    id: 'zavorth_design_generate',
    group: 'workspace',
    risk: 'safe',
    requiresApproval: false,
    description: 'Generates responsive UI prototypes, mobile screens, landing pages, web applications, and living frontend code artifacts for Zavorth Studio canvas from natural language design briefs.',
    policyTags: [
      'capability:studio-design',
      'group:workspace',
      'risk:safe',
      'design-canvas',
      'prototyping',
      'landing-page',
      'mobile-app',
      'ui-ux',
    ],
  },
  {
    id: 'zavorth_design_comment',
    group: 'workspace',
    risk: 'safe',
    requiresApproval: false,
    description: 'Captures contextual review comments and feedback tied to visual canvas elements.',
    policyTags: [
      'capability:studio-design',
      'group:workspace',
      'risk:safe',
      'design-canvas',
    ],
  },
  {
    id: 'zavorth_design_tweak',
    group: 'workspace',
    risk: 'safe',
    requiresApproval: false,
    description: 'Adjusts design tokens, css variables, and styling sliders in real time.',
    policyTags: [
      'capability:studio-design',
      'group:workspace',
      'risk:safe',
      'design-canvas',
    ],
  },
  {
    id: 'zavorth_design_direct_edit',
    group: 'workspace',
    risk: 'attention',
    requiresApproval: false,
    description: 'Applies surgical AST or text modifications directly to canvas code artifacts.',
    policyTags: [
      'capability:studio-design',
      'group:workspace',
      'risk:attention',
      'design-canvas',
      'filesystem',
    ],
  },
  {
    id: 'zavorth_design_critique',
    group: 'workspace',
    risk: 'safe',
    requiresApproval: false,
    description: 'Audits visual design artifact for accessibility, visual balance, responsive layout, and clean code hygiene.',
    policyTags: [
      'capability:studio-design',
      'group:workspace',
      'risk:safe',
      'design-canvas',
      'audit',
    ],
  },
  {
    id: 'zavorth_design_share',
    group: 'network',
    risk: 'attention',
    requiresApproval: false,
    description: 'Generates revocable read-only preview share links with cryptographic signatures for canvas artifacts.',
    policyTags: [
      'capability:studio-design',
      'group:network',
      'risk:attention',
      'design-canvas',
      'share-link',
    ],
  },
  {
    id: 'zavorth_design_preview',
    group: 'workspace',
    risk: 'safe',
    requiresApproval: false,
    description: 'Dispatches interactive design preview, device screenshot, and ephemeral link to channel surface.',
    policyTags: [
      'capability:studio-design',
      'group:workspace',
      'risk:safe',
      'design-canvas',
      'surface-preview',
    ],
  },
  {
    id: 'zavorth_design_tokens',
    group: 'workspace',
    risk: 'safe',
    requiresApproval: false,
    description: 'Extracts and harmonizes design tokens, typography, and color scales from canvas artifacts.',
    policyTags: [
      'capability:studio-design',
      'group:workspace',
      'risk:safe',
      'design-canvas',
      'tokens',
    ],
  },
  {
    id: 'zavorth_web_capture',
    group: 'network',
    risk: 'safe',
    requiresApproval: false,
    description: 'Safely inspects external web page styling, taking layout screenshot and extracting concise design tokens under 300 tokens with strict SSRF filtering and resource blocking.',
    policyTags: [
      'capability:studio-design',
      'group:network',
      'risk:safe',
      'design-canvas',
      'web-capture',
      'tokens',
    ],
  },
  {
    id: 'zavorth_sandbox_serve',
    group: 'local_control',
    risk: 'danger',
    requiresApproval: true,
    description: 'Starts, inspects, stops, or lists long-lived sandboxed application servers for Zavorth Studio with strict 127.0.0.1 binding, port allowlists, approval gating, and 30-min TTL.',
    policyTags: [
      'capability:sandbox-runtime',
      'group:local_control',
      'risk:danger',
      'approval-required',
      'sandbox',
      'network',
    ],
  },
];

function normalizeToolId(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export class ToolGroupCatalog {
  public async list(): Promise<ToolGroupCatalogEntry[]> {
    await initializeBuiltinCommands();
    return this.listSync();
  }

  /**
   * Synchronous view of the same catalog. It exists because the agent run
   * pipeline (`AgentRunFactory.createRun` and everything it calls) is
   * synchronous by design, while command registration is an async boot step.
   *
   * Precondition: `initializeBuiltinCommands()` must already have run. The
   * tool runtime bootstrap awaits it before any agent run is created, so the
   * synchronous pipeline sees the same catalog `list()` returns. Callers that
   * cannot guarantee the precondition must use `list()` and await it.
   */
  public listSync(): ToolGroupCatalogEntry[] {
    const builtinEntries = TOOL_GROUP_ENTRIES.map((entry) => ({ ...entry, policyTags: [...entry.policyTags] }));
    const commandEntries = globalCommandRegistry
      .listAll()
      .map((cmd) => CommandToToolAdapter.toToolGroupCatalogEntry(cmd));

    const merged = new Map<string, ToolGroupCatalogEntry>();
    for (const entry of builtinEntries) {
      merged.set(normalizeToolId(entry.id), entry);
    }
    for (const entry of commandEntries) {
      if (!merged.has(normalizeToolId(entry.id))) {
        merged.set(normalizeToolId(entry.id), entry);
      }
    }

    return Array.from(merged.values());
  }

  public async listByGroup(group: RuntimeAgentToolGroup): Promise<ToolGroupCatalogEntry[]> {
    const all = await this.list();
    return all.filter((entry) => entry.group === group);
  }

  public async get(toolId: string): Promise<ToolGroupCatalogEntry | null> {
    return this.getSync(toolId);
  }

  /**
   * Synchronous lookup over the same merged view `list()` returns. It exists
   * because every consumer of the catalog is synchronous — the tool resolver,
   * the exposure ranking, the CLI projection — while command registration is
   * an async boot step that has already run by then. Returning a Promise from
   * a function typed as sync is what made `resolveToolGroupCatalogEntry` hand
   * its callers a Promise that reads as an entry with every field undefined:
   * `group`, `risk` and `policyTags` all came back undefined, and the
   * `not.toBeNull()` guard passed because a Promise is not null.
   */
  public getSync(toolId: string): ToolGroupCatalogEntry | null {
    const normalized = normalizeToolId(toolId);
    if (!normalized) {
      return null;
    }
    return this.listSync().find((entry) => normalizeToolId(entry.id) === normalized) ?? null;
  }
}

const defaultToolGroupCatalog = new ToolGroupCatalog();

export function resolveToolGroupCatalogEntry(toolId: string): ToolGroupCatalogEntry | null {
  return defaultToolGroupCatalog.getSync(toolId);
}

