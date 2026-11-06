import fs from 'fs';
import os from 'os';
import path from 'path';
import { SystemConfigTool, ConfigRateLimitError } from '../../../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { SubsystemRegistry } from '../../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry';
import { TaskRouteSubsystem } from '../../../../src/domain/governance/infrastructure/self-modification/TaskRouteSubsystem';
import { TaskRouteService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteService';
import { TaskRouteStoreService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteStoreService';
import { OrderedApprovalQueueService } from '../../../../src/application/governance/OrderedApprovalQueueService';
import { ConfigSensitivityGate } from '../../../../src/shared/config/configSensitivity';
import { type SelfConfigSubsystem } from '../../../../src/domain/ecosystem/application/contracts/SelfConfigSubsystemContract.js';
import { SystemLifecycleBus } from '../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus';
import { UnifiedApprovalHarnessService } from '../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService';
import { GrantVaultSqliteStore } from '../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore';

const SCOPE = 'user:system-config-test';

const VALID_SET_CHANGE = {
  operation: 'set',
  taskKey: 'code',
  provider: 'gemini',
  model: 'gemini-3.8-flash',
  effort: 'high',
  role: 'strong',
};

type TestContext = {
  tmp: string;
  routeService: TaskRouteService;
  registry: SubsystemRegistry;
  queue: OrderedApprovalQueueService;
  harness: UnifiedApprovalHarnessService;
  bus: SystemLifecycleBus;
  tool: SystemConfigTool;
};

function createContext(): TestContext {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-system-config-'));
  const routeService = new TaskRouteService({
    store: new TaskRouteStoreService(path.join(tmp, 'routes')),
  });
  const registry = new SubsystemRegistry();
  registry.register(new TaskRouteSubsystem({ routeService, scopeId: SCOPE }));
  const queue = new OrderedApprovalQueueService();
  const bus = new SystemLifecycleBus();
  const harness = new UnifiedApprovalHarnessService({ lifecycleBus: bus, queueService: queue });
  const tool = new SystemConfigTool({
    registry,
    approvalQueue: queue,
    harness,
    lifecycleBus: bus,
    sessionId: 'sess-test',
    gate: new ConfigSensitivityGate({ projectRoot: tmp }),
    channel: 'conversation',
  });
  return { tmp, routeService, registry, queue, harness, bus, tool };
}

async function proposeValidChange(ctx: TestContext): Promise<{ approvalId: string }> {
  const result = JSON.parse(
    await ctx.tool.execute({
      action: 'propose',
      subsystemId: 'llm-routes',
      change: VALID_SET_CHANGE,
      rationale: 'Update task route for testing',
      expectedOutcome: 'Route set to gemini-3.8-flash',
    }),
  );
  expect(result.status).toBe('pending');
  return { approvalId: result.approvalId };
}

describe('SystemConfigTool', () => {
  it('teaches the agent the mod authoring paths, including visual pieces', () => {
    const tool = new SystemConfigTool();

    expect(tool.description).toContain('create_mod');
    expect(tool.description).toContain('prismTemplates');
    expect(tool.description).toContain('zavorth_show_widget');
    expect(tool.description).toContain('approval harness');
  });


  let ctx: TestContext;

  beforeEach(() => {
    GrantVaultSqliteStore.setDefaultStore(new GrantVaultSqliteStore({ dbPath: ':memory:' }));
    ctx = createContext();
  });

  afterEach(() => {
    GrantVaultSqliteStore.setDefaultStore(null);
    fs.rmSync(ctx.tmp, { recursive: true, force: true });
  });

  it('lists registered subsystems', async () => {
    const result = JSON.parse(await ctx.tool.execute({ action: 'list' }));
    expect(result.status).toBe('success');
    expect(result.count).toBe(1);
    expect(result.subsystems[0]).toMatchObject({ id: 'llm-routes', sensitivity: 'normal' });
  });

  it('returns state and change schema for a subsystem', async () => {
    const result = JSON.parse(
      await ctx.tool.execute({ action: 'get', subsystemId: 'llm-routes' }),
    );
    expect(result.status).toBe('success');
    expect(result.subsystemId).toBe('llm-routes');
    expect(result.state).toMatchObject({ scopeId: SCOPE, routeCount: 0 });
    expect(result.changeSchema).toMatchObject({ type: 'object' });
  });

  it('rejects unknown subsystem ids on get and propose', async () => {
    await expect(ctx.tool.execute({ action: 'get', subsystemId: 'nope' })).rejects.toThrow(
      'Unknown subsystem "nope"',
    );
    await expect(
      ctx.tool.execute({
        action: 'propose',
        subsystemId: 'nope',
        change: VALID_SET_CHANGE,
        rationale: 'test',
        expectedOutcome: 'test',
      }),
    ).rejects.toThrow('Unknown subsystem "nope"');
  });

  it('requires rationale and expectedOutcome for propose', async () => {
    await expect(
      ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: VALID_SET_CHANGE,
      }),
    ).rejects.toThrow('Field "rationale"');

    await expect(
      ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: VALID_SET_CHANGE,
        rationale: 'Valid rationale',
      }),
    ).rejects.toThrow('Field "expectedOutcome"');
  });

  it('returns invalid without enqueuing when the change fails validation', async () => {
    const result = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: { operation: 'set', taskKey: 'code', provider: 'gemini' },
        rationale: 'Invalid partial change',
        expectedOutcome: 'Should fail validation',
      }),
    );
    expect(result.status).toBe('invalid');
    expect(result.errors.length).toBeGreaterThan(0);
    expect(ctx.queue.getPendingItems()).toHaveLength(0);
  });

  it('enqueues a valid proposal, computes semanticDiff, and reports it as pending', async () => {
    const proposed = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: VALID_SET_CHANGE,
        rationale: 'Route coding to gemini',
        expectedOutcome: 'High effort code generation',
      }),
    );
    expect(proposed.status).toBe('pending');
    expect(proposed.approvalId).toBeTruthy();
    expect(proposed.actionName).toBe('system_config:llm-routes');
    expect(proposed.rationale).toBe('Route coding to gemini');
    expect(proposed.expectedOutcome).toBe('High effort code generation');
    expect(proposed.semanticDiff).toBeDefined();
    expect(proposed.semanticDiff.modifiedKeys).toContain('taskKey');

    const status = JSON.parse(
      await ctx.tool.execute({ action: 'status', approvalId: proposed.approvalId }),
    );
    expect(status.status).toBe('pending');
    expect(status.queuePosition).toBe(1);

    expect(ctx.queue.getPendingItems()).toHaveLength(1);
    expect(ctx.routeService.listRoutes(SCOPE)).toHaveLength(0);
  });

  it('applies an approved proposal exactly once and persists the route', async () => {
    const { approvalId } = await proposeValidChange(ctx);
    ctx.queue.advance({ approvalId, choice: 'once', resolvedBy: 'operator' });

    const decided = JSON.parse(await ctx.tool.execute({ action: 'status', approvalId }));
    expect(decided.status).toBe('decided');
    expect(decided.decision).toBe('approved');

    const applied = JSON.parse(await ctx.tool.execute({ action: 'apply', approvalId }));
    expect(applied.status).toBe('success');
    expect(applied.receipt).toMatchObject({ status: 'approved', resolvedBy: 'operator' });
    expect(ctx.routeService.listRoutes(SCOPE)).toEqual([
      { key: 'code', provider: 'gemini', model: 'gemini-3.8-flash', effort: 'high', role: 'strong' },
    ]);

    await expect(ctx.tool.execute({ action: 'apply', approvalId })).rejects.toThrow(
      'was already applied',
    );
  });

  it('refuses to apply before the operator decides', async () => {
    const { approvalId } = await proposeValidChange(ctx);
    await expect(ctx.tool.execute({ action: 'apply', approvalId })).rejects.toThrow(
      'still pending',
    );
    expect(ctx.routeService.listRoutes(SCOPE)).toHaveLength(0);
  });

  it('refuses to apply a denied proposal and surfaces the reason', async () => {
    const { approvalId } = await proposeValidChange(ctx);
    ctx.queue.advance({ approvalId, choice: 'deny', resolvedBy: 'operator', reason: 'not now' });

    await expect(ctx.tool.execute({ action: 'apply', approvalId })).rejects.toThrow(
      'was denied: not now',
    );
    expect(ctx.routeService.listRoutes(SCOPE)).toHaveLength(0);
  });

  it('auto-approves subsequent proposals under an active standing grant', async () => {
    const first = await proposeValidChange(ctx);
    ctx.queue.advance({ approvalId: first.approvalId, choice: 'always', resolvedBy: 'operator' });
    expect(
      JSON.parse(await ctx.tool.execute({ action: 'apply', approvalId: first.approvalId })).status,
    ).toBe('success');

    const second = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: { ...VALID_SET_CHANGE, taskKey: 'research', model: 'gemini-3.8-pro' },
        rationale: 'Route research',
        expectedOutcome: 'High capability research',
      }),
    );
    expect(second.status).toBe('auto_approved');

    const applied = JSON.parse(
      await ctx.tool.execute({ action: 'apply', approvalId: second.approvalId }),
    );
    expect(applied.status).toBe('success');
    expect(ctx.routeService.listRoutes(SCOPE).map((entry) => entry.key).sort()).toEqual([
      'code',
      'research',
    ]);
  });

  it('blocks proposals that touch critical config fields without enqueuing', async () => {
    const result = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: { ...VALID_SET_CHANGE, 'secrets.token': 'raw-value' },
        rationale: 'Touch secret',
        expectedOutcome: 'Blocked',
      }),
    );
    expect(result.status).toBe('blocked');
    expect(result.unlockHint).toContain('zavorth config unlock');
    expect(ctx.queue.getPendingItems()).toHaveLength(0);
  });

  it('enforces anti-flood rate limit: 6th pending proposal throws ConfigRateLimitError', async () => {
    for (let i = 1; i <= 5; i += 1) {
      const res = JSON.parse(
        await ctx.tool.execute({
          action: 'propose',
          subsystemId: 'llm-routes',
          change: { ...VALID_SET_CHANGE, taskKey: `task-${i}` },
          rationale: `Proposal ${i}`,
          expectedOutcome: `Set task ${i}`,
        }),
      );
      expect(res.status).toBe('pending');
    }

    await expect(
      ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: { ...VALID_SET_CHANGE, taskKey: 'task-6' },
        rationale: 'Proposal 6',
        expectedOutcome: 'Should trigger rate limit',
      }),
    ).rejects.toThrow(ConfigRateLimitError);
  });

  it('emits config:proposed and config:applied lifecycle events on the bus', async () => {
    const events: string[] = [];
    ctx.bus.on('config:proposed', () => {
      events.push('proposed');
    });
    ctx.bus.on('config:applied', () => {
      events.push('applied');
    });

    const { approvalId } = await proposeValidChange(ctx);
    expect(events).toContain('proposed');

    ctx.queue.advance({ approvalId, choice: 'once', resolvedBy: 'operator' });
    await ctx.tool.execute({ action: 'apply', approvalId });
    expect(events).toContain('applied');
  });

  it('canary apply: restores snapshot and emits config:rolled_back when healthcheck fails', async () => {
    const rollbackEvents: unknown[] = [];
    ctx.bus.on('config:rolled_back', (payload) => {
      rollbackEvents.push(payload);
    });

    let liveValue = 'initial';
    const failingSubsystem: SelfConfigSubsystem = {
      id: 'canary-fail',
      sensitivity: 'normal',
      describe: () => ({
        summary: 'Subsystem with failing healthcheck',
        state: { val: liveValue },
        changeSchema: { type: 'object' },
      }),
      validate: () => ({ ok: true }),
      apply: (change) => {
        liveValue = String(change.val);
        return { val: liveValue };
      },
      snapshot: () => ({ val: liveValue }),
      restore: (snap) => {
        liveValue = String(snap.val);
      },
      healthcheck: () => false,
    };
    ctx.registry.register(failingSubsystem);

    const prop = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'canary-fail',
        change: { val: 'corrupted' },
        rationale: 'Try canary change',
        expectedOutcome: 'Fail healthcheck and auto-rollback',
      }),
    );
    ctx.queue.advance({ approvalId: prop.approvalId, choice: 'once' });

    const applyRes = JSON.parse(
      await ctx.tool.execute({ action: 'apply', approvalId: prop.approvalId }),
    );
    expect(applyRes.status).toBe('rolled_back');
    expect(applyRes.error).toBe('HEALTHCHECK_FAILED');
    expect(liveValue).toBe('initial');
    expect(rollbackEvents).toHaveLength(1);
  });

  it('canary apply: restores snapshot and emits config:rolled_back when apply throws', async () => {
    let liveValue = 'initial';
    const throwingSubsystem: SelfConfigSubsystem = {
      id: 'canary-throw',
      sensitivity: 'normal',
      describe: () => ({
        summary: 'Subsystem that throws on apply',
        state: { val: liveValue },
        changeSchema: { type: 'object' },
      }),
      validate: () => ({ ok: true }),
      apply: () => {
        liveValue = 'crashed';
        throw new Error('Disk write failed');
      },
      snapshot: () => ({ val: liveValue }),
      restore: (snap) => {
        liveValue = String(snap.val);
      },
    };
    ctx.registry.register(throwingSubsystem);

    const prop = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'canary-throw',
        change: { val: 'new' },
        rationale: 'Try exploding change',
        expectedOutcome: 'Restore snapshot',
      }),
    );
    ctx.queue.advance({ approvalId: prop.approvalId, choice: 'once' });

    const applyRes = JSON.parse(
      await ctx.tool.execute({ action: 'apply', approvalId: prop.approvalId }),
    );
    expect(applyRes.status).toBe('rolled_back');
    expect(applyRes.error).toContain('Disk write failed');
    expect(liveValue).toBe('initial');
  });

  it('batch saga: executes batch proposals atomically with reverse compensation on failure', async () => {
    let firstVal = 'v1';
    let secondVal = 'v2';

    const sub1: SelfConfigSubsystem = {
      id: 'batch-sub1',
      sensitivity: 'normal',
      describe: () => ({ summary: 'sub1', state: { val: firstVal }, changeSchema: {} }),
      validate: () => ({ ok: true }),
      apply: (c) => {
        firstVal = String(c.val);
        return { val: firstVal };
      },
      snapshot: () => ({ val: firstVal }),
      restore: (s) => {
        firstVal = String(s.val);
      },
    };

    const sub2: SelfConfigSubsystem = {
      id: 'batch-sub2',
      sensitivity: 'normal',
      describe: () => ({ summary: 'sub2', state: { val: secondVal }, changeSchema: {} }),
      validate: () => ({ ok: true }),
      apply: () => {
        throw new Error('Step 2 fatal crash');
      },
      snapshot: () => ({ val: secondVal }),
      restore: (s) => {
        secondVal = String(s.val);
      },
    };

    ctx.registry.register(sub1);
    ctx.registry.register(sub2);

    const batchPropose = JSON.parse(
      await ctx.tool.execute({
        action: 'batch_propose',
        steps: [
          { subsystemId: 'batch-sub1', change: { val: 'new-v1' } },
          { subsystemId: 'batch-sub2', change: { val: 'new-v2' } },
        ],
        rationale: 'Update both subsystems',
        expectedOutcome: 'All or nothing',
      }),
    );

    expect(batchPropose.status).toBe('pending');
    expect(batchPropose.stepsCount).toBe(2);

    ctx.queue.advance({ approvalId: batchPropose.approvalId, choice: 'once' });

    const batchApply = JSON.parse(
      await ctx.tool.execute({ action: 'batch_apply', approvalId: batchPropose.approvalId }),
    );

    expect(batchApply.status).toBe('rolled_back');
    expect(batchApply.failedStep).toBe(1);
    expect(firstVal).toBe('v1'); // Rolled back via reverse compensation
  });

  it('operates an externally registered subsystem without core changes', async () => {
    const probeState = { value: 'initial' };
    const probe: SelfConfigSubsystem = {
      id: 'probe-config',
      sensitivity: 'normal',
      describe: () => ({
        summary: 'Probe subsystem registered from outside the core.',
        state: { value: probeState.value },
        changeSchema: { type: 'object', properties: { value: { type: 'string' } } },
      }),
      validate: (change) =>
        typeof change.value === 'string' && change.value.length > 0
          ? { ok: true }
          : { ok: false, errors: ['Field "value" must be a non-empty string.'] },
      apply: (change) => {
        probeState.value = String(change.value);
        return { status: 'applied', value: probeState.value };
      },
    };
    ctx.registry.register(probe);

    const listed = JSON.parse(await ctx.tool.execute({ action: 'list' }));
    expect(listed.count).toBe(2);
    expect(listed.subsystems.map((entry: { id: string }) => entry.id)).toContain('probe-config');

    const proposed = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'probe-config',
        change: { value: 'updated' },
        rationale: 'Update probe',
        expectedOutcome: 'Probe set to updated',
      }),
    );
    expect(proposed.status).toBe('pending');
    ctx.queue.advance({ approvalId: proposed.approvalId, choice: 'once' });

    const applied = JSON.parse(
      await ctx.tool.execute({ action: 'apply', approvalId: proposed.approvalId }),
    );
    expect(applied.status).toBe('success');
    expect(probeState.value).toBe('updated');
  });

  it('rejects status and apply for unknown approval ids', async () => {
    await expect(ctx.tool.execute({ action: 'status', approvalId: 'appr-missing' })).rejects.toThrow(
      'Unknown approvalId "appr-missing"',
    );
    await expect(ctx.tool.execute({ action: 'apply', approvalId: 'appr-missing' })).rejects.toThrow(
      'Unknown approvalId "appr-missing"',
    );
  });

  it('rejects propose without a change object and invalid actions', async () => {
    await expect(
      ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        rationale: 'test',
        expectedOutcome: 'test',
      }),
    ).rejects.toThrow('Field "change" (object) is required');
    await expect(ctx.tool.execute({ action: 'explode' })).rejects.toThrow('Action is invalid');
  });
});
