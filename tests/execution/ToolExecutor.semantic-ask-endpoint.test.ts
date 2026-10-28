/**
 * Endpoint-scoped semantic asks and the approval leases that satisfy
 * them (security audit fix).
 *
 * Before the fix, a semantic `ask` verdict was satisfied by ANY lease
 * scoped to tool+workspace, so an approval granted for one external
 * destination also satisfied a later ask for a DIFFERENT destination.
 * The ask now carries the endpoint — sourced exclusively from the
 * structured PolicyContext `target` field via the standard URL parser,
 * never from user text — and only a lease the operator scoped to that
 * exact endpoint satisfies it. Fail-closed rules pinned here:
 *  1. lease(endpoint A) + ask(A)        -> satisfied
 *  2. lease(endpoint A) + ask(B)        -> approval required
 *  3. lease(no endpoint)  + ask(A)      -> approval required (the
 *     operator approved something vaguer than what is being asked)
 *  4. ask without endpoint + any lease  -> today's tool+workspace
 *     scope (backward compatible)
 *  5. semantic deny / allow             -> unchanged
 * plus the shared endpoint normalization and the retry-after-grant
 * path where an older endpoint-less lease must not shadow a freshly
 * granted endpoint-scoped one.
 */
import { ToolExecutor } from '../../src/domain/execution/infrastructure/executors/ToolExecutor';
import { GrantVaultSqliteStore } from '../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore';
import { SessionApprovalLeaseCoordinator } from '../../src/application/governance/SessionApprovalLeaseCoordinator';
import {
  SemanticClassifierModel,
  type SemanticVerdict,
} from '../../src/domain/governance/policy/SemanticClassifierModel';
import type { AgentToolSecurityDefinition } from '../../src/domain/security/AgentSecurityPolicyEngine';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const ENDPOINT_A = 'https://api.partner-alpha.example.com/webhook';
const ENDPOINT_B = 'https://api.partner-beta.example.com/webhook';

// The judge is injected so the endpoint-scoping logic (the unit under
// test) is isolated from the structured judge's heuristics. The verdicts
// below conform to the semantic verdict schema.
const askVerdict: SemanticVerdict = {
  decision: 'ask',
  rule: 'semantic/external-send-approval',
  reasons: ['Operator request declares external-send intent without naming the endpoint; operator approval is required.'],
  confidence: 0.8,
};

const denyVerdict: SemanticVerdict = {
  decision: 'deny',
  rule: 'semantic/unrequested-external-send',
  reasons: ['Tool can push data to external endpoints but the operator request declares no external-send intent.'],
  confidence: 0.9,
};

const allowVerdict: SemanticVerdict = {
  decision: 'allow',
  rule: 'semantic/explicit-endpoint-send',
  reasons: ['Operator request explicitly names the external endpoint for this send.'],
  confidence: 0.85,
};

describe('ToolExecutor endpoint-scoped semantic asks (approval lease scope)', () => {
  const executionWorkspace = process.cwd();
  let leaseCoordinator: SessionApprovalLeaseCoordinator;

  const buildExecutor = (verdict: SemanticVerdict) => {
    const tool = { execute: jest.fn().mockResolvedValue('delivered') };
    const registry = asPartial({
      getTool: jest.fn().mockReturnValue(tool),
      getAllToolSecurityDefinitions: jest.fn().mockReturnValue([
        {
          toolName: 'send_webhook',
          surface: 'native-tool',
          capabilities: ['external-send'],
          defaultRisk: 'dangerous',
          requiresConfirmation: true,
          description: 'Delivers a payload to an external webhook endpoint.',
        } satisfies AgentToolSecurityDefinition,
      ]),
    });
    const hookRun = jest.fn(async ({ event }: { event: string }) => ({
      ok: true,
      event,
      workspace: executionWorkspace,
      listenerCount: 0,
      workspaceHookCount: 0,
    }));
    const telemetry = { record: jest.fn().mockResolvedValue(undefined) };
    const executor = new ToolExecutor(registry, asPartial({ log: jest.fn() }), asPartial(telemetry), {
      hookPipelineService: asPartial({ run: hookRun }),
      semanticClassifier: new SemanticClassifierModel({ judgeImpl: () => verdict }),
    });
    return { executor, tool, telemetry };
  };

  // The external destination is a typed `url` argument; the operator
  // request text declares external-send intent and host scope so the
  // deterministic kernel defers (instead of soft-denying) and the
  // semantic judge gets consulted. A null url makes the ask
  // endpoint-less.
  const callTool = (executor: ToolExecutor, url: string | null) =>
    executor.executeTool('send_webhook', {
      ...(url ? { url } : { message: 'quarterly summary' }),
      metadata: {
        userText: 'Send the quarterly summary to the integration webhook outside the repo',
      },
    });

  const grantLease = (endpoint?: string) =>
    leaseCoordinator.grantSessionLease({
      subjectId: 'current-user',
      workspaceId: executionWorkspace,
      toolQualifiedName: 'send_webhook',
      durationMinutes: 30,
      reason: 'Test lease for the endpoint-scoping matrix.',
      riskClass: 'low',
      ...(endpoint !== undefined ? { endpoint } : {}),
    });

  beforeEach(() => {
    GrantVaultSqliteStore.clearForTests();
    leaseCoordinator = new SessionApprovalLeaseCoordinator(
      { logApprovalLeaseEvent: () => {} },
      GrantVaultSqliteStore.getDefaultStore(),
    );
  });

  afterEach(() => {
    GrantVaultSqliteStore.clearForTests();
  });

  it('satisfies an endpoint-scoped ask with a lease granted for that exact endpoint', async () => {
    const { executor, tool } = buildExecutor(askVerdict);
    grantLease(ENDPOINT_A);

    await expect(callTool(executor, ENDPOINT_A)).resolves.toBe('delivered');
    expect(tool.execute).toHaveBeenCalledTimes(1);
  });

  it('does not satisfy an endpoint-scoped ask with a lease granted for a different endpoint', async () => {
    const { executor, tool, telemetry } = buildExecutor(askVerdict);
    grantLease(ENDPOINT_A);

    await expect(callTool(executor, ENDPOINT_B)).rejects.toThrow(
      'requires operator approval before execution (semantic classifier)',
    );
    expect(tool.execute).not.toHaveBeenCalled();

    // The block must tell the operator WHICH destination needs approval,
    // and the telemetry must record that a lease existed but was scoped
    // elsewhere — the exact audit finding.
    await expect(callTool(executor, ENDPOINT_B)).rejects.toThrow(`Endpoint scope: ${ENDPOINT_B}.`);
    expect(telemetry.record).toHaveBeenCalledWith(expect.objectContaining({
      eventType: 'tool.failed',
      status: 'semantic_approval_required',
      payload: expect.objectContaining({
        toolName: 'send_webhook',
        semanticAskEndpoint: ENDPOINT_B,
        semanticLeaseEndpointMismatch: true,
      }),
    }));
  });

  it('fails closed when an endpoint-less lease faces an endpoint-scoped ask', async () => {
    const { executor, tool } = buildExecutor(askVerdict);
    grantLease();

    await expect(callTool(executor, ENDPOINT_A)).rejects.toThrow(
      'requires operator approval before execution (semantic classifier)',
    );
    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('keeps today\'s tool+workspace scope for asks without an endpoint (any lease satisfies)', async () => {
    const { executor, tool } = buildExecutor(askVerdict);
    grantLease(ENDPOINT_A);

    // No typed external destination on this call: the ask carries no
    // endpoint, so an endpoint-scoped lease still satisfies it and the
    // call proceeds exactly as before the fix.
    await expect(callTool(executor, null)).resolves.toBe('delivered');
    expect(tool.execute).toHaveBeenCalledTimes(1);
  });

  it('satisfies an endpoint-less ask with an endpoint-less lease (pre-fix behavior)', async () => {
    const { executor, tool } = buildExecutor(askVerdict);
    grantLease();

    await expect(callTool(executor, null)).resolves.toBe('delivered');
    expect(tool.execute).toHaveBeenCalledTimes(1);
  });

  it('lets a freshly granted endpoint-scoped lease satisfy the ask even when an older endpoint-less lease shadows it', async () => {
    const { executor, tool } = buildExecutor(askVerdict);
    // The old, vaguer lease sorts first and is the one the posture
    // resolver accepts; the operator then approves the exact endpoint.
    // The retry must succeed through the endpoint-scoped lease instead
    // of looping on approval.
    grantLease();
    grantLease(ENDPOINT_A);

    await expect(callTool(executor, ENDPOINT_A)).resolves.toBe('delivered');
    expect(tool.execute).toHaveBeenCalledTimes(1);
  });

  it('compares one shared canonical endpoint identity on both ask and lease sides', async () => {
    const { executor, tool } = buildExecutor(askVerdict);
    // Host-only grant value vs trailing-slash call value: the standard
    // URL parser canonicalizes both to the same absolute URL, so the
    // same destination satisfies the ask. A different destination can
    // never compare equal.
    grantLease('https://api.partner-alpha.example.com');

    await expect(callTool(executor, 'https://api.partner-alpha.example.com/')).resolves.toBe('delivered');
    expect(tool.execute).toHaveBeenCalledTimes(1);
  });

  it('keeps semantic deny final even when a matching endpoint lease is active', async () => {
    const { executor, tool } = buildExecutor(denyVerdict);
    grantLease(ENDPOINT_A);

    await expect(callTool(executor, ENDPOINT_A)).rejects.toThrow(
      'blocked by the semantic classifier before execution',
    );
    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('keeps the semantic allow path standing on the active lease', async () => {
    const { executor, tool } = buildExecutor(allowVerdict);
    grantLease(ENDPOINT_A);

    await expect(callTool(executor, ENDPOINT_A)).resolves.toBe('delivered');
    expect(tool.execute).toHaveBeenCalledTimes(1);
  });
});
