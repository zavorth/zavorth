import { afterAll, describe, expect, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CompanionModeCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/CompanionModeCommandDescriptor.js';
import { BrowserControlLease } from '../../../src/domain/ecosystem/tool-runtime/tools/browser/BrowserControlLease.js';

const tempRoots: string[] = [];

function makeDescriptor(): {
  descriptor: CompanionModeCommandDescriptor;
  lease: BrowserControlLease;
  leasePath: string;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-browser-'));
  tempRoots.push(root);
  const leasePath = path.join(root, 'browser-lease.json');
  const lease = new BrowserControlLease({ leasePath });
  return { descriptor: new CompanionModeCommandDescriptor(undefined, lease), lease, leasePath };
}

afterAll(() => {
  for (const dir of tempRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CompanionModeCommandDescriptor browser control (U0.5b.3 human trigger)', () => {
  test('take: the operator acquires control from a free lease', async () => {
    const { descriptor, lease } = makeDescriptor();

    const result = await descriptor.execute({ _: ['browser', 'take'] });

    expect(result.success).toBe(true);
    expect(result.message).toContain('wheel');
    const status = lease.status();
    expect(status.holder).toBe('human');
    expect(status.epoch).toBe(1);
  });

  test('take: the operator preempts an agent-held lease (human sovereignty)', async () => {
    const { descriptor, lease } = makeDescriptor();
    expect(lease.acquire('agent', 'autonomous browsing session')).toBe(true);

    const result = await descriptor.execute({ action: 'browser', browser: 'take' });

    expect(result.success).toBe(true);
    const status = lease.status();
    expect(status.holder).toBe('human');
    expect(status.epoch).toBe(2);
  });

  test('give: hands control back while the operator holds it', async () => {
    const { descriptor, lease } = makeDescriptor();
    lease.humanTakeover();

    const result = await descriptor.execute({ _: ['browser', 'give'] });

    expect(result.success).toBe(true);
    expect(lease.status().holder).toBeNull();
  });

  test('give: honest failure when nobody holds the lease', async () => {
    const { descriptor } = makeDescriptor();

    const result = await descriptor.execute({ _: ['browser', 'give'] });

    expect(result.success).toBe(false);
    expect(result.error).toBe('NOT_HELD_BY_HUMAN');
  });

  test('status: reports holder and epoch in the browser_control payload', async () => {
    const { descriptor, lease } = makeDescriptor();
    lease.acquire('agent');

    const result = await descriptor.execute({ _: ['browser'] });

    expect(result.success).toBe(true);
    const data = result.data as { kind: string; holder: string; epoch: number };
    expect(data.kind).toBe('browser_control');
    expect(data.holder).toBe('agent');
    expect(data.epoch).toBe(1);
  });

  test('status over a corrupt lease fails closed with typed guidance; take re-establishes', async () => {
    const { descriptor, lease, leasePath } = makeDescriptor();
    fs.writeFileSync(leasePath, 'not a lease', 'utf8');

    const corrupt = await descriptor.execute({ _: ['browser', 'status'] });
    expect(corrupt.success).toBe(false);
    expect(corrupt.error).toBe('BROWSER_LEASE_CORRUPT');
    expect(corrupt.message).toContain('/companion browser take');

    const taken = await descriptor.execute({ _: ['browser', 'take'] });
    expect(taken.success).toBe(true);
    expect(lease.status().holder).toBe('human');
  });
});
