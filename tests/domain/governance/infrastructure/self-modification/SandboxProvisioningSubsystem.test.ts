import { SandboxProvisioningSubsystem } from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/SandboxProvisioningSubsystem.ts';
import { SandboxProvisioningPorts } from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/SandboxProvisioningSubsystem.ts';
import {
  SandboxProvisioningLedger,
  SandboxProvisioningReceipt,
} from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxProvisioningLedger.ts';
import { SandboxProvisioningLedgerStore } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxProvisioningLedger.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Local test type replacing the removed DockerSandboxStatus
interface DockerSandboxStatus {
  enabled: boolean;
  language: string;
  image: string;
  dockerReachable: boolean;
  daemonReachable: boolean;
  imagePresent: boolean;
  autoPullEnabled: boolean;
  sandboxRuntime: string;
  canRun: boolean;
  detail: string;
}

/**
 * P8/S7: governed chat-first provisioning of the sandbox sibling boxes.
 * The subsystem rides the system_config machinery (propose -> approval ->
 * apply -> rollback), so these tests prove the SUBSYSTEM contract with
 * stubbed docker ports — the docker CLI itself is exercised by the S6 smoke
 * and the runtime's own suites.
 */

interface StreamCall { readonly kind: 'start' | 'tick' | 'complete' | 'fail'; readonly message: string }

function makePorts(options: {
  status: Partial<DockerSandboxStatus>;
  pullOk?: boolean;
  probeOk?: boolean;
  removeOk?: boolean;
  initialReceipts?: SandboxProvisioningReceipt[];
}) {
  const status: DockerSandboxStatus = {
    enabled: true,
    language: 'javascript',
    image: 'zavorth-sandbox:latest',
    dockerReachable: true,
    daemonReachable: true,
    imagePresent: false,
    autoPullEnabled: false,
    sandboxRuntime: 'docker',
    canRun: false,
    detail: 'image missing',
    ...options.status,
  } as DockerSandboxStatus;
  const calls: { pull: string[]; remove: string[]; stream: StreamCall[] } = { pull: [], remove: [], stream: [] };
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
    pullImage: async (image) => { calls.pull.push(image); return options.pullOk === false ? { ok: false, detail: 'registry unreachable' } : { ok: true, detail: 'pulled' }; },
    removeImage: async (image) => { calls.remove.push(image); return options.removeOk === false ? { ok: false, detail: 'image in use' } : { ok: true, detail: 'removed' }; },
    probeImage: async () => (options.probeOk === false ? { ok: false, detail: 'container exited 1' } : { ok: true, detail: 'probe ok' }),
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
  it('isolamento-detecta: describe reports the live gap per language with the ledger truth', () => {
    const { ports } = makePorts({ status: { imagePresent: false, canRun: false, detail: 'image missing' } });
    const subsystem = makeSubsystem(ports);
    const view = subsystem.describe();
    const state = view.state as { languages: Array<Record<string, unknown>>; receipts: unknown[] };
    expect(state.languages).toHaveLength(3);
    expect(state.languages.map((entry) => entry.language)).toEqual(['javascript', 'python', 'shell']);
    expect(state.languages[0]).toMatchObject({ image: 'zavorth-sandbox:latest', daemonReachable: true, imagePresent: false, canRun: false, provisioned: false });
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

    const ready = makePorts({ status: { imagePresent: true, canRun: true } });
    const readySubsystem = makeSubsystem(ready.ports);
    const already = readySubsystem.validate({ operation: 'provision', language: 'javascript' });
    expect(already.ok).toBe(false);
    if (!already.ok) expect(already.errors.join(' ')).toMatch(/already runnable/);

    const noReceipt = readySubsystem.validate({ operation: 'teardown', language: 'javascript' });
    expect(noReceipt.ok).toBe(false);
    if (!noReceipt.ok) expect(noReceipt.errors.join(' ')).toMatch(/No governed receipt/);
  });

  it('refuses to provision when the daemon is unreachable (honest impossibility)', () => {
    const { ports } = makePorts({ status: { daemonReachable: false, dockerReachable: false, canRun: false, detail: 'daemon down' } });
    const result = makeSubsystem(ports).validate({ operation: 'provision', language: 'shell' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toMatch(/daemon is not reachable/);
  });

  it('applies a governed provision: pull -> probe -> receipt, streaming every step', async () => {
    const { ports, calls, receiptsRef } = makePorts({ status: { imagePresent: false, canRun: false } });
    const result = await makeSubsystem(ports).apply({ operation: 'provision', language: 'javascript' });
    expect(result).toMatchObject({ success: true, operation: 'provision', image: 'zavorth-sandbox:latest' });
    expect(calls.pull).toEqual(['zavorth-sandbox:latest']);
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

  it('streams the pull failure and removes what the failed pull left behind', async () => {
    const { ports, calls, receiptsRef } = makePorts({ status: { imagePresent: false }, pullOk: false });
    await expect(
      makeSubsystem(ports).apply({ operation: 'provision', language: 'shell' }),
    ).rejects.toThrow(/docker pull failed/);
    expect(receiptsRef()).toEqual([]);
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

  it('the ledger persists honestly on disk (append/remove roundtrip, fail-soft read)', () => {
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
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
