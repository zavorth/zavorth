import {
  composeProvisioningPorts,
  SandboxProvisioningSubsystem,
  type SandboxProvisioningPorts,
  type SandboxProvisioningStatus,
} from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/SandboxProvisioningSubsystem.js';
import type { IContainerRuntimeManager } from '../../../../../src/domain/container-runtime/domain/ports/IContainerRuntimeManager.js';
import {
  SandboxProvisioningLedger,
  type SandboxProvisioningReceipt,
  type SandboxProvisioningLedgerStore,
} from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxProvisioningLedger.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * P8/S7: governed chat-first provisioning of the sandbox sibling boxes.
 * The subsystem rides the system_config machinery (propose -> approval ->
 * apply -> rollback), so these tests prove the SUBSYSTEM contract with
 * stubbed docker ports — the docker CLI itself is exercised by the S6 smoke
 * and the runtime's own suites.
 */

interface StreamCall { readonly kind: 'start' | 'tick' | 'complete' | 'fail'; readonly message: string }

function makePorts(options: {
  status?: Partial<SandboxProvisioningStatus>;
  pullOk?: boolean;
  probeOk?: boolean;
  removeOk?: boolean;
  removeDetail?: string;
  initialReceipts?: SandboxProvisioningReceipt[];
}) {
  const status: SandboxProvisioningStatus = {
    enabled: true,
    language: 'javascript',
    image: 'zavorth-sandbox:latest',
    dockerReachable: false,
    daemonReachable: false,
    imagePresent: false,
    autoPullEnabled: false,
    sandboxRuntime: 'docker',
    canRun: false,
    detail: 'engine registered; runtime not proven',
    ...(options.status ?? {}),
  };
  const calls: {
    pull: Array<{ readonly image: string; readonly language: string }>;
    probe: Array<{ readonly image: string; readonly language: string }>;
    remove: string[];
    stream: StreamCall[];
  } = { pull: [], probe: [], remove: [], stream: [] };
  let receipts = [...(options.initialReceipts ?? [])];
  const ledger: SandboxProvisioningLedgerStore = {
    list: () => [...receipts],
    append: (receipt) => { receipts = [...receipts.filter((entry) => entry.image !== receipt.image), receipt]; },
    remove: (image) => {
      const found = receipts.find((entry) => entry.image === image) ?? null;
      receipts = receipts.filter((entry) => entry.image !== image);
      return found;
    },
  };
  const ports: SandboxProvisioningPorts = {
    getStatus: (language) => ({ ...status, language }),
    pullImage: async (image, language) => {
      calls.pull.push({ image, language });
      return options.pullOk === false
        ? { ok: false, detail: 'registry unreachable' }
        : { ok: true, detail: 'pulled' };
    },
    removeImage: async (image) => {
      calls.remove.push(image);
      return options.removeOk === false
        ? { ok: false, detail: options.removeDetail ?? 'image in use' }
        : { ok: true, detail: 'removed' };
    },
    probeImage: async (image, language) => {
      calls.probe.push({ image, language });
      return options.probeOk === false
        ? { ok: false, detail: 'container exited 1' }
        : { ok: true, detail: 'probe ok' };
    },
    startStream: (_operation, label) => {
      calls.stream.push({ kind: 'start', message: label });
      return {
        tick: (message) => calls.stream.push({ kind: 'tick', message }),
        complete: (summary) => calls.stream.push({ kind: 'complete', message: summary }),
        fail: (reason) => calls.stream.push({ kind: 'fail', message: reason }),
      };
    },
    ledger,
    now: () => new Date('2026-10-22T12:00:00.000Z'),
  };
  return { ports, calls, receiptsRef: () => receipts };
}

function makeSubsystem(ports: SandboxProvisioningPorts) {
  return new SandboxProvisioningSubsystem({ ports });
}

describe('SandboxProvisioningSubsystem (P8/S7 — provisionamento governado chat-first)', () => {
  it('treats CRM registration as registration only and proves runtime through the real probe path', async () => {
    let createCalls = 0;
    let execCalls = 0;
    let removeCalls = 0;
    let removeImageCalls = 0;
    const executedCommands: string[] = [];
    const crm: IContainerRuntimeManager = {
      create: async () => {
        createCalls += 1;
        return {
          id: 'probe-container',
          engine: 'docker',
          status: 'running',
          ports: [],
          urls: [],
          createdAt: new Date('2026-11-16T00:00:00.000Z'),
        };
      },
      exec: async (_handle, request) => {
        execCalls += 1;
        executedCommands.push(request.command);
        return {
          stdout: 'provisioned\n',
          stderr: '',
          exitCode: 0,
          durationMs: 1,
        };
      },
      remove: async () => {
        removeCalls += 1;
      },
      removeImage: async () => {
        removeImageCalls += 1;
        return { ok: true, detail: 'removed', engines: ['docker'] };
      },
      listEngines: async () => [{
        name: 'docker',
        available: true,
        capabilities: {
          exec: true,
          attach: false,
          snapshot: false,
          desktop: false,
          rootless: false,
        },
      }],
      listContainers: async () => [],
      health: async () => ({
        healthy: true,
        engines: [],
        activeContainers: 0,
      }),
      shutdown: async () => {},
      listEnginesSync: () => [{
        name: 'docker',
        capabilities: {
          exec: true,
          attach: false,
          snapshot: false,
          desktop: false,
          rootless: false,
        },
      }],
    };

    const ports = composeProvisioningPorts(crm, {
      ledger: {
        list: () => [],
        append: () => {},
        remove: () => null,
      },
    });
    const status = ports.getStatus('javascript');
    expect(status).toMatchObject({
      enabled: true,
      daemonReachable: false,
      imagePresent: false,
      canRun: false,
      sandboxRuntime: 'docker',
    });

    const ensured = await ports.pullImage('zavorth-sandbox:latest', 'javascript');
    expect(ensured.ok).toBe(true);
    expect(createCalls).toBe(1);
    expect(execCalls).toBe(1);
    expect(executedCommands).toEqual(['node']);
    expect(removeCalls).toBe(1);

    const probed = await ports.probeImage('zavorth-sandbox:latest', 'python');
    expect(probed.ok).toBe(true);
    expect(executedCommands).toEqual(['node', 'python3']);
    expect(execCalls).toBe(2);
    expect(removeCalls).toBe(2);

    const removed = await ports.removeImage('zavorth-sandbox:latest');
    expect(removed.ok).toBe(true);
    expect(removeImageCalls).toBe(1);
  });
  it('keeps a durable receipt distinct from a current runtime proof', () => {
    const { ports } = makePorts({
      status: { imagePresent: false, canRun: false },
      initialReceipts: [{
        image: 'zavorth-sandbox:latest',
        language: 'javascript',
        provisionedAt: '2026-10-22T12:00:00.000Z',
        probe: { ok: true, detail: 'probe ok' },
        decidedBy: 'system_config',
      }],
    });

    const state = makeSubsystem(ports).describe().state as {
      languages: Array<Record<string, unknown>>;
    };

    expect(state.languages[0]).toMatchObject({
      canRun: false,
      provisioned: true,
      proof: 'ledger-receipt',
    });
    expect(state.languages[1]).toMatchObject({
      canRun: false,
      provisioned: false,
      proof: 'none',
    });
  });

  it('isolamento-detecta: engine registration alone is reported as unproven', () => {
    const { ports } = makePorts({ status: { imagePresent: false, canRun: false, detail: 'engine registered; runtime not proven' } });
    const subsystem = makeSubsystem(ports);
    const view = subsystem.describe();
    const state = view.state as { languages: Array<Record<string, unknown>> };
    expect(state.languages).toHaveLength(3);
    expect(state.languages.map((entry) => entry.language)).toEqual(['javascript', 'python', 'shell']);
    expect(state.languages[0]).toMatchObject({
      image: 'zavorth-sandbox:latest',
      daemonReachable: false,
      imagePresent: false,
      canRun: false,
      provisioned: false,
      proof: 'none',
    });
    expect((view.changeSchema.properties as { operation: { enum: string[] } }).operation.enum).toEqual(['provision', 'teardown']);
  });

  it('validates fail-closed: wrong operations/languages, ready boxes and missing receipts', () => {
    const gap = makePorts({ status: { imagePresent: false, canRun: false, daemonReachable: true } });
    const subsystem = makeSubsystem(gap.ports);
    expect(subsystem.validate({ operation: 'provision', language: 'javascript' })).toEqual({ ok: true });
    const badOp = subsystem.validate({ operation: 'build', language: 'javascript' });
    expect(badOp.ok).toBe(false);
    const badLanguage = subsystem.validate({ operation: 'provision', language: 'wasm' });
    expect(badLanguage.ok).toBe(false);

    const ready = makePorts({
      status: { imagePresent: true, canRun: true },
      initialReceipts: [{
        image: 'zavorth-sandbox:latest',
        language: 'javascript',
        provisionedAt: '2026-10-22T12:00:00.000Z',
        probe: { ok: true, detail: 'probe ok' },
        decidedBy: 'system_config',
      }],
    });
    const readySubsystem = makeSubsystem(ready.ports);
    const already = readySubsystem.validate({ operation: 'provision', language: 'javascript' });
    expect(already.ok).toBe(false);
    if (!already.ok) expect(already.errors.join(' ')).toMatch(/already provisioned/);

    const noReceipt = makeSubsystem(makePorts({}).ports).validate({
      operation: 'teardown',
      language: 'javascript',
    });
    expect(noReceipt.ok).toBe(false);
    if (!noReceipt.ok) expect(noReceipt.errors.join(' ')).toMatch(/No governed receipt/);
  });

  it('refuses to provision when no execution-capable engine is registered', () => {
    const { ports } = makePorts({
      status: {
        enabled: false,
        daemonReachable: false,
        dockerReachable: false,
        canRun: false,
        detail: 'no engine registered',
      },
    });
    const result = makeSubsystem(ports).validate({ operation: 'provision', language: 'shell' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/no execution-capable container engine is registered/);
    }
  });

  it('applies a governed provision: pull -> probe -> receipt, streaming every step', async () => {
    const { ports, calls, receiptsRef } = makePorts({ status: { imagePresent: false, canRun: false } });
    const subsystem = makeSubsystem(ports);
    const result = await subsystem.apply({ operation: 'provision', language: 'javascript' });
    expect(result).toMatchObject({ success: true, operation: 'provision', image: 'zavorth-sandbox:latest' });
    expect(calls.pull).toEqual([
      { image: 'zavorth-sandbox:latest', language: 'javascript' },
    ]);
    expect(calls.probe).toEqual([
      { image: 'zavorth-sandbox:latest', language: 'javascript' },
    ]);
    expect(receiptsRef()).toEqual([
      expect.objectContaining({
        image: 'zavorth-sandbox:latest',
        language: 'javascript',
        decidedBy: 'system_config',
        probe: { ok: true, detail: 'probe ok' },
      }),
    ]);
    const kinds = calls.stream.map((entry) => entry.kind);
    expect(kinds).toEqual(['start', 'tick', 'tick', 'complete']);

    const described = subsystem.describe().state as {
      languages: Array<Record<string, unknown>>;
    };
    expect(described.languages[0]).toMatchObject({
      daemonReachable: true,
      imagePresent: true,
      canRun: true,
      provisioned: true,
      proof: 'live-probe',
    });
    expect(described.languages[1]).toMatchObject({
      daemonReachable: true,
      imagePresent: true,
      canRun: false,
      provisioned: false,
      proof: 'none',
    });
  });

  it('rolls the half-provisioned box back when the probe fails (rollback selfmod semantics)', async () => {
    const { ports, calls, receiptsRef } = makePorts({ status: { imagePresent: false }, probeOk: false });
    await expect(
      makeSubsystem(ports).apply({ operation: 'provision', language: 'python' }),
    ).rejects.toThrow(/probe failed .* torn down/);
    // The pulled-but-broken image was REMOVED and never receipted.
    expect(calls.remove).toEqual(['zavorth-sandbox:latest']);
    expect(receiptsRef()).toEqual([]);
    const kinds = calls.stream.map((entry) => entry.kind);
    expect(kinds).toEqual(['start', 'tick', 'tick', 'fail']);
  });

  it('surfaces a rollback failure instead of discarding it', async () => {
    const { ports, receiptsRef } = makePorts({
      status: { imagePresent: false },
      probeOk: false,
      removeOk: false,
      removeDetail: 'image is still in use',
    });

    await expect(
      makeSubsystem(ports).apply({ operation: 'provision', language: 'python' }),
    ).rejects.toThrow(/rollback failed: image is still in use/);
    expect(receiptsRef()).toEqual([]);
  });

  it('streams a pull failure without claiming an image was removed', async () => {
    const { ports, calls, receiptsRef } = makePorts({ status: { imagePresent: false }, pullOk: false });
    await expect(
      makeSubsystem(ports).apply({ operation: 'provision', language: 'shell' }),
    ).rejects.toThrow(/image pull failed/);
    expect(receiptsRef()).toEqual([]);
    expect(calls.remove).toEqual([]);
    expect(calls.stream.at(-1)).toMatchObject({ kind: 'fail' });
  });

  it('applies a governed teardown: rmi + receipt removal, and keeps the receipt when rmi fails (fail-closed)', async () => {
    const seeded = makePorts({
      status: { imagePresent: true, canRun: true },
      initialReceipts: [{
        image: 'zavorth-sandbox:latest',
        language: 'javascript',
        provisionedAt: '2026-10-01T00:00:00.000Z',
        probe: { ok: true, detail: 'probe ok' },
        decidedBy: 'system_config',
      }],
    });
    const ok = await makeSubsystem(seeded.ports).apply({ operation: 'teardown', language: 'javascript' });
    expect(ok).toMatchObject({ success: true, operation: 'teardown', receiptRemoved: true });
    expect(seeded.receiptsRef()).toEqual([]);

    const failing = makePorts({
      status: { imagePresent: true, canRun: true },
      removeOk: false,
      initialReceipts: [{
        image: 'zavorth-sandbox:latest',
        language: 'javascript',
        provisionedAt: '2026-10-01T00:00:00.000Z',
        probe: { ok: true, detail: 'probe ok' },
        decidedBy: 'system_config',
      }],
    });
    await expect(
      makeSubsystem(failing.ports).apply({ operation: 'teardown', language: 'javascript' }),
    ).rejects.toThrow(/receipt kept/);
    // Fail-closed: the ledger never claims a removed box that still exists.
    expect(failing.receiptsRef()).toHaveLength(1);
  });

  it('restore() tears down provisions made after the snapshot (selfmod rollback)', async () => {
    const { ports, receiptsRef } = makePorts({
      status: { imagePresent: true, canRun: true },
      initialReceipts: [{
        image: 'zavorth-sandbox:latest',
        language: 'javascript',
        provisionedAt: '2026-10-01T00:00:00.000Z',
        probe: { ok: true, detail: 'probe ok' },
        decidedBy: 'system_config',
      }],
    });
    const subsystem = makeSubsystem(ports);
    const snapshot = subsystem.snapshot();
    // A post-snapshot provision landed in the ledger (the python box).
    (ports.ledger as { append(receipt: SandboxProvisioningReceipt): void }).append({
      image: 'zavorth-sandbox-python:latest',
      language: 'python',
      provisionedAt: '2026-10-22T12:00:00.000Z',
      probe: { ok: true, detail: 'probe ok' },
      decidedBy: 'system_config',
    });
    await subsystem.restore(snapshot);
    const images = receiptsRef().map((entry) => entry.image);
    expect(images).toEqual(['zavorth-sandbox:latest']);
  });

  it('the ledger persists honestly on disk and fails closed when corrupt', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-s7-ledger-'));
    try {
      const ledger = new SandboxProvisioningLedger({ directory: tempDir });
      expect(ledger.list()).toEqual([]);
      ledger.append({
        image: 'zavorth-sandbox:latest',
        language: 'javascript',
        provisionedAt: '2026-10-22T12:00:00.000Z',
        probe: { ok: true, detail: 'probe ok' },
        decidedBy: 'test',
      });
      // Replaces (no duplicate) on the same image.
      ledger.append({
        image: 'zavorth-sandbox:latest',
        language: 'javascript',
        provisionedAt: '2026-10-22T13:00:00.000Z',
        probe: { ok: true, detail: 'probe ok 2' },
        decidedBy: 'test',
      });
      expect(ledger.list()).toHaveLength(1);
      const fresh = new SandboxProvisioningLedger({ directory: tempDir });
      expect(fresh.list()).toHaveLength(1);
      const removed = fresh.remove('zavorth-sandbox:latest');
      expect(removed).not.toBeNull();
      expect(fresh.list()).toEqual([]);
      expect(new SandboxProvisioningLedger({ directory: tempDir }).list()).toEqual([]);

      fs.writeFileSync(
        path.join(tempDir, 'sandbox-provisioning-ledger.json'),
        '{not-json',
        'utf8',
      );
      expect(() => new SandboxProvisioningLedger({ directory: tempDir }).list()).toThrow(
        'ledger is unreadable',
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
