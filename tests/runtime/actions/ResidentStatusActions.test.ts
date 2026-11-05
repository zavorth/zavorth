import fs from 'fs';
import os from 'os';
import path from 'path';

import { ZavorthActionCatalog } from '../../../src/domain/execution/infrastructure/actions/ZavorthActionCatalog.js';
import { ZavorthActionGateway } from '../../../src/domain/execution/infrastructure/actions/ZavorthActionGateway.js';
import {
  createResidentStatusHandler,
  mapResidentStatusToActionStatus,
  type ZavorthResidentPersonaSource,
  type ZavorthResidentSentinelStatus,
  type ZavorthResidentStatusSource,
} from '../../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersResident.js';
import type { ResidentStatusSnapshot } from '../../../src/domain/execution/resident/ResidentDeploymentService.js';

const FIXED_NOW = new Date('2026-10-18T12:00:00.000Z');
const STARTED_AT = new Date('2026-10-18T11:58:30.000Z').toISOString();
const UPTIME_MS = FIXED_NOW.getTime() - Date.parse(STARTED_AT);

const SENTINEL_ATTACHED: ZavorthResidentSentinelStatus = {
  state: 'listening',
  mode: 'out-of-process-supervisor',
};
const SENTINEL_IN_PROCESS: ZavorthResidentSentinelStatus = {
  state: 'listening',
  mode: 'in-process-supervisor',
};
const SENTINEL_DEGRADED: ZavorthResidentSentinelStatus = {
  state: 'degraded',
  mode: 'out-of-process-supervisor',
};

function makeRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-resident-status-'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'resident-status-test' }));
  return root;
}

function runtimeDir(root: string): string {
  return path.join(root, 'data', 'runtime');
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

function snapshot(overrides: Partial<ResidentStatusSnapshot> = {}): ResidentStatusSnapshot {
  return {
    status: 'live-resident',
    provider: 'vps',
    pid: 4242,
    alive: true,
    heartbeatAgeMs: 5_000,
    verifiedHeartbeat: true,
    lastHeartbeatAt: new Date(FIXED_NOW.getTime() - 5_000).toISOString(),
    details: 'fixture snapshot',
    ...overrides,
  };
}

function fakeResidentService(status: ResidentStatusSnapshot, daemonStateFile: string): ZavorthResidentStatusSource {
  return {
    getResidentStatus: () => status,
    getDaemonStateFile: () => daemonStateFile,
  };
}

function fakePersonaRegistry(ids: string[], options: { fail?: boolean } = {}): ZavorthResidentPersonaSource {
  return {
    initialize: async () => {
      if (options.fail) {
        throw new Error('registry offline');
      }
    },
    listPersonas: () => ids.map((id) => ({ id, passiveInspectionEnabled: false })),
  };
}

function handlerInput(operation: 'action.status' | 'action.preview' | 'action.apply', root: string, args: Record<string, unknown> = {}) {
  return {
    actionId: 'resident.status',
    operation,
    args,
    root,
    actorId: 'llm',
    sourceSurface: 'llm-tool',
  };
}

describe('resident.status action registration and semantic routing', () => {
  it('registers resident.status as a safe, read-only, LLM-facing action', () => {
    const action = new ZavorthActionCatalog().get('resident.status');

    expect(action).toEqual(expect.objectContaining({
      id: 'resident.status',
      title: 'Resident mode status',
      risk: 'safe',
      effects: ['read'],
      scope: 'resident',
      receiptPolicy: 'none',
      requiresPreview: false,
      requiresApproval: false,
      surface: expect.arrayContaining(['llm', 'channel', 'cli']),
      domains: expect.arrayContaining(['resident', 'daemon']),
      aliases: expect.arrayContaining(['daemon status', 'status do modo residente']),
    }));
    expect(action?.inputSchema.properties).toEqual(expect.objectContaining({
      category: expect.objectContaining({ enum: ['resident', 'daemon'] }),
    }));
  });

  it('routes natural resident/daemon questions to resident.status through catalog lookup', () => {
    const catalog = new ZavorthActionCatalog();
    const queries = [
      'como esta o daemon',
      'como esta o modo residente',
      'status do modo residente',
      'o robo ta dormindo',
      'is the daemon running',
      'is the bot sleeping',
      'daemon uptime',
    ];
    const routed = Object.fromEntries(queries.map((query) => [query, catalog.lookup({ query })[0]?.actionId]));
    expect(routed).toEqual(Object.fromEntries(queries.map((query) => [query, 'resident.status'])));
  });

  it('keeps the existing harness lookup assertions intact', () => {
    const catalog = new ZavorthActionCatalog();
    expect(catalog.lookup({ query: 'mude o skill governance para governed' })[0]?.actionId).toBe('skills.governance.set');
    expect(catalog.lookup({ query: 'como esta a autonomia silenciosa do produto diario' })[0]?.actionId).toBe('daily.product.status');
  });

  it('exposes resident.status through gateway action.schema.lookup for chat routing', async () => {
    const root = makeRoot();
    const gateway = new ZavorthActionGateway({ root });

    const lookup = await gateway.run({
      operation: 'action.schema.lookup',
      query: 'o robô tá dormindo?',
      sourceSurface: 'llm-tool',
      actorId: 'llm',
    });

    expect(lookup.status).toBe('ok');
    expect((lookup.data?.matches as Array<{ actionId: string }>)[0].actionId).toBe('resident.status');
  });
});

describe('resident status handler (injected fakes, deterministic clock)', () => {
  const roots: string[] = [];

  afterEach(() => {
    while (roots.length > 0) {
      const root = roots.pop();
      if (root) fs.rmSync(root, { recursive: true, force: true });
    }
  });

  function activeHandlerFixture(root: string, overrides: {
    now?: () => Date;
    sentinel?: ZavorthResidentSentinelStatus;
    residentSnapshot?: ResidentStatusSnapshot;
    daemonState?: Record<string, unknown> | null;
    personas?: string[];
  } = {}) {
    const daemonFile = path.join(runtimeDir(root), 'daemon.json');
    if (overrides.daemonState !== null) {
      writeJson(daemonFile, overrides.daemonState ?? { status: 'running', pid: 4242, startedAt: STARTED_AT });
    }
    return createResidentStatusHandler({
      now: overrides.now || (() => FIXED_NOW),
      residentService: fakeResidentService(
        overrides.residentSnapshot || snapshot(),
        daemonFile,
      ),
      personaRegistry: fakePersonaRegistry(overrides.personas ?? ['executor', 'researcher']),
      readSentinelStatus: () => overrides.sentinel || SENTINEL_ATTACHED,
    });
  }

  it('reports an active resident with pid, uptime, active personas and attached sentinel', async () => {
    const root = makeRoot();
    roots.push(root);
    const handler = activeHandlerFixture(root);

    const result = await handler(handlerInput('action.status', root, { category: 'daemon' }));

    expect(result.ok).toBe(true);
    expect(result.status).toBe('ok');
    expect(result.summary).toBe('Resident mode is active (running as live-resident via vps).');
    expect(result.data).toEqual(expect.objectContaining({
      category: 'resident',
      requestedCategory: 'daemon',
      status: 'active',
      pid: 4242,
      uptimeMs: UPTIME_MS,
      startedAt: STARTED_AT,
      sentinelAttached: true,
      sentinel: SENTINEL_ATTACHED,
      residentStatus: 'live-resident',
      provider: 'vps',
      alive: true,
      activePersonas: { count: 2, ids: ['executor', 'researcher'], source: 'persona-registry/activeOnly' },
    }));
    const text = result.lines.join('\n');
    expect(text).toContain('Status: active (raw: live-resident)');
    expect(text).toContain('PID: 4242');
    expect(text).toContain(`Uptime: 1m 30s (${UPTIME_MS} ms)`);
    expect(text).toContain('Active personas: 2 — executor, researcher');
    expect(text).toContain('Sentinel supervisor: attached (out-of-process, listening)');
    expect(text).not.toContain('{"');
  });

  it('derives uptime deterministically from the injected clock', async () => {
    const root = makeRoot();
    roots.push(root);
    const atFixed = activeHandlerFixture(root);
    const atMinuteLater = activeHandlerFixture(root, { now: () => new Date(FIXED_NOW.getTime() + 60_000) });

    const first = await atFixed(handlerInput('action.status', root));
    const later = await atMinuteLater(handlerInput('action.status', root));

    expect((first.data?.uptimeMs as number)).toBe(UPTIME_MS);
    expect((later.data?.uptimeMs as number)).toBe(UPTIME_MS + 60_000);
  });

  it('maps a local background daemon to active without a provider', async () => {
    const root = makeRoot();
    roots.push(root);
    const handler = activeHandlerFixture(root, {
      residentSnapshot: snapshot({ status: 'local', provider: null }),
    });

    const result = await handler(handlerInput('action.status', root));

    expect(result.data).toEqual(expect.objectContaining({
      status: 'active',
      residentStatus: 'local',
      provider: null,
      uptimeMs: UPTIME_MS,
    }));
    expect(result.summary).toBe('Resident mode is active (running as local).');
  });

  it('maps hibernated to hibernated without uptime', async () => {
    const root = makeRoot();
    roots.push(root);
    const handler = activeHandlerFixture(root, {
      residentSnapshot: snapshot({ status: 'hibernated', pid: null, alive: false, verifiedHeartbeat: false }),
    });

    const result = await handler(handlerInput('action.status', root));

    expect(result.data).toEqual(expect.objectContaining({
      status: 'hibernated',
      pid: null,
      uptimeMs: null,
      sentinelAttached: true,
    }));
    expect(result.summary).toContain('hibernated');
    expect(result.lines.join('\n')).toContain('Uptime: unknown');
  });

  it('maps not-installed to offline', async () => {
    const root = makeRoot();
    roots.push(root);
    const handler = activeHandlerFixture(root, {
      residentSnapshot: snapshot({
        status: 'not-installed',
        provider: null,
        pid: null,
        alive: false,
        heartbeatAgeMs: null,
        verifiedHeartbeat: false,
        lastHeartbeatAt: null,
      }),
      daemonState: null,
    });

    const result = await handler(handlerInput('action.status', root));

    expect(result.data).toEqual(expect.objectContaining({
      status: 'offline',
      pid: null,
      uptimeMs: null,
      startedAt: null,
    }));
    expect(result.summary).toBe('Resident mode is offline — no resident or local daemon is running.');
  });

  it('never reports recovering from the honest ResidentDeploymentService subset', () => {
    expect(['live-resident', 'local', 'hibernated', 'not-installed'].map(mapResidentStatusToActionStatus))
      .toEqual(['active', 'active', 'hibernated', 'offline']);
  });

  it('marks sentinelAttached false for in-process or non-listening harnesses', async () => {
    const root = makeRoot();
    roots.push(root);
    const inProcess = activeHandlerFixture(root, { sentinel: SENTINEL_IN_PROCESS });
    const degraded = activeHandlerFixture(root, { sentinel: SENTINEL_DEGRADED });

    const inProcessResult = await inProcess(handlerInput('action.status', root));
    const degradedResult = await degraded(handlerInput('action.status', root));

    expect(inProcessResult.data?.sentinelAttached).toBe(false);
    expect(degradedResult.data?.sentinelAttached).toBe(false);
    expect(degradedResult.lines.join('\n')).toContain('not attached (state: degraded, mode: out-of-process-supervisor)');
  });

  it('notes the honest mapping, persona and sentinel provenance', async () => {
    const root = makeRoot();
    roots.push(root);
    const handler = activeHandlerFixture(root);

    const result = await handler(handlerInput('action.status', root));

    const notes = (result.data?.notes as string[]).join('\n');
    expect(notes).toContain('live-resident/local -> active');
    expect(notes).toContain('PersonaRegistryService activeOnly');
    expect(notes).toContain('SentinelHarnessComposition');
  });

  it('reports an unknown requested category honestly while staying canonical', async () => {
    const root = makeRoot();
    roots.push(root);
    const handler = activeHandlerFixture(root);

    const result = await handler(handlerInput('action.status', root, { category: 'bogus' }));

    expect(result.data).toEqual(expect.objectContaining({
      category: 'resident',
      requestedCategory: 'bogus',
    }));
    expect((result.data?.notes as string[]).join('\n')).toContain('is not resident/daemon');
  });

  it('reports persona registry failure honestly', async () => {
    const root = makeRoot();
    roots.push(root);
    const daemonFile = path.join(runtimeDir(root), 'daemon.json');
    const handler = createResidentStatusHandler({
      now: () => FIXED_NOW,
      residentService: fakeResidentService(snapshot(), daemonFile),
      personaRegistry: fakePersonaRegistry(['executor'], { fail: true }),
      readSentinelStatus: () => SENTINEL_ATTACHED,
    });

    const result = await handler(handlerInput('action.status', root));

    expect(result.data?.activePersonas).toEqual({ count: 0, ids: [], source: 'persona-registry/activeOnly' });
    expect((result.data?.notes as string[]).join('\n')).toContain('persona registry unavailable');
  });

  it('returns null uptime when no startedAt marker exists', async () => {
    const root = makeRoot();
    roots.push(root);
    const handler = activeHandlerFixture(root, {
      daemonState: { status: 'running', pid: 4242 },
    });

    const result = await handler(handlerInput('action.status', root));

    expect(result.data?.uptimeMs).toBeNull();
    expect(result.data?.startedAt).toBeNull();
    expect((result.data?.notes as string[]).join('\n')).toContain('no startedAt marker');
  });

  it('previews the same payload and blocks apply as read-only', async () => {
    const root = makeRoot();
    roots.push(root);
    const handler = activeHandlerFixture(root);

    const preview = await handler(handlerInput('action.preview', root));
    const apply = await handler(handlerInput('action.apply', root));

    expect(preview.status).toBe('preview');
    expect(preview.data).toEqual(expect.objectContaining({ status: 'active', pid: 4242, uptimeMs: UPTIME_MS }));
    expect(apply.ok).toBe(false);
    expect(apply.status).toBe('blocked');
    expect(apply.summary).toBe('Resident mode status is read-only.');
  });
});

describe('resident status through the Action Gateway (real services)', () => {
  const roots: string[] = [];

  afterEach(() => {
    while (roots.length > 0) {
      const root = roots.pop();
      if (root) fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('reads a live resident from persisted state with the deterministic gateway clock', async () => {
    const root = makeRoot();
    roots.push(root);
    writeJson(path.join(runtimeDir(root), 'resident.json'), {
      provider: 'vps',
      enabled: true,
      port: 3000,
      heartbeatIntervalSeconds: 30,
      deployedAt: STARTED_AT,
      lastHeartbeatAt: STARTED_AT,
    });
    writeJson(path.join(runtimeDir(root), 'daemon.json'), {
      serviceName: 'daemon',
      installed: true,
      status: 'running',
      pid: process.pid,
      startedAt: STARTED_AT,
    });
    writeJson(path.join(runtimeDir(root), 'resident.heartbeat'), {
      timestamp: new Date(FIXED_NOW.getTime() - 1_000).toISOString(),
      pid: process.pid,
    });
    const gateway = new ZavorthActionGateway({ root, now: () => FIXED_NOW });

    const result = await gateway.status('resident.status');

    expect(result.ok).toBe(true);
    expect(result.status).toBe('ok');
    expect(result.data).toEqual(expect.objectContaining({
      category: 'resident',
      status: 'active',
      pid: process.pid,
      uptimeMs: UPTIME_MS,
      startedAt: STARTED_AT,
      residentStatus: 'live-resident',
      provider: 'vps',
      alive: true,
    }));
    expect(result.data?.activePersonas).toEqual(expect.objectContaining({
      source: 'persona-registry/activeOnly',
    }));
    expect(typeof (result.data?.activePersonas as { count: number }).count).toBe('number');
    expect(typeof result.data?.sentinelAttached).toBe('boolean');
  });

  it('reads hibernated resident state from the persisted daemon file', async () => {
    const root = makeRoot();
    roots.push(root);
    writeJson(path.join(runtimeDir(root), 'daemon.json'), {
      serviceName: 'daemon',
      installed: true,
      status: 'hibernated',
      pid: process.pid,
    });
    const gateway = new ZavorthActionGateway({ root, now: () => FIXED_NOW });

    const result = await gateway.status('resident.status');

    expect(result.data).toEqual(expect.objectContaining({
      status: 'hibernated',
      residentStatus: 'hibernated',
      uptimeMs: null,
    }));
    expect(result.summary).toContain('hibernated');
  });

  it('reads offline from an empty root', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root, now: () => FIXED_NOW });

    const result = await gateway.status('resident.status');

    expect(result.data).toEqual(expect.objectContaining({
      status: 'offline',
      pid: null,
      uptimeMs: null,
      residentStatus: 'not-installed',
    }));
  });

  it('serves the chat route from the LLM tool surface with the daemon category alias', async () => {
    const root = makeRoot();
    roots.push(root);
    writeJson(path.join(runtimeDir(root), 'daemon.json'), {
      serviceName: 'daemon',
      installed: true,
      status: 'running',
      pid: process.pid,
      startedAt: STARTED_AT,
    });
    writeJson(path.join(runtimeDir(root), 'resident.heartbeat'), {
      timestamp: new Date(FIXED_NOW.getTime() - 1_000).toISOString(),
      pid: process.pid,
    });
    const gateway = new ZavorthActionGateway({ root, now: () => FIXED_NOW });

    const result = await gateway.run({
      operation: 'action.status',
      actionId: 'resident.status',
      args: { category: 'daemon' },
      actorId: 'llm',
      sourceSurface: 'llm-tool',
    });

    expect(result.ok).toBe(true);
    expect(result.data).toEqual(expect.objectContaining({
      category: 'resident',
      requestedCategory: 'daemon',
      status: 'active',
    }));
    expect(result.lines.join('\n')).not.toContain('{"');
  });
});
