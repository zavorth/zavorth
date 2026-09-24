import fs from 'fs';
import os from 'os';
import path from 'path';
import { SystemConfigTool } from '../../src/tools/SystemConfigTool';
import { SubsystemRegistry } from '../../src/services/selfconfig/SubsystemRegistry';
import { TaskRouteSubsystem } from '../../src/services/selfconfig/TaskRouteSubsystem';
import { TaskRouteService } from '../../src/services/llm/TaskRouteService';
import { TaskRouteStoreService } from '../../src/services/llm/TaskRouteStoreService';
import { OrderedApprovalQueueService } from '../../src/application/governance/OrderedApprovalQueueService';
import { ConfigSensitivityGate } from '../../src/config/configSensitivity';
import type { SelfConfigSubsystem } from '../../src/contracts/selfconfig/SelfConfigSubsystemContract';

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
  const tool = new SystemConfigTool({
    registry,
    approvalQueue: queue,
    sessionId: 'sess-test',
    gate: new ConfigSensitivityGate({ projectRoot: tmp }),
    channel: 'conversation',
  });
  return { tmp, routeService, registry, queue, tool };
}

async function proposeValidChange(ctx: TestContext): Promise<{ approvalId: string }> {
  const result = JSON.parse(
    await ctx.tool.execute({ action: 'propose', subsystemId: 'llm-routes', change: VALID_SET_CHANGE }),
  );
  expect(result.status).toBe('pending');
  return { approvalId: result.approvalId };
}

describe('SystemConfigTool', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createContext();
  });

  afterEach(() => {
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
      ctx.tool.execute({ action: 'propose', subsystemId: 'nope', change: VALID_SET_CHANGE }),
    ).rejects.toThrow('Unknown subsystem "nope"');
  });

  it('returns invalid without enqueuing when the change fails validation', async () => {
    const result = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: { operation: 'set', taskKey: 'code', provider: 'gemini' },
      }),
    );
    expect(result.status).toBe('invalid');
    expect(result.errors.length).toBeGreaterThan(0);
    expect(ctx.queue.getPendingItems()).toHaveLength(0);
  });

  it('enqueues a valid proposal and reports it as pending', async () => {
    const proposed = JSON.parse(
      await ctx.tool.execute({
        action: 'propose',
        subsystemId: 'llm-routes',
        change: VALID_SET_CHANGE,
      }),
    );
    expect(proposed.status).toBe('pending');
    expect(proposed.approvalId).toBeTruthy();
    expect(proposed.actionName).toBe('system_config:llm-routes');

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
      }),
    );
    expect(result.status).toBe('blocked');
    expect(result.unlockHint).toContain('zavorth config unlock');
    expect(ctx.queue.getPendingItems()).toHaveLength(0);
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
      ctx.tool.execute({ action: 'propose', subsystemId: 'llm-routes' }),
    ).rejects.toThrow('Field "change" (object) is required');
    await expect(ctx.tool.execute({ action: 'explode' })).rejects.toThrow('Action is invalid');
  });
});
