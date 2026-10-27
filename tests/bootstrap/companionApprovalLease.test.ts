/**
 * Boot-owned execution-approval lease.
 *
 * The permission ledger and the pending-execution store must exist exactly
 * once per boot, be published through the canonical registry, and be
 * consumed by the echo tool runtime, the gateway and the companion
 * vigilance plane. These tests lock that lease: registry identity, the
 * real "ask" flow through registerCompanionServices, injection into the
 * tool runtime and the gateway, and the documented loud downgrade when
 * the pair is missing (boot-order guard).
 */
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ExecutionApprovalTokens } from '../../src/bootstrap/executionApprovalTokens.js';
import { CompanionServiceTokens, registerCompanionServices } from '../../src/bootstrap/companionComposition.js';
import { publishExecutionApprovalPair } from '../../src/domain/surface/presentation/zavorthControl/zavorthControl-service/ZavorthControlServiceComposition.js';
import { ZavorthControlService } from '../../src/application/services/ZavorthControlService.js';
import type { ZavorthControlFacadeCompat } from '../../src/domain/surface/presentation/zavorthControl/zavorthControl-service/ZavorthControlServiceHelpers.js';
import { logger } from '../../src/logger.js';
import { createTestLogRepo } from '../helpers/zavorthControlWebTestUtils.js';
import type {
  IVigilanceSource,
  VigilanceSignal,
} from '../../src/domain/channels/companion/contracts/CompanionVigilanceContracts.js';

// The composed vigilance service must reach its decision payload without a
// configured provider, so the LLM adapter is stubbed to return one valid
// "ask" decision for every cycle.
jest.mock('../../src/infrastructure/companion/adapters/RuntimeLlmPortAdapter.js', () => ({
  RuntimeLlmPortAdapter: class RuntimeLlmPortAdapter {
    public constructor(..._args: unknown[]) {}
    public async chat(): Promise<{ content: string }> {
      return {
        content: JSON.stringify({
          insights: [
            {
              decision: 'ask',
              title: 'Approve calendar hold',
              reason: 'Conflicting meeting requires a decision',
              suggestedTool: 'calendar_event',
              suggestedArgs: { action: 'hold' },
              sourceId: 'lease-test-source',
            },
          ],
        }),
      };
    }
  },
}));

function makeSignal(): VigilanceSignal {
  return {
    id: 'sig-1',
    sourceId: 'lease-test-source',
    kind: 'connector',
    summary: 'New high-priority email arrived',
    riskClass: 'low',
    collectedAt: '2026-10-22T10:00:00.000Z',
  };
}

function makeSource(): IVigilanceSource {
  return {
    sourceId: 'lease-test-source',
    collect: async () => [makeSignal()],
  };
}

describe('companion approval lease (boot-owned pair)', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    ServiceRegistry.resetForTests();
  });

  test('publishing the pair registers both tokens with stable identity (no clones)', () => {
    const pair = publishExecutionApprovalPair();

    expect(ServiceRegistry.has(ExecutionApprovalTokens.ProactivePermissionLedger)).toBe(true);
    expect(ServiceRegistry.has(ExecutionApprovalTokens.PendingExecutionStore)).toBe(true);
    expect(ServiceRegistry.get(ExecutionApprovalTokens.ProactivePermissionLedger)).toBe(pair.permissionLedger);
    expect(ServiceRegistry.get(ExecutionApprovalTokens.PendingExecutionStore)).toBe(pair.pendingExecutions);

    // initializeZavorthControlService runs once per control surface in one
    // boot (operator web + bot gateway): the second composition must reuse
    // the published singletons, never construct private copies.
    const second = publishExecutionApprovalPair();
    expect(second.permissionLedger).toBe(pair.permissionLedger);
    expect(second.pendingExecutions).toBe(pair.pendingExecutions);
    expect(ServiceRegistry.get(ExecutionApprovalTokens.ProactivePermissionLedger)).toBe(pair.permissionLedger);
    expect(ServiceRegistry.get(ExecutionApprovalTokens.PendingExecutionStore)).toBe(pair.pendingExecutions);
  });

  test('registerCompanionServices wires the pair so a "ask" insight reaches requestApproval', async () => {
    // Boot order: the control surface publishes the pair before the
    // companion vigilance factory resolves it.
    publishExecutionApprovalPair();
    registerCompanionServices();

    const vigilance = ServiceRegistry.get(CompanionServiceTokens.CompanionVigilanceService);
    vigilance.registerSource(makeSource());

    const result = await vigilance.runVigilanceCycle();

    expect(result.ok).toBe(true);
    expect(result.skipped).toBeNull();
    expect(result.asked).toBe(1);
    expect(result.told).toBe(0);
    expect(result.insights[0].decision).toBe('ask');

    const permissionId = result.insights[0].permissionId;
    expect(permissionId).toBeTruthy();

    // The companion wrote through the CANONICAL pair published at boot -
    // both registered instances hold the record the adapter created.
    const store = ServiceRegistry.get(ExecutionApprovalTokens.PendingExecutionStore);
    const record = store.get(permissionId ?? '');
    expect(record).not.toBeNull();
    expect(record?.prompt).toContain('Approve calendar hold');

    const ledger = ServiceRegistry.get(ExecutionApprovalTokens.ProactivePermissionLedger);
    expect(ledger.check(permissionId ?? '')?.status).toBe('pending');
  });

  test('the echo tool runtime and the gateway consume the injected instances (fallback "new" not taken)', async () => {
    const pair = publishExecutionApprovalPair();

    // Seed a request through the canonical instances, then construct the
    // full control surface: the echo runtime can only resolve it through
    // the SAME instances - a fallback `new` copy never saw this request.
    const seeded = await pair.permissionLedger.request({
      action: 'identity-proof',
      reason: 'Prove the echo runtime resolves the canonical ledger.',
    });
    pair.pendingExecutions.put({
      permissionId: seeded.id,
      kind: 'tool',
      prompt: 'identity proof',
      toolName: 'noop',
      args: {},
      requestedAt: seeded.requestedAt,
      correlation: null,
      intent: null,
    });

    const service = new ZavorthControlService(createTestLogRepo());
    const facade = service as unknown as ZavorthControlFacadeCompat;

    // The facade and the gateway share the boot-owned ledger.
    expect(facade.proactivePermissions).toBe(pair.permissionLedger);
    expect(facade.gateway.proactivePermissions).toBe(pair.permissionLedger);

    // The echo runtime lists the canonical ledger's pending request.
    expect(facade.echoService.getPendingPermissions().map((request) => request.id)).toContain(seeded.id);

    const denial = await facade.echoService.denyPermission(seeded.id);
    expect(denial.ok).toBe(true);
    expect(denial.status).toBe('denied');

    // Bidirectional proof: the echo runtime mutated the canonical instances.
    expect(pair.permissionLedger.check(seeded.id)?.status).toBe('denied');
    expect(pair.pendingExecutions.get(seeded.id)).toBeNull();
  });

  test('boot-order guard: without the pair, "ask" downgrades to "tell" loudly, never silently', async () => {
    const warnSpy = jest.spyOn(logger, 'warn');

    registerCompanionServices();

    // Nothing published the pair yet in this boot order.
    expect(ServiceRegistry.has(ExecutionApprovalTokens.ProactivePermissionLedger)).toBe(false);
    expect(ServiceRegistry.has(ExecutionApprovalTokens.PendingExecutionStore)).toBe(false);

    // Resolving the vigilance service runs the composition factory, which
    // must keep its loud warning that approvals are not published yet.
    const vigilance = ServiceRegistry.get(CompanionServiceTokens.CompanionVigilanceService);
    const compositionWarned = warnSpy.mock.calls.some((call) =>
      String(call[0]).includes('Canonical approval instances are not registered yet'),
    );
    expect(compositionWarned).toBe(true);

    vigilance.registerSource(makeSource());
    const result = await vigilance.runVigilanceCycle();

    // The downgrade is observable in the cycle result, never silent.
    expect(result.ok).toBe(true);
    expect(result.asked).toBe(0);
    expect(result.told).toBe(1);
    expect(result.insights[0].decision).toBe('tell');
    expect(result.insights[0].permissionId).toBeNull();
    expect(result.warnings.some((warning) => warning.includes('ask_downgraded_to_tell'))).toBe(true);
  });
});
