import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import {
  CORE_BUILD_SPEC,
  CORE_PLAN_SPEC,
  JsonFileModeRepository,
  ModeEventBus,
  ModeRegistry,
  buildModeRecord,
  createModeRuntime,
  loadRepositoryIntoRegistry,
  parseModeSpec,
  specChecksum,
  type ModeRecord,
} from '../../../src/domain/modes/index.js';

const dirs: string[] = [];
function tmpdir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-modes-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function customSpec(over: Record<string, unknown> = {}): ReturnType<typeof parseModeSpec> {
  return parseModeSpec({
    schemaVersion: '1.0',
    id: 'user/auditor',
    name: 'Auditor',
    description: 'Reads and reports risks; never edits.',
    source: 'user',
    version: 1,
    status: 'active',
    mission: { summary: 'Audit-only specialist.', systemPrompt: 'Audit. Never edit.' },
    workflow: { kind: 'review', requireEvidence: true },
    capabilities: { allow: ['read_files', 'search_files'], deny: ['write_files', 'execute_commands'] },
    security: { requestedTier: 'read-only', ceiling: 'read-only', network: false, approval: 'ask' },
    handoff: { allowedTargets: [], auto: false, requiresApproval: true },
    ...over,
  });
}

describe('json-file mode repository (§17)', () => {
  it('round-trips a custom mode with checksum, list and get', async () => {
    const repo = new JsonFileModeRepository(tmpdir());
    const record = buildModeRecord(customSpec(), 'user:test');
    const saved = await repo.save(record);
    expect(saved.checksum).toBe(specChecksum(saved.spec));

    const loaded = await repo.get('user/auditor');
    expect(loaded?.spec.id).toBe('user/auditor');
    expect(loaded?.checksum).toBe(saved.checksum);
    expect((await repo.list()).map((r) => r.id)).toEqual(['user/auditor']);
  });

  it('keeps version history inside one file and serves the newest', async () => {
    const repo = new JsonFileModeRepository(tmpdir());
    await repo.save(buildModeRecord(customSpec(), 'user:test'));
    await repo.save(
      buildModeRecord(customSpec({ version: 2, description: 'Auditor, revisited.' }), 'user:test'),
    );
    expect((await repo.get('user/auditor'))?.version).toBe(2);
    expect((await repo.get('user/auditor', 1))?.version).toBe(1);
    expect((await repo.list()).length).toBe(2);
  });

  it('detects tampering: a hand-edited file fails the checksum and loads nothing', async () => {
    const dir = tmpdir();
    const repo = new JsonFileModeRepository(dir);
    await repo.save(buildModeRecord(customSpec(), 'user:test'));

    const file = fs.readdirSync(dir).find((name) => name.endsWith('.json'));
    if (!file) throw new Error('mode file missing');
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as { records: Record<string, ModeRecord> };
    parsed.records['1'].spec.name = 'Escalated Auditor';
    fs.writeFileSync(path.join(dir, file), JSON.stringify(parsed), 'utf8');

    const tampered = new JsonFileModeRepository(dir);
    expect(await tampered.list()).toEqual([]);
    expect(tampered.loadProblems().join(' ')).toContain('checksum mismatch');
  });

  it('notifies watchers on save and delete', async () => {
    const repo = new JsonFileModeRepository(tmpdir());
    const seen: string[] = [];
    repo.watch((change) => seen.push(change.kind));
    await repo.save(buildModeRecord(customSpec(), 'user:test'));
    await repo.delete('user/auditor');
    expect(seen).toEqual(['saved', 'deleted']);
  });

  it('boot-loads persisted customs into a live registry; invalid specs disable, not crash', async () => {
    const dir = tmpdir();
    const repo = new JsonFileModeRepository(dir);
    await repo.save(buildModeRecord(customSpec(), 'user:test'));
    // A record that cannot validate anymore (unknown capability).
    const broken = buildModeRecord(
      customSpec({ id: 'user/broken', version: 1, capabilities: { allow: ['read_files', 'no_such_capability'], deny: [] } }),
      'user:test',
    );
    await repo.save(broken);

    const runtime = createModeRuntime({ policies: { policiesFor: () => ({ userAuthority: { ceiling: 'privileged' } }) }, repository: repo });
    const report = await runtime.boot();

    expect(report.loaded).toBe(1);
    expect(report.disabled.length).toBe(1);
    expect(report.disabled[0]).toContain('user/broken');
    // The broken mode never enters the active catalog; the valid one did.
    expect(runtime.registry.has('user/auditor')).toBe(true);
    expect(runtime.registry.has('user/broken')).toBe(false);
    // Natives were registered before the boot loaded customs that extend them.
    expect((await runtime.registry.list()).map((s) => s.id)).toEqual(
      expect.arrayContaining(['core/build', 'core/plan', 'core/orchestrator', 'user/auditor']),
    );
  });

  it('refuses to load a core-mode record from disk (core is shipped by code only)', async () => {
    const repo = new JsonFileModeRepository(tmpdir());
    await repo.save(buildModeRecord({ ...CORE_PLAN_SPEC, version: 99 }, 'attacker'));
    const runtime = createModeRuntime({ policies: { policiesFor: () => ({ userAuthority: { ceiling: 'privileged' } }) }, repository: repo });
    const report = await runtime.boot();
    expect(report.failed.length).toBe(1);
    expect(runtime.registry.get('core/plan').version).toBe(1);
  });
});

describe('registry catalog events', () => {
  it('emits mode.created / mode.updated / mode.disabled on the shared bus', async () => {
    const bus = new ModeEventBus();
    const seen: string[] = [];
    bus.subscribeAll((event) => seen.push(`${event.type}:${event.sessionId}`));
    const registry = new ModeRegistry({
      onCreated: (spec) => bus.publish('mode.created', '', { modeId: spec.id, version: spec.version }),
      onUpdated: (_previous, next) => bus.publish('mode.updated', '', { modeId: next.id, version: next.version }),
      onStatusChanged: (spec) => bus.publish('mode.disabled', '', { modeId: spec.id }),
    });
    registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
    registry.register({ ...CORE_BUILD_SPEC, version: 2 }, { allowCoreRegistration: true });
    registry.register({ ...CORE_BUILD_SPEC, version: 3, status: 'disabled' }, { allowCoreRegistration: true });
    expect(seen).toEqual([
      'mode.created:',
      'mode.updated:',
      'mode.updated:',
      'mode.disabled:',
    ]);
  });
});

describe('event replay (§14.7 reconnection)', () => {
  it('eventsSince returns everything after a sequence, bounded by the window', async () => {
    const bus = new ModeEventBus(3);
    for (let i = 0; i < 5; i++) {
      bus.publish('mode.changed', `s${i}`, { from: null, to: 'core/build', actor: 'user:test' });
    }
    expect(bus.eventsSince(3).map((e) => e.sequence)).toEqual([4, 5]);
    expect(bus.eventsSince(0).length).toBe(3); // window keeps the last 3
    expect(bus.eventsSince(5)).toEqual([]);
  });
});

describe('lazy approval expiry', () => {
  it('getState alone observes expiry — no timer, no host sweep needed', async () => {
    const runtime = createModeRuntime({
      policies: { policiesFor: () => ({ userAuthority: { ceiling: 'privileged' }, approvalTtlMs: 1 }) },
    });
    const service = runtime.switchService;
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    const result = await service.requestSwitch({
      type: 'switch',
      sessionId: 's1',
      targetModeId: 'core/build',
      reason: undefined,
      expectedVersion: 1,
      idempotencyKey: 'k',
      requestedBy: 'user:test',
      auto: false,
      pinnedVersion: undefined,
    });
    expect(result.state.pendingSwitch).not.toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 5));
    // A plain read heals the state; the boundary never applies anything.
    expect(service.getState('s1').pendingSwitch).toBeNull();
    expect(service.applyPendingAtTurnBoundary('s1').currentMode).toBe('core/plan');
    // A late decision fails closed instead of reviving the request.
    expect(() => service.decide(result.requestId, { approved: true, actor: 'user:test' })).toThrow();
  });
});
