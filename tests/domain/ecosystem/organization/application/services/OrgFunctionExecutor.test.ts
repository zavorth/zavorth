import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  executeOrgFunctionCall,
  getOrgFunctionSchemas,
  ORG_FUNCTIONS,
} from '../../../../../../src/domain/ecosystem/organization/application/services/OrgFunctionExecutor.js';
import { OrganizationChartService } from '../../../../../../src/domain/ecosystem/organization/application/services/OrganizationChartService.js';
import { SparkRegistryService } from '../../../../../../src/domain/ecosystem/sparks/application/services/SparkRegistryService.js';

describe('OrgFunctionExecutor', () => {
  let storageRoot: string;

  beforeEach(() => {
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'org-executor-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(storageRoot, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  });

  it('exposes function schemas for all org operations', () => {
    expect(ORG_FUNCTIONS.length).toBe(16);
    expect(getOrgFunctionSchemas()).toEqual(ORG_FUNCTIONS);
    const names = ORG_FUNCTIONS.map((f) => f.name);
    expect(names).toContain('org_create');
    expect(names).toContain('org_add');
    expect(names).toContain('org_role');
    expect(names).toContain('org_hierarchy');
    expect(names).toContain('org_approval_chain_create');
    expect(names).toContain('org_approval_chain_list');
    expect(names).toContain('org_approval_chain_get');
    expect(names).toContain('org_approval_chain_update');
    expect(names).toContain('org_approval_chain_delete');
    expect(names).toContain('org_budget');
    expect(names).toContain('org_chart');
    expect(names).toContain('org_help');
  });

  it('creates an organization with roles and hierarchy in a single call', async () => {
    const created = await executeOrgFunctionCall(
      {
        name: 'org_create',
        arguments: {
          name: 'Acme Corp',
          roles: [
            { name: 'Lead Developer' },
            { name: 'Designer', permissions: ['figma'] },
          ],
          hierarchy: [{ role: 'Designer', reportsTo: ['Lead Developer'] }],
        },
      },
      { storageRoot },
    );

    expect(created.success).toBe(true);
    expect(created.message).toContain('2 role(s)');
    const org = created.data as { id: string; roles: readonly { id: string; name: string }[] };
    const roleNames = org.roles.map((role) => role.name);
    expect(roleNames).toEqual(['Lead Developer', 'Designer']);
    expect(org.roles.every((role) => /^[a-z0-9-]+$/.test(role.id))).toBe(true);

    const members = await executeOrgFunctionCall(
      { name: 'org_members', arguments: { orgId: org.id } },
      { storageRoot },
    );
    expect(members.success).toBe(true);
  });

  it('assigns a spark by role name, creating the role when it does not exist', async () => {
    const sparkRegistry = new SparkRegistryService({
      storageRoot: path.join(storageRoot, 'sparks'),
    });
    sparkRegistry.createSpark({ id: 'spark-1', name: 'Spark One', role: 'Assistant' });
    sparkRegistry.createSpark({ id: 'spark-2', name: 'Spark Two', role: 'Assistant' });
    const orgService = new OrganizationChartService({
      storageRoot: path.join(storageRoot, 'organizations'),
      sparkRegistry: {
        getSpark: async (id: string) => sparkRegistry.getSpark(id),
        updateSpark: async (
          id: string,
          input: { organization?: Parameters<SparkRegistryService['updateSpark']>[1]['organization'] },
        ) => sparkRegistry.updateSpark(id, { organization: input.organization }),
      },
    });
    const executorOptions = { storageRoot, orgService };

    const created = await executeOrgFunctionCall(
      { name: 'org_create', arguments: { name: 'Beta Org', roles: [{ name: 'Lead Developer' }] } },
      executorOptions,
    );
    const orgId = (created.data as { id: string }).id;

    const existing = await executeOrgFunctionCall(
      { name: 'org_add', arguments: { orgId, sparkId: 'spark-1', role: 'Lead Developer' } },
      executorOptions,
    );
    expect(existing.success).toBe(true);
    expect(existing.message).toContain('Lead Developer');
    expect(existing.message).not.toContain('created automatically');

    const auto = await executeOrgFunctionCall(
      { name: 'org_add', arguments: { orgId, sparkId: 'spark-2', role: 'Security Auditor' } },
      executorOptions,
    );
    expect(auto.success).toBe(true);
    expect(auto.message).toContain('created automatically');
    expect((auto.data as { roleCreated: { name: string } | null }).roleCreated?.name).toBe('Security Auditor');

    const members = await executeOrgFunctionCall(
      { name: 'org_members', arguments: { orgId } },
      executorOptions,
    );
    expect(members.success).toBe(true);
    expect((members.data as readonly unknown[]).length).toBe(2);
  });

  it('creates a role through org_role', async () => {
    const created = await executeOrgFunctionCall(
      { name: 'org_create', arguments: { name: 'Gamma Org' } },
      { storageRoot },
    );
    const orgId = (created.data as { id: string }).id;

    const role = await executeOrgFunctionCall(
      { name: 'org_role', arguments: { orgId, name: 'Security Auditor', permissions: ['audit'] } },
      { storageRoot },
    );

    expect(role.success).toBe(true);
    const roleView = role.data as { name: string; permissions: readonly string[] };
    expect(roleView.name).toBe('Security Auditor');
    expect(roleView.permissions).toEqual(['audit']);
  });

  it('updates reporting lines through org_hierarchy', async () => {
    const created = await executeOrgFunctionCall(
      {
        name: 'org_create',
        arguments: {
          name: 'Delta Org',
          roles: [{ name: 'Lead Developer' }, { name: 'Designer' }],
          hierarchy: [{ role: 'Designer', reportsTo: ['Lead Developer'] }],
        },
      },
      { storageRoot },
    );
    const orgId = (created.data as { id: string }).id;

    const updated = await executeOrgFunctionCall(
      {
        name: 'org_hierarchy',
        arguments: {
          orgId,
          entries: [
            { role: 'Designer', reportsTo: [] },
            { role: 'Lead Developer', reportsTo: [] },
          ],
        },
      },
      { storageRoot },
    );

    expect(updated.success).toBe(true);
    const chart = await executeOrgFunctionCall(
      { name: 'org_chart', arguments: { orgId } },
      { storageRoot },
    );
    expect(chart.success).toBe(true);
    const hierarchy = (chart.data as { hierarchy: readonly { roleId: string; reportsTo: readonly string[] }[] }).hierarchy;
    const designer = hierarchy.find((entry) => entry.roleId === 'designer');
    expect(designer?.reportsTo ?? []).toEqual([]);
  });

  it('rejects malformed role and hierarchy input with a clear position', async () => {
    const missingRoleName = await executeOrgFunctionCall(
      { name: 'org_create', arguments: { name: 'Broken Org', roles: [{ description: 'no name' }] } },
      { storageRoot },
    );
    expect(missingRoleName.success).toBe(false);
    expect(missingRoleName.error).toBe('INVALID_STRUCTURE');
    expect(missingRoleName.message).toContain('position 0');
  });

  it('creates an organization without roles (backward compatible)', async () => {
    const result = await executeOrgFunctionCall(
      { name: 'org_create', arguments: { name: 'Plain Org' } },
      { storageRoot },
    );

    expect(result.success).toBe(true);
    expect(result.message).toContain('created successfully');
    expect((result.data as { roles: readonly unknown[] }).roles).toEqual([]);
  });

  it('creates an organization via org_create', async () => {
    const result = await executeOrgFunctionCall(
      { name: 'org_create', arguments: { name: 'Acme Corp', description: 'Test org' } },
      { storageRoot },
    );

    expect(result.success).toBe(true);
    expect(result.message).toContain('Acme Corp');
    const data = result.data as { id?: string; name?: string };
    expect(data.id).toBeDefined();
    expect(data.name).toBe('Acme Corp');
  });

  it('fails org_create without a name', async () => {
    const result = await executeOrgFunctionCall(
      { name: 'org_create', arguments: {} },
      { storageRoot },
    );

    expect(result.success).toBe(false);
    expect(result.error).toBe('MISSING_NAME');
  });

  it('returns chart, members, and status for a created org', async () => {
    const created = await executeOrgFunctionCall(
      { name: 'org_create', arguments: { name: 'Chart Org' } },
      { storageRoot },
    );
    expect(created.success).toBe(true);
    const orgId = (created.data as { id: string }).id;

    const chart = await executeOrgFunctionCall(
      { name: 'org_chart', arguments: { orgId } },
      { storageRoot },
    );
    expect(chart.success).toBe(true);
    expect(chart.message).toContain('Chart Org');

    const members = await executeOrgFunctionCall(
      { name: 'org_members', arguments: { orgId } },
      { storageRoot },
    );
    expect(members.success).toBe(true);
    expect(members.data).toEqual([]);

    const status = await executeOrgFunctionCall(
      { name: 'org_status', arguments: { orgId } },
      { storageRoot },
    );
    expect(status.success).toBe(true);
    expect((status.data as { valid?: boolean }).valid).toBe(true);
  });

  it('sets a budget limit via org_budget for a spark', async () => {
    const created = await executeOrgFunctionCall(
      { name: 'org_create', arguments: { name: 'Budget Org' } },
      { storageRoot },
    );
    const orgId = (created.data as { id: string }).id;

    const result = await executeOrgFunctionCall(
      { name: 'org_budget', arguments: { orgId, target: 'spark', targetId: 'spark-1', satoshis: 50000 } },
      { storageRoot },
    );

    expect(result.success).toBe(true);
    expect(result.message).toContain('50000');
  });

  it('sets a budget limit via org_budget for a role', async () => {
    const created = await executeOrgFunctionCall(
      { name: 'org_create', arguments: { name: 'Budget Org 2', roles: [{ name: 'Lead Developer' }] } },
      { storageRoot },
    );
    const orgId = (created.data as { id: string }).id;
    const roleId = (created.data as { roles: readonly { id: string }[] }).roles[0].id;

    const result = await executeOrgFunctionCall(
      { name: 'org_budget', arguments: { orgId, target: 'role', targetId: roleId, satoshis: 100000 } },
      { storageRoot },
    );

    expect(result.success).toBe(true);
    expect(result.message).toContain('100000');
  });

  it('supports backward-compatible plain storageRoot argument', async () => {
    const result = await executeOrgFunctionCall(
      { name: 'org_help', arguments: {} },
      storageRoot,
    );

    expect(result.success).toBe(true);
    expect(result.message).toContain('org_create');
  });

  it('rejects unknown functions', async () => {
    const result = await executeOrgFunctionCall(
      { name: 'org_unknown', arguments: {} },
      { storageRoot },
    );

    expect(result.success).toBe(false);
    expect(result.error).toBe('UNKNOWN_FUNCTION');
  });

  it('uses injected services when provided', async () => {
    const orgService = new OrganizationChartService({
      storageRoot: path.join(storageRoot, 'organizations'),
    });
    await orgService.ensureInitialized();
    await orgService.createOrganization({
      id: 'injected-org',
      name: 'Injected Org',
      description: '',
      roles: [{ id: 'lead', name: 'Lead', description: 'Lead role' }],
    });

    const members = await executeOrgFunctionCall(
      { name: 'org_members', arguments: { orgId: 'injected-org' } },
      { storageRoot, orgService },
    );

    expect(members.success).toBe(true);
    expect(members.message).toContain('injected-org');
  });
});
