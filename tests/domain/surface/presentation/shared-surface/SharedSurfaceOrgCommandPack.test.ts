import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IMessageContext } from '../../../../../src/contracts/core/IMessageBroker.js';
import { SharedSurfaceOrgCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceOrgCommandPack.js';

function createCtx(replies: string[]): IMessageContext {
  return {
    reply: async (text: string) => {
      replies.push(text);
    },
    userId: 'test-operator',
    platform: 'telegram',
  } as unknown as IMessageContext;
}

describe('SharedSurfaceOrgCommandPack', () => {
  let storageRoot: string;
  let pack: SharedSurfaceOrgCommandPack;

  beforeEach(() => {
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'org-pack-test-'));
    pack = new SharedSurfaceOrgCommandPack({ storageRoot });
  });

  afterEach(() => {
    try {
      fs.rmSync(storageRoot, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  });

  it('ignores commands that are not /org', async () => {
    const replies: string[] = [];
    const handled = await pack.maybeHandle(createCtx(replies), '/status', '');

    expect(handled).toBe(false);
    expect(replies).toEqual([]);
  });

  it('shows help for /org without a subcommand', async () => {
    const replies: string[] = [];
    const handled = await pack.maybeHandle(createCtx(replies), '/org', '');

    expect(handled).toBe(true);
    expect(replies[0]).toContain('Organization Management');
  });

  it('creates an organization and renders the chart by name and by id', async () => {
    const replies: string[] = [];
    const ctx = createCtx(replies);

    const created = await pack.maybeHandle(ctx, '/org', 'create Acme');
    expect(created).toBe(true);
    expect(replies[0]).toContain('Organization created');

    const idMatch = replies[0].match(/ID:\s*(\S+)/);
    expect(idMatch).not.toBeNull();
    const orgId = idMatch![1];

    const chartedById = await pack.maybeHandle(ctx, '/org', `chart ${orgId}`);
    expect(chartedById).toBe(true);
    expect(replies[1]).toContain(orgId);

    // The organization name resolves to the same organization — no id copying.
    const chartedByName = await pack.maybeHandle(ctx, '/org', 'chart Acme');
    expect(chartedByName).toBe(true);
    expect(replies[2]).toContain(orgId);
  });

  it('rejects creating an organization that already exists', async () => {
    const replies: string[] = [];
    const ctx = createCtx(replies);

    await pack.maybeHandle(ctx, '/org', 'create Acme');
    const duplicate = await pack.maybeHandle(ctx, '/org', 'create Acme');

    expect(duplicate).toBe(true);
    expect(replies[1]).toContain('already exists');
  });

  it('lists available organizations when the reference is unknown', async () => {
    const replies: string[] = [];
    await pack.maybeHandle(createCtx(replies), '/org', 'create Acme');
    const missing = await pack.maybeHandle(createCtx(replies), '/org', 'chart Zeta');

    expect(missing).toBe(true);
    expect(replies[1]).toContain('not found');
    expect(replies[1]).toContain('Acme');
  });

  it('creates a role through /org role', async () => {
    const replies: string[] = [];
    const ctx = createCtx(replies);

    await pack.maybeHandle(ctx, '/org', 'create Acme');
    const role = await pack.maybeHandle(ctx, '/org', 'role Acme "Security Auditor"');

    expect(role).toBe(true);
    expect(replies[1]).toContain('Security Auditor');
  });

  it('updates reporting lines through chat-first /org hierarchy', async () => {
    const replies: string[] = [];
    const ctx = createCtx(replies);

    await pack.maybeHandle(ctx, '/org', 'create Acme');
    await pack.maybeHandle(ctx, '/org', 'role Acme "Lead Developer"');
    await pack.maybeHandle(ctx, '/org', 'role Acme Designer');

    const updated = await pack.maybeHandle(ctx, '/org', 'hierarchy Acme Designer reports to "Lead Developer"');

    expect(updated).toBe(true);
    expect(replies[3]).toContain('Reporting lines updated');
  });

  it('reports missing arguments with usage', async () => {
    const replies: string[] = [];
    const handled = await pack.maybeHandle(createCtx(replies), '/org', 'create');

    expect(handled).toBe(true);
    expect(replies[0]).toContain('Organization name is required');
  });

  it('renders executor errors without throwing', async () => {
    const replies: string[] = [];
    const handled = await pack.maybeHandle(createCtx(replies), '/org', 'status does-not-exist');

    expect(handled).toBe(true);
    expect(replies[0]).toContain('Error');
  });
});
