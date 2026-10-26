/**
 * SelfmodToolAdapter — executable native-tool surface for the selfmod command
 * service.
 *
 * The selfmod group existed only as policy metadata in
 * `runtime/agent/tools/ToolGroupCatalog.ts`; this adapter registers the three
 * real tools (`selfmod.preview`, `selfmod.apply`, `selfmod.rollback`) in the
 * ToolRegistry so the LLM can call them through the native tool loop.
 *
 * Security contract (fail-closed):
 * - `requestedBy` is resolved from the execution context only
 *   (`args.requestedBy` → `args.userId` → `metadata.requestedBy` /
 *   `metadata.userId` / `metadata.actorId`), never fabricated as an authority.
 * - `policyContext` is ALWAYS the literal empty object `{}`: a tool call is
 *   not a paper authority, so `ownerOrTrusted`/`buildMode` supplied through
 *   tool arguments are ignored and never forwarded to the service.
 * - `selfmod.apply` / `selfmod.rollback` are registered as dangerous tools
 *   that require confirmation; the approval itself is enforced upstream by
 *   ToolExecutor/security policy, not by this adapter.
 */

import { BaseTool } from '../../tools/BaseTool.js';
import type { ToolDefinition } from '../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import type { AgentToolSecurityDefinition } from '../../domain/security/AgentSecurityPolicyEngine.js';
import type { ToolRegistry } from '../../tools/ToolRegistry.js';
import type { SelfModificationCommandService } from '../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type {
  SelfModificationApplyResult,
  SelfModificationPreviewResult,
  SelfModificationRollbackResult,
} from '../../domain/governance/infrastructure/self-modification/SelfModificationCommandTypes.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from '../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';

/** Structural slice of the command service the adapter depends on. */
export type SelfmodCommandServiceLike = Pick<
  SelfModificationCommandService,
  'createPreview' | 'createGoalPreview' | 'applyPreview' | 'rollbackChangeSet'
>;

export interface SelfmodToolAdapterOptions {
  /**
   * Lazy provider for the (shared) command service. Called per tool
   * invocation but must return a shared instance — the adapter never
   * constructs a service of its own.
   */
  readonly commandService: () => SelfmodCommandServiceLike;
}

/** Typed argument error surfaced when the LLM omits/invalidates required args. */
export class SelfmodToolArgumentError extends Error {
  public readonly code = 'SELFMOD_TOOL_INVALID_ARGUMENTS';
  public readonly toolName: string;

  constructor(toolName: string, message: string) {
    super(message);
    this.name = 'SelfmodToolArgumentError';
    this.toolName = toolName;
  }
}

const DEFAULT_REQUESTED_BY = 'tool-call';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolves the requesting identity from the tool execution context.
 * Never returns an authority flag — only the display/audit identity that the
 * upstream surface injected (ToolExecutor passes it via args/metadata).
 */
export function resolveSelfmodRequestedBy(args: Record<string, unknown>): string {
  const metadata = isPlainObject(args.metadata) ? args.metadata : {};
  const candidates: unknown[] = [
    args.requestedBy,
    args.userId,
    metadata.requestedBy,
    metadata.userId,
    metadata.actorId,
  ];
  for (const candidate of candidates) {
    const value = readNonEmptyString(candidate);
    if (value) {
      return value;
    }
  }
  return DEFAULT_REQUESTED_BY;
}

function toPreviewRecord(result: SelfModificationPreviewResult): Record<string, unknown> {
  return {
    success: result.success,
    mode: result.mode,
    previewId: result.previewId ?? null,
    summary: result.summary,
    diffSummary: result.diffSummary ?? null,
    relativePath: result.relativePath ?? null,
    relativePaths: result.relativePaths ?? null,
    validationPlan: result.validationPlan ?? null,
    validationOutput: result.validationOutput ?? null,
    changeCount: result.changeCount ?? null,
    resourceImpact: result.resourceImpact ?? null,
    rollbackPlan: result.rollbackPlan ?? null,
  };
}

function toApplyRecord(result: SelfModificationApplyResult): Record<string, unknown> {
  return {
    success: result.success,
    mode: result.mode,
    previewId: result.previewId,
    changeId: result.changeId ?? null,
    summary: result.summary,
    diffSummary: result.diffSummary ?? null,
    changeCount: result.changeCount ?? null,
    promoteHint: result.promoteHint ?? null,
    receiptPath: result.receiptPath ?? null,
    validationReports: result.validationReports ?? null,
  };
}

function toRollbackRecord(result: SelfModificationRollbackResult): Record<string, unknown> {
  return {
    success: result.success,
    changeId: result.changeId,
    summary: result.summary,
    restoredFiles: result.restoredFiles,
  };
}

export class SelfmodPreviewTool extends BaseTool {
  public readonly name = 'selfmod.preview';
  public readonly description =
    'Creates a self-modification preview: a validated, auditable change proposal that is NOT applied. '
    + 'Pass filePath + instruction for a single-file preview, or goal for a goal-driven multi-file preview. '
    + 'Returns previewId, summary, diffSummary, relativePaths and validationPlan. '
    + 'Follow up with selfmod.apply(previewId) to apply it.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'self-modification',
      requiredTrustLevel: 'system_admin',
      tags: ['selfmod', 'preview'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      filePath: {
        type: 'string',
        description: 'Project-relative path of the file to modify (single-file preview).',
      },
      instruction: {
        type: 'string',
        description: 'Precise change instruction for the single-file preview.',
      },
      goal: {
        type: 'string',
        description: 'Objective for a goal-driven multi-file preview (used when filePath is absent).',
      },
    },
    required: [],
  };

  constructor(private readonly options: SelfmodToolAdapterOptions) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const filePath = readNonEmptyString(args.filePath);
    const instruction = readNonEmptyString(args.instruction);
    const goal = readNonEmptyString(args.goal);

    if (filePath && instruction) {
      // Fail-closed policy context: a tool call never carries paper authority.
      const result = await this.options
        .commandService()
        .createPreview(filePath, instruction, resolveSelfmodRequestedBy(args), {});
      return JSON.stringify(toPreviewRecord(result));
    }

    if (goal) {
      const result = await this.options
        .commandService()
        .createGoalPreview(goal, resolveSelfmodRequestedBy(args), {});
      return JSON.stringify(toPreviewRecord(result));
    }

    throw new SelfmodToolArgumentError(
      this.name,
      'selfmod.preview requires either "filePath" + "instruction" (single-file preview) or "goal" (goal preview).',
    );
  }
}

export class SelfmodApplyTool extends BaseTool {
  public readonly name = 'selfmod.apply';
  public readonly description =
    'Applies a previously created self-modification preview by previewId. Requires approval; '
    + 'the preview is revalidated before any file is written. Returns the changeId used for rollback.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'self-modification',
      requiredTrustLevel: 'system_admin',
      tags: ['selfmod', 'apply'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      previewId: {
        type: 'string',
        description: 'The previewId returned by selfmod.preview.',
      },
    },
    required: ['previewId'],
  };

  constructor(private readonly options: SelfmodToolAdapterOptions) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const previewId = readNonEmptyString(args.previewId);
    if (!previewId) {
      throw new SelfmodToolArgumentError(
        this.name,
        'selfmod.apply requires a non-empty "previewId" argument (obtained from selfmod.preview).',
      );
    }
    const result = await this.options
      .commandService()
      .applyPreview(previewId, resolveSelfmodRequestedBy(args));
    return JSON.stringify(toApplyRecord(result));
  }
}

export class SelfmodRollbackTool extends BaseTool {
  public readonly name = 'selfmod.rollback';
  public readonly description =
    'Rolls back an applied self-modification change set by changeId, restoring the previous '
    + 'file contents atomically. Requires approval.';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      changeId: {
        type: 'string',
        description: 'The changeId returned by selfmod.apply.',
      },
    },
    required: ['changeId'],
  };

  constructor(private readonly options: SelfmodToolAdapterOptions) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const changeId = readNonEmptyString(args.changeId);
    if (!changeId) {
      throw new SelfmodToolArgumentError(
        this.name,
        'selfmod.rollback requires a non-empty "changeId" argument (obtained from selfmod.apply).',
      );
    }
    const result = await this.options
      .commandService()
      .rollbackChangeSet(changeId, resolveSelfmodRequestedBy(args));
    return JSON.stringify(toRollbackRecord(result));
  }
}

/** Security definitions mirroring the selfmod group in ToolGroupCatalog. */
export const SELFMOD_PREVIEW_SECURITY_DEFINITION: AgentToolSecurityDefinition = {
  toolName: 'selfmod.preview',
  surface: 'native-tool',
  capabilities: ['filesystem'],
  defaultRisk: 'safe',
  requiresConfirmation: false,
  canExfiltrateData: false,
  description: 'Selfmod preview generates an auditable proposal without applying changes.',
  source: 'explicit',
};

export const SELFMOD_APPLY_SECURITY_DEFINITION: AgentToolSecurityDefinition = {
  toolName: 'selfmod.apply',
  surface: 'native-tool',
  capabilities: ['filesystem'],
  defaultRisk: 'dangerous',
  requiresConfirmation: true,
  canExfiltrateData: false,
  description: 'Selfmod apply applies an existing preview and requires approval/trust.',
  source: 'explicit',
};

export const SELFMOD_ROLLBACK_SECURITY_DEFINITION: AgentToolSecurityDefinition = {
  toolName: 'selfmod.rollback',
  surface: 'native-tool',
  capabilities: ['filesystem'],
  defaultRisk: 'dangerous',
  requiresConfirmation: true,
  canExfiltrateData: false,
  description: 'Selfmod rollback reverts an existing changeset and requires approval/trust.',
  source: 'explicit',
};

export type RegisteredSelfmodTools = {
  preview: SelfmodPreviewTool;
  apply: SelfmodApplyTool;
  rollback: SelfmodRollbackTool;
};

/**
 * Registers the three selfmod tools with explicit security definitions
 * (bootstrap calls `assertNoFallbackSecurityDefinitions`, so every
 * registration must be explicit).
 */
export function registerSelfmodTools(
  registry: Pick<ToolRegistry, 'register'>,
  options: SelfmodToolAdapterOptions,
): RegisteredSelfmodTools {
  const preview = new SelfmodPreviewTool(options);
  const apply = new SelfmodApplyTool(options);
  const rollback = new SelfmodRollbackTool(options);
  registry.register(preview, SELFMOD_PREVIEW_SECURITY_DEFINITION);
  registry.register(apply, SELFMOD_APPLY_SECURITY_DEFINITION);
  registry.register(rollback, SELFMOD_ROLLBACK_SECURITY_DEFINITION);
  return { preview, apply, rollback };
}
