import { z } from 'zod';

const IdentifierSchema = z.string().trim().min(1).max(512);
const TimestampSchema = z.string().datetime({ offset: true });

export const SecurityProfileSchema = z.enum(['personal', 'professional', 'enterprise']);

export const AuthenticationStrengthSchema = z.enum([
  'local-trusted-device',
  'managed-identity',
  'legacy-scoped-token',
  'system',
]);

export const AuthorizationSurfaceSchema = z.enum([
  'tool',
  'llm-egress',
  'web-fetch',
  'desktop-automation',
  'workspace',
  'mcp',
  'plugin',
  'skill',
  'provider',
  'local-write',
  'http',
  'websocket',
  'channel',
]);

export const AuthorizationEffectSchema = z.enum([
  'read',
  'write',
  'execute',
  'delete',
  'send',
  'configure',
]);

export const AuthorizationReasonCodeSchema = z.enum([
  'AUTHORIZED',
  'USER_CONFIRMATION_REQUIRED',
  'ADMIN_POLICY_REQUIRED',
  'POLICY_DENIED',
  'AUTHORITY_UNAVAILABLE',
  'INVALID_REQUEST',
]);

export const AuthorizationObligationSchema = z.enum([
  'redact_output',
  'require_user_confirmation',
  'require_admin_policy',
]);

export const ApprovalLeaseRiskClassSchema = z.enum([
  'safe',
  'low',
  'medium',
  'high',
  'critical',
  'unknown',
]);

export const AgentInputTrustSchema = z.enum([
  'trusted-system',
  'trusted-user',
  'trusted-runtime',
  'untrusted-content',
  'unknown',
]);

export const AgentToolCapabilitySchema = z.enum([
  'browser',
  'configuration',
  'credential',
  'credential_or_config',
  'desktop',
  'destructive',
  'audit',
  'encryption',
  'execution',
  'external-send',
  'filesystem',
  'local-observation',
  'mcp',
  'memory',
  'network',
  'plugin',
  'rag',
  'sandbox',
  'shell',
  'skill',
  'untrusted-input',
  'webhook',
  'unknown',
]);

const SecurityContextObjectSchema = z.object({
  provenance: z.literal('server-derived'),
  tenant: z.object({
    id: IdentifierSchema,
  }).strict(),
  principal: z.object({
    id: IdentifierSchema,
    kind: z.enum(['user', 'service', 'device', 'agent']),
  }).strict(),
  profile: SecurityProfileSchema,
  session: z.object({
    id: IdentifierSchema,
    scope: IdentifierSchema,
    channelId: IdentifierSchema.optional(),
    expiresAt: TimestampSchema,
  }).strict(),
  scopes: z.array(IdentifierSchema),
  authenticationStrength: AuthenticationStrengthSchema,
  resourceBinding: z.object({
    workspaceId: IdentifierSchema,
    ownerPrincipalId: IdentifierSchema,
    resourceId: IdentifierSchema.optional(),
  }).strict(),
  policyVersion: IdentifierSchema,
  revocationVersion: z.number().int().nonnegative(),
}).strict();

const AuthorizationResourceSchema = z.object({
  kind: IdentifierSchema,
  id: IdentifierSchema,
}).strict();

const AuthorizationToolSchema = z.object({
  name: IdentifierSchema,
  qualifiedName: IdentifierSchema,
  fingerprint: IdentifierSchema,
  riskClass: ApprovalLeaseRiskClassSchema,
  operation: IdentifierSchema,
  sourceTrust: AgentInputTrustSchema,
  requestedCapabilities: z.array(AgentToolCapabilitySchema).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
}).strict();

const AuthorizationRequestObjectSchema = z.object({
  surface: AuthorizationSurfaceSchema,
  context: SecurityContextObjectSchema,
  action: IdentifierSchema,
  resource: AuthorizationResourceSchema,
  effect: AuthorizationEffectSchema,
  tool: AuthorizationToolSchema.optional(),
}).strict().superRefine((request, context) => {
  if (request.surface === 'tool' && !request.tool) {
    context.addIssue({
      code: 'custom',
      path: ['tool'],
      message: 'Tool authorization requests require canonical tool lease data.',
    });
  }
  if (request.surface !== 'tool' && request.tool) {
    context.addIssue({
      code: 'custom',
      path: ['tool'],
      message: 'Canonical tool data is only valid for tool authorization requests.',
    });
  }
});

const BrokerReceiptObjectSchema = z.object({
  receiptId: IdentifierSchema,
  generatedAt: TimestampSchema,
  surface: AuthorizationSurfaceSchema,
  operation: IdentifierSchema,
  target: IdentifierSchema,
  action: z.enum([
    'allow',
    'allow_with_redaction',
    'require_user_confirmation',
    'require_admin_policy',
    'deny',
  ]),
  allowed: z.boolean(),
  rule: z.string(),
  reasons: z.array(z.string()),
  profile: z.object({
    id: SecurityProfileSchema,
    label: z.string(),
    source: z.string(),
  }).strict(),
  sourceTrust: z.string(),
  redaction: z.object({
    applied: z.boolean(),
    findingCount: z.number().int().nonnegative(),
  }).strict(),
  risk: z.string(),
  riskBlocked: z.boolean(),
  userConfirmationRequired: z.boolean(),
  adminPolicyRequired: z.boolean(),
}).strict();

const ApprovalReferenceSchema = z.object({
  leaseId: IdentifierSchema,
}).strict();

const AuthorizationDecisionObjectSchema = z.object({
  decision: z.enum(['allow', 'deny']),
  reasonCode: AuthorizationReasonCodeSchema,
  obligations: z.array(AuthorizationObligationSchema),
  approvalReference: ApprovalReferenceSchema.optional(),
  policyVersion: IdentifierSchema,
  expiresAt: TimestampSchema,
  brokerReceipt: BrokerReceiptObjectSchema.optional(),
}).strict();

const PublicCapabilityObjectSchema = z.object({
  capabilityId: IdentifierSchema,
  surface: z.enum(['http', 'websocket', 'channel', 'ipc']),
  target: IdentifierSchema,
  anonymous: z.literal(true),
}).strict();

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  const seen = new WeakSet<object>();
  const freeze = (current: object): void => {
    if (seen.has(current)) {
      return;
    }
    seen.add(current);
    for (const nested of Object.values(current as Record<string, unknown>)) {
      if (nested !== null && typeof nested === 'object') {
        freeze(nested);
      }
    }
    Object.freeze(current);
  };

  freeze(value);
  return value;
}

export const SecurityContextSchema = SecurityContextObjectSchema.transform((value) => deepFreeze(value));
export const AuthorizationRequestSchema = AuthorizationRequestObjectSchema.transform((value) => deepFreeze(value));
export const AuthorizationDecisionSchema = AuthorizationDecisionObjectSchema.transform((value) => deepFreeze(value));
export const PublicCapabilitySchema = PublicCapabilityObjectSchema.transform((value) => deepFreeze(value));

export type DeepReadonly<T> =
  T extends (...args: never[]) => unknown ? T
    : T extends readonly (infer Item)[] ? readonly DeepReadonly<Item>[]
      : T extends object ? { readonly [Key in keyof T]: DeepReadonly<T[Key]> }
        : T;

export type SecurityProfile = z.infer<typeof SecurityProfileSchema>;
export type AuthorizationEffect = z.infer<typeof AuthorizationEffectSchema>;
export type SecurityContext = DeepReadonly<z.infer<typeof SecurityContextSchema>>;
export type AuthorizationRequest = DeepReadonly<z.infer<typeof AuthorizationRequestSchema>>;
export type AuthorizationDecision = DeepReadonly<z.infer<typeof AuthorizationDecisionSchema>>;
export type PublicCapability = DeepReadonly<z.infer<typeof PublicCapabilitySchema>>;

export interface SecurityAuthorizationPort {
  authorize(request: AuthorizationRequest): AuthorizationDecision;
}

export function parseSecurityContext(input: unknown): SecurityContext {
  return SecurityContextSchema.parse(input);
}

export function parseAuthorizationRequest(input: unknown): AuthorizationRequest {
  return AuthorizationRequestSchema.parse(input);
}

export function parseAuthorizationDecision(input: unknown): AuthorizationDecision {
  return AuthorizationDecisionSchema.parse(input);
}

export function parsePublicCapability(input: unknown): PublicCapability {
  return PublicCapabilitySchema.parse(input);
}
