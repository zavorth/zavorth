import {
  AuthorizationDecisionSchema,
  AuthorizationRequestSchema,
  PublicCapabilitySchema,
  SecurityContextSchema,
  type AuthorizationRequest,
} from '../../../src/contracts/security/SecurityAuthorizationContracts.js';

const context = {
  provenance: 'server-derived',
  tenant: { id: 'tenant-a' },
  principal: { id: 'user-alice', kind: 'user' },
  profile: 'professional',
  session: {
    id: 'session-1',
    scope: 'workspace-a',
    channelId: 'cli',
    expiresAt: '2026-11-24T12:00:00.000Z',
  },
  scopes: ['workspace:read', 'workspace:write'],
  authenticationStrength: 'local-trusted-device',
  resourceBinding: {
    workspaceId: 'workspace-a',
    ownerPrincipalId: 'user-alice',
    resourceId: 'resource-1',
  },
  policyVersion: 'policy-v1',
  revocationVersion: 3,
} as const;

const request = {
  surface: 'tool',
  context,
  action: 'execute',
  resource: {
    kind: 'workspace-file',
    id: 'file-1',
  },
  effect: 'write',
  tool: {
    name: 'create_file',
    qualifiedName: 'fs:create_file',
    fingerprint: 'sha256:abc',
    riskClass: 'medium',
    operation: 'execute',
    sourceTrust: 'trusted-user',
  },
} as const;

function expectDeeplyFrozen(value: unknown): void {
  if (value === null || typeof value !== 'object') {
    return;
  }
  expect(Object.isFrozen(value)).toBe(true);
  for (const nested of Object.values(value as Record<string, unknown>)) {
    expectDeeplyFrozen(nested);
  }
}

describe('Security authorization contracts', () => {
  it('rejects unknown fields at every strict boundary', () => {
    expect(SecurityContextSchema.safeParse({ ...context, isAdmin: true }).success).toBe(false);
    expect(AuthorizationRequestSchema.safeParse({ ...request, role: 'admin' }).success).toBe(false);
    expect(AuthorizationRequestSchema.safeParse({
      ...request,
      tool: { ...request.tool, leaseId: 'caller-controlled' },
    }).success).toBe(false);
    expect(PublicCapabilitySchema.safeParse({
      capabilityId: 'health',
      surface: 'http',
      target: 'GET /health',
      anonymous: true,
      tenantId: 'tenant-a',
    }).success).toBe(false);
    expect(AuthorizationDecisionSchema.safeParse({
      decision: 'allow',
      reasonCode: 'AUTHORIZED',
      obligations: [],
      policyVersion: 'policy-v1',
      expiresAt: '2026-11-24T12:00:00.000Z',
      trustMe: true,
    }).success).toBe(false);
  });

  it('keeps parsed contracts deeply immutable at runtime', () => {
    const parsedContext = SecurityContextSchema.parse(context);
    const parsedRequest = AuthorizationRequestSchema.parse(request);
    const parsedDecision = AuthorizationDecisionSchema.parse({
      decision: 'allow',
      reasonCode: 'AUTHORIZED',
      obligations: ['redact_output'],
      policyVersion: 'policy-v1',
      expiresAt: '2026-11-24T12:00:00.000Z',
    });
    const parsedCapability = PublicCapabilitySchema.parse({
      capabilityId: 'health',
      surface: 'http',
      target: 'GET /health',
      anonymous: true,
    });

    expectDeeplyFrozen(parsedContext);
    expectDeeplyFrozen(parsedRequest);
    expectDeeplyFrozen(parsedDecision);
    expectDeeplyFrozen(parsedCapability);
    expect(Object.isFrozen(parsedRequest.context.scopes)).toBe(true);
    expect(Object.isFrozen(parsedDecision.obligations)).toBe(true);
  });

  it('requires server-derived context and canonical tool lease data', () => {
    const forgedContext = AuthorizationRequestSchema.safeParse({
      ...request,
      context: { ...context, provenance: 'request-body' },
    });
    const missingToolData = AuthorizationRequestSchema.safeParse({
      ...request,
      tool: undefined,
    });

    expect(forgedContext.success).toBe(false);
    expect(missingToolData.success).toBe(false);
  });

  it('requires an explicit anonymous declaration for public capabilities', () => {
    const result = PublicCapabilitySchema.safeParse({
      capabilityId: 'health',
      surface: 'http',
      target: 'GET /health',
      anonymous: false,
    });

    expect(result.success).toBe(false);
  });

  it('exposes authorization request types from the canonical contract', () => {
    const parsed: AuthorizationRequest = AuthorizationRequestSchema.parse(request);
    expect(parsed.context.principal.id).toBe('user-alice');
    expect(parsed.tool?.qualifiedName).toBe('fs:create_file');
  });
});
