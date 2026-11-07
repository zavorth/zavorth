import { executeOrgFunctionCall } from '@zavorth/domain/ecosystem/organization/application/services/OrgFunctionExecutor.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('Org Benchmark', () => {
  let storageRoot: string;

  beforeEach(() => {
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-org-'));
  });

  afterEach(() => {
    try { fs.rmSync(storageRoot, { recursive: true, force: true }); } catch {}
  });

  it('creates 100 orgs with roles quickly', async () => {
    const start = Date.now();
    const results = [];

    for (let i = 0; i < 100; i++) {
      const res = await executeOrgFunctionCall(
        { name: 'org_create', arguments: { name: `Bench Org ${i}`, roles: [{ name: 'Lead' }, { name: 'Dev' }] } },
        { storageRoot }
      );
      if (res.success) results.push(res);
    }

    const elapsed = Date.now() - start;
    console.log(`Created ${results.length}/100 orgs in ${elapsed}ms (${Math.round(results.length / elapsed * 1000)} ops/sec)`);
    expect(results.length).toBe(100);
    expect(elapsed).toBeLessThan(20000); // Should complete in under 20 seconds (CI can be slow)
  });

  it('creates 10 orgs with 20 roles each and applies atomic hierarchy', async () => {
    const start = Date.now();
    const orgIds = [];

    for (let i = 0; i < 10; i++) {
      const roles = [];
      for (let r = 0; r < 20; r++) {
        roles.push({ name: 'Role' + r });
      }
      const res = await executeOrgFunctionCall(
        { name: 'org_create', arguments: { name: `Hierarchy Org ${i}`, roles } },
        { storageRoot }
      );
      if (res.success) orgIds.push((res.data as any).id);
    }

    const createElapsed = Date.now() - start;
    console.log(`Created ${orgIds.length} orgs with 20 roles each in ${createElapsed}ms`);

    // Apply atomic hierarchy to each org
    const hStart = Date.now();
    for (const orgId of orgIds) {
      const entries = [];
      for (let r = 1; r < 20; r++) {
        entries.push({ role: `role${r}`, reportsTo: [`role${r - 1}`] });
      }
      await executeOrgFunctionCall(
        { name: 'org_hierarchy', arguments: { orgId, entries } },
        { storageRoot }
      );
    }
    const hElapsed = Date.now() - hStart;
    console.log(`Applied atomic hierarchy to ${orgIds.length} orgs (380 edges total) in ${hElapsed}ms`);
    
    expect(orgIds.length).toBe(10);
  });

  it('creates orgs with budget and approval chain', async () => {
    const start = Date.now();
    const results = [];

    for (let i = 0; i < 50; i++) {
      const orgRes = await executeOrgFunctionCall(
        { name: 'org_create', arguments: { name: `Budget Org ${i}`, roles: [{ name: 'Lead' }, { name: 'Dev' }] } },
        { storageRoot }
      );
      if (!orgRes.success) continue;
      const orgId = (orgRes.data as any).id;

      await executeOrgFunctionCall(
        { name: 'org_budget', arguments: { orgId, target: 'role', targetId: 'lead', satoshis: 100000 } },
        { storageRoot }
      );

      await executeOrgFunctionCall(
        { name: 'org_approval_chain_create', arguments: { orgId, name: 'Deploy', description: 'Deploy approval', entries: [{ sparkId: 'alice', required: true }, { roleId: 'lead', required: true }] } },
        { storageRoot }
      );

      results.push(orgId);
    }

    const elapsed = Date.now() - start;
    console.log(`Created ${results.length} orgs with budget + approval chain in ${elapsed}ms (${Math.round(results.length / elapsed * 1000)} ops/sec)`);
    expect(results.length).toBe(50);
  });
});