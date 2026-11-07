import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OrgCommandTool } from '../../../../../../src/domain/ecosystem/organization/application/services/OrgCommandTool.js';

describe('OrgCommandTool', () => {
  let storageRoot: string;

  beforeEach(() => {
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'org-tool-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(storageRoot, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  });

  it('is named org_command with JSON parameters', () => {
    const tool = new OrgCommandTool({ storageRoot });
    expect(tool.name).toBe('org_command');
    expect(tool.parameters.type).toBe('object');
    expect(tool.parameters.properties).toHaveProperty('function');
  });

  it('rejects invalid parameters', async () => {
    const tool = new OrgCommandTool({ storageRoot });
    const raw = await tool.execute({ function: 'not-a-function', arguments: {} });
    const parsed = JSON.parse(raw);

    expect(parsed.success).toBe(false);
    expect(parsed.error).toBe('VALIDATION_ERROR');
  });

  it('creates an organization via org_create', async () => {
    const tool = new OrgCommandTool({ storageRoot });
    const raw = await tool.execute({ function: 'org_create', arguments: { name: 'Tool Org' } });
    const parsed = JSON.parse(raw);

    expect(parsed.success).toBe(true);
    expect(parsed.message).toContain('Tool Org');
    expect(parsed.data?.name).toBe('Tool Org');
  });
});
