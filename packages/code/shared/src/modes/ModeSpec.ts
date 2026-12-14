/**
 * ModeSpec — the declarative contract of a mode (PLAN §8).
 *
 * A ModeSpec is data, never code (§5.2). Everything the runtime needs to run a
 * mode — mission, workflow, capabilities, security, handoff — is declared here
 * and validated fail-closed. Unknown fields are rejected in strict mode so a
 * typo can never silently disable a safety property.
 */
import { z } from 'zod';

export const MODE_SPEC_SCHEMA_VERSION = '1.0';

/** Reserved error codes for the mode system (NAMING §4). */
export const ModeErrorCode = {
  InvalidSpec: 'INVALID_SPEC',
  ModeIdConflict: 'MODE_ID_CONFLICT',
  ModeNotFound: 'MODE_NOT_FOUND',
  ModeDisabled: 'MODE_DISABLED',
  CapabilityMissing: 'CAPABILITY_MISSING',
  ToolNotFound: 'TOOL_NOT_FOUND',
  HandoffCycle: 'HANDOFF_CYCLE',
  UnsafeSpec: 'UNSAFE_SPEC',
  PromptTooLarge: 'PROMPT_TOO_LARGE',
  PermissionCeiling: 'PERMISSION_CEILING',
  VersionConflict: 'VERSION_CONFLICT',
  TransitionNotAllowed: 'TRANSITION_NOT_ALLOWED',
  ApprovalRequired: 'APPROVAL_REQUIRED',
  ApprovalTimeout: 'APPROVAL_TIMEOUT',
  PendingAtTurnBoundary: 'PENDING_AT_TURN_BOUNDARY',
  RegistryUnavailable: 'REGISTRY_UNAVAILABLE',
} as const;
export type ModeErrorCode = (typeof ModeErrorCode)[keyof typeof ModeErrorCode];

/** A validation failure carrying its reserved code and a human explanation. */
export class ModeSpecError extends Error {
  readonly code: ModeErrorCode;
  readonly field?: string;

  constructor(code: ModeErrorCode, message: string, field?: string) {
    super(`${code}: ${message}`);
    this.name = 'ModeSpecError';
    this.code = code;
    this.field = field;
  }
}

export const modeSourceSchema = z.enum(['core', 'user', 'workspace']);
export const modeStatusSchema = z.enum(['draft', 'active', 'disabled', 'archived']);
export const workflowKindSchema = z.enum(['plan', 'implement', 'review', 'orchestrate']);
export const modelRoleSchema = z.enum(['reasoning', 'coding', 'fast', 'utility']);
export const approvalPolicySchema = z.enum(['never', 'ask', 'risk-based', 'always']);
export const securityTierNameSchema = z.enum(['read-only', 'workspace', 'execute', 'privileged']);

const capabilitiesSchema = z
  .object({
    allow: z.array(z.string().min(1)).min(1),
    deny: z.array(z.string().min(1)).default([]),
  })
  .strict();

const toolsSchema = z
  .object({
    allow: z.array(z.string().min(1)).default([]),
    deny: z.array(z.string().min(1)).default([]),
    ask: z.array(z.string().min(1)).default([]),
  })
  .strict();

export const modeSpecSchema = z
  .object({
    schemaVersion: z.literal(MODE_SPEC_SCHEMA_VERSION),
    id: z.string().min(1),
    name: z.string().min(1).max(80),
    description: z.string().min(1).max(400),
    source: modeSourceSchema,
    extends: z.string().min(1).optional(),
    version: z.number().int().positive(),
    status: modeStatusSchema,
    mission: z
      .object({
        summary: z.string().min(1).max(300),
        systemPrompt: z.string().min(1),
        responseStyle: z.string().max(300).optional(),
        maxPromptTokens: z.number().int().positive().max(8192).optional(),
      })
      .strict(),
    workflow: z
      .object({
        kind: workflowKindSchema,
        planFirst: z.boolean().optional(),
        requireEvidence: z.boolean().optional(),
        allowDelegation: z.boolean().optional(),
      })
      .strict(),
    capabilities: capabilitiesSchema,
    tools: toolsSchema.optional(),
    context: z
      .object({
        skills: z.array(z.string().min(1)).default([]),
        memory: z.enum(['none', 'session', 'project']).optional(),
        docs: z.array(z.string().min(1)).default([]),
        maxContextTokens: z.number().int().positive().max(100_000).optional(),
      })
      .strict()
      .optional(),
    model: z
      .object({
        role: modelRoleSchema,
        temperature: z.number().min(0).max(2).optional(),
      })
      .strict()
      .optional(),
    security: z
      .object({
        requestedTier: securityTierNameSchema,
        ceiling: securityTierNameSchema,
        network: z.boolean(),
        networkRead: z.boolean().optional(),
        networkEgress: z.boolean().optional(),
        approval: approvalPolicySchema,
      })
      .strict(),
    handoff: z
      .object({
        allowedTargets: z.array(z.string().min(1)),
        auto: z.boolean().default(false),
        requiresApproval: z.boolean().default(true),
      })
      .strict(),
    ui: z
      .object({
        label: z.string().min(1).max(80),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        icon: z.string().min(1).max(40),
        shortHint: z.string().max(120).optional(),
      })
      .strict()
      .optional(),
    evals: z
      .array(
        z
          .object({
            name: z.string().min(1).max(120),
            prompt: z.string().min(1),
            expect: z.string().min(1),
          })
          .strict(),
      )
      .optional(),
    metadata: z
      .object({
        author: z.string().max(120).optional(),
        createdAt: z.string().optional(),
        tags: z.array(z.string().min(1).max(40)).default([]),
      })
      .strict()
      .optional(),
  })
  .strict();

export type ModeSpec = z.infer<typeof modeSpecSchema>;
export type ModeSpecInput = z.input<typeof modeSpecSchema>;
export type ModeCapabilities = z.infer<typeof capabilitiesSchema>;
export type ModeTools = z.infer<typeof toolsSchema>;

/** Estimated prompt-token cost (≈4 chars/token) against the spec's own budget. */
export function estimatedPromptTokens(spec: ModeSpec): number {
  return Math.ceil(spec.mission.systemPrompt.length / 4);
}

/** Global hard cap for any mode prompt, regardless of the declared budget. */
export const HARD_PROMPT_TOKEN_LIMIT = 4000;
