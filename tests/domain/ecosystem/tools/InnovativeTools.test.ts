import fs from 'fs';
import os from 'os';
import path from 'path';
import { ZavorthMcpMarketplaceTool } from '../../../../src/domain/ecosystem/tools/ZavorthMcpMarketplaceTool';
import { ZavorthAgentGovernanceTool } from '../../../../src/domain/ecosystem/tools/ZavorthAgentGovernanceTool';
import { ZavorthRagBuilderTool } from '../../../../src/domain/ecosystem/tools/ZavorthRagBuilderTool';
import { ZavorthAgentEvalTool } from '../../../../src/domain/ecosystem/tools/ZavorthAgentEvalTool';
import { ZavorthPrivacyVaultTool } from '../../../../src/domain/ecosystem/tools/ZavorthPrivacyVaultTool';

describe('ZavorthMcpMarketplaceTool', () => {
  function configuredEntries(): import('../../../../src/domain/ecosystem/mcp/McpManifest.ts').ResolvedMcpServerManifestEntry[] {
    return [
      {
        id: 'filesystem',
        enabled: true,
        transport: 'stdio',
        command: 'npx.cmd',
        args: ['-y', 'server-filesystem'],
        env: {},
        allowedEnv: ['PATH'],
        url: null,
        headers: {},
        headerRefs: {},
        capability: 'filesystem',
      },
      {
        id: 'remote-api',
        enabled: true,
        transport: 'streamable-http',
        command: null,
        args: [],
        env: {},
        allowedEnv: [],
        url: 'https://mcp.example.com/mcp',
        headers: {},
        headerRefs: {},
      },
    ];
  }

  let registryDir: string;
  let tool: ZavorthMcpMarketplaceTool;

  beforeEach(() => {
    registryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-'));
    tool = new ZavorthMcpMarketplaceTool({
      registryDir,
      manifestLoader: { load: configuredEntries },
    });
  });

  afterEach(() => {
    fs.rmSync(registryDir, { recursive: true, force: true });
  });

  it('exposes correct name', () => { expect(tool.name).toBe('zavorth_mcp_marketplace'); });
  it('returns error without action', async () => { expect(await tool.execute({})).toContain('Error'); });

  it('lists only real sources — no fabricated catalog', async () => {
    const result = await tool.execute({ action: 'list' });
    expect(result).toContain('filesystem');
    expect(result).toContain('remote-api');
    expect(result).toContain('source: configured');
    // Zero-fabrication proofs: the pre-F4 invented catalog and metrics are gone.
    expect(result).not.toContain('GitHub');
    expect(result).not.toContain('Brave Search');
    expect(result).not.toContain('⭐');
    expect(result).not.toContain('⬇️');
  });

  it('searches configured servers by real fields', async () => {
    const result = await tool.execute({ action: 'search', query: 'filesystem' });
    expect(result).toContain('filesystem');
    const empty = await tool.execute({ action: 'search', query: 'totally-unknown-server' });
    expect(empty).toContain('No MCP servers found');
  });

  it('gets server info with real provenance and no invented metrics', async () => {
    const result = await tool.execute({ action: 'info', server_id: 'filesystem' });
    expect(result).toContain('Source: configured');
    expect(result).toContain('Transport: stdio');
    expect(result).toContain('npx.cmd');
    expect(result).not.toContain('Rating');
    expect(result).not.toContain('Downloads');
  });

  it('returns error for non-existent server', async () => {
    expect(await tool.execute({ action: 'info', server_id: 'nonexistent' })).toContain('not found');
  });

  it('lists categories from real entries', async () => {
    const result = await tool.execute({ action: 'categories' });
    expect(result).toContain('filesystem');
    expect(result).toContain('uncategorized');
  });

  it('installs for real (manifest write + runtime reload) and lists installed', async () => {
    const full = new ZavorthMcpMarketplaceTool({
      registryDir,
      manifestLoader: { load: configuredEntries },
      manifestWriter: {
        writeEntry: () => ({ ok: true as const, manifestPath: 'config/mcp-servers.json', mode: 'added' as const, id: 'filesystem' }),
        disableEntry: () => ({ ok: true as const, manifestPath: 'config/mcp-servers.json', mode: 'updated' as const, id: 'filesystem' }),
      },
      runtime: {
        reloadServer: async () => ({ ok: true, toolCount: 3, toolNames: ['read_file', 'write_file', 'list_directory'], error: null }),
        healthProbe: async () => ({}),
      },
    });
    const install = await full.execute({ action: 'install', server_id: 'filesystem' });
    expect(install).toContain('install record confirmed');
    expect(install).toContain('Connected: 3 tool(s)');

    const installed = await full.execute({ action: 'installed' });
    expect(installed).toContain('filesystem');
  });

  it('uninstalls for real (record removed + manifest entry disabled)', async () => {
    const full = new ZavorthMcpMarketplaceTool({
      registryDir,
      manifestLoader: { load: configuredEntries },
      manifestWriter: {
        writeEntry: () => ({ ok: true as const, manifestPath: 'config/mcp-servers.json', mode: 'added' as const, id: 'filesystem' }),
        disableEntry: () => ({ ok: true as const, manifestPath: 'config/mcp-servers.json', mode: 'updated' as const, id: 'filesystem' }),
      },
      runtime: {
        reloadServer: async () => ({ ok: true, toolCount: 3, toolNames: ['read_file', 'write_file', 'list_directory'], error: null }),
        healthProbe: async () => ({}),
      },
    });
    await full.execute({ action: 'install', server_id: 'filesystem' });
    const uninstall = await full.execute({ action: 'uninstall', server_id: 'filesystem' });
    expect(uninstall).toContain('install record removed');
  });

  it('shows operator catalog entries with auditable provenance for curated metrics', async () => {
    const operatorCatalogPath = path.join(registryDir, 'mcp-catalog.json');
    fs.writeFileSync(
      operatorCatalogPath,
      JSON.stringify([
        {
          id: 'curated-api',
          name: 'Curated API',
          description: 'Operator curated MCP entry.',
          category: 'operator',
          downloads: 42,
          rating: 4.5,
          verified: true,
        },
      ]),
      'utf8',
    );
    const curatedTool = new ZavorthMcpMarketplaceTool({
      registryDir,
      manifestLoader: { load: () => [] },
      operatorCatalogPath,
    });

    const info = await curatedTool.execute({ action: 'info', server_id: 'curated-api' });
    expect(info).toContain('Source: operator-catalog');
    expect(info).toContain('Rating (operator catalog): 4.5/5');
    expect(info).toContain('Downloads (operator catalog): 42');

    const list = await curatedTool.execute({ action: 'list' });
    expect(list).toContain('curated-api');
  });

  it('ignores invalid operator catalog entries (fail-loud warning, rest loads)', async () => {
    const operatorCatalogPath = path.join(registryDir, 'mcp-catalog.json');
    fs.writeFileSync(
      operatorCatalogPath,
      JSON.stringify([{ id: 'valid-entry', name: 'Valid' }, { name: 'missing-id' }]),
      'utf8',
    );
    const curatedTool = new ZavorthMcpMarketplaceTool({
      registryDir,
      manifestLoader: { load: () => [] },
      operatorCatalogPath,
    });

    const list = await curatedTool.execute({ action: 'list' });
    expect(list).toContain('valid-entry');
    expect(list).not.toContain('missing-id');
  });

  it('checks updates over real records only', async () => {
    const result = await tool.execute({ action: 'check_updates' });
    expect(result).toBeTruthy();
  });

  it('returns error for invalid action', async () => { expect(await tool.execute({ action: 'dance' })).toContain('invalid'); });
});

describe('ZavorthAgentGovernanceTool', () => {
  let tool: ZavorthAgentGovernanceTool;
  let tempDir: string;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-')); tool = new ZavorthAgentGovernanceTool({ storageDir: tempDir }); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  it('exposes correct name', () => { expect(tool.name).toBe('zavorth_agent_governance'); });
  it('returns error without action', async () => { expect(await tool.execute({})).toContain('Error'); });
  it('lists policies', async () => { expect(await tool.execute({ action: 'policy_list' })).toContain('GOV-001'); });
  it('checks safe action', async () => {
    const result = await tool.execute({ action: 'check', action_to_check: 'read file', risk_level: 'low' });
    expect(result).toContain('PASS');
  });
  it('blocks destructive action', async () => {
    const result = await tool.execute({ action: 'check', action_to_check: 'delete all files', risk_level: 'high' });
    expect(result).toContain('BLOCKED');
  });
  it('checks EU AI Act compliance', async () => {
    const result = await tool.execute({ action: 'compliance', compliance_framework: 'eu-ai-act' });
    expect(result).toContain('EU-AI-ACT');
  });
  it('checks GDPR compliance', async () => {
    const result = await tool.execute({ action: 'compliance', compliance_framework: 'gdpr' });
    expect(result).toContain('GDPR');
  });
  it('generates safety report', async () => {
    const result = await tool.execute({ action: 'safety_report' });
    expect(result).toContain('Safety Report');
  });
  it('assesses risk', async () => {
    const result = await tool.execute({ action: 'risk_assess', action_to_check: 'rm -rf /' });
    expect(result).toContain('Risk Assessment');
  });
  it('adds custom policy', async () => {
    const result = await tool.execute({ action: 'policy_add', policy_name: 'Custom Policy', category: 'safety' });
    expect(result).toContain('added');
  });
  it('removes policy', async () => {
    const result = await tool.execute({ action: 'policy_remove', policy_id: 'GOV-001' });
    expect(result).toContain('removed');
  });
  it('logs behavior', async () => {
    const result = await tool.execute({ action: 'behavior_log', agent_id: 'test-agent', details: 'Test log' });
    expect(result).toContain('logged');
  });
  it('gets audit log', async () => {
    await tool.execute({ action: 'check', action_to_check: 'test action', risk_level: 'low' });
    const result = await tool.execute({ action: 'audit' });
    expect(result).toContain('Audit Log');
  });
});

describe('ZavorthRagBuilderTool', () => {
  let tool: ZavorthRagBuilderTool;
  let tempDir: string;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rag-')); tool = new ZavorthRagBuilderTool({ storageDir: tempDir }); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  it('exposes correct name', () => { expect(tool.name).toBe('zavorth_rag_builder'); });
  it('returns error without action', async () => { expect(await tool.execute({})).toContain('Error'); });
  it('ingests a file', async () => {
    const filePath = path.join(tempDir, 'test.txt');
    fs.writeFileSync(filePath, 'TypeScript is a typed superset of JavaScript. It compiles to plain JavaScript.');
    const result = await tool.execute({ action: 'ingest', source_path: filePath });
    expect(result).toContain('Ingested');
  });
  it('queries after ingest', async () => {
    const filePath = path.join(tempDir, 'test.txt');
    fs.writeFileSync(filePath, 'TypeScript is a typed superset of JavaScript. It compiles to plain JavaScript.');
    await tool.execute({ action: 'ingest', source_path: filePath });
    const result = await tool.execute({ action: 'query', query: 'TypeScript' });
    expect(result).toContain('RAG Query');
  });
  it('lists sources', async () => {
    const filePath = path.join(tempDir, 'test.txt');
    fs.writeFileSync(filePath, 'Test content for RAG.');
    await tool.execute({ action: 'ingest', source_path: filePath });
    const result = await tool.execute({ action: 'list_sources' });
    expect(result).toContain('RAG Sources');
  });
  it('gets stats', async () => {
    const result = await tool.execute({ action: 'stats' });
    expect(result).toContain('RAG Pipeline Stats');
  });
  it('configures chunk size', async () => {
    const result = await tool.execute({ action: 'configure', chunk_size: 256 });
    expect(result).toContain('256');
  });
  it('deletes a source', async () => {
    const filePath = path.join(tempDir, 'delete_me.txt');
    fs.writeFileSync(filePath, 'Delete this content.');
    await tool.execute({ action: 'ingest', source_path: filePath });
    const result = await tool.execute({ action: 'delete_source', source_path: 'delete_me' });
    expect(result).toContain('Deleted');
  });
  it('returns error for query without ingest', async () => {
    const result = await tool.execute({ action: 'query', query: 'nothing' });
    expect(result).toContain('No results');
  });
});

describe('ZavorthAgentEvalTool', () => {
  let tool: ZavorthAgentEvalTool;
  let tempDir: string;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-')); tool = new ZavorthAgentEvalTool({ storageDir: tempDir }); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  it('exposes correct name', () => { expect(tool.name).toBe('zavorth_agent_eval'); });
  it('returns error without action', async () => { expect(await tool.execute({})).toContain('Error'); });
  it('lists tasks', async () => { expect(await tool.execute({ action: 'list_tasks' })).toContain('EVAL-'); });
  it('lists tasks by category', async () => {
    const result = await tool.execute({ action: 'list_tasks', category: 'coding' });
    expect(result).toContain('coding');
  });
  it('adds a custom task', async () => {
    const result = await tool.execute({ action: 'add_task', name: 'Custom Test', input: 'test input', expected_output: 'test output', category: 'custom' });
    expect(result).toContain('added');
  });
  it('runs evaluation', async () => {
    const result = await tool.execute({ action: 'run', eval_name: 'Test Eval', max_tasks: 3 });
    expect(result).toContain('completed');
    expect(result).toContain('Passed');
    expect(result).toContain('dryRun=true');
    expect(result).toContain('liveLlmEval=false');
    expect(result).toContain('claimsLiveIntelligence=false');
  });
  it('generates report', async () => {
    await tool.execute({ action: 'run', eval_name: 'Report Test', max_tasks: 2 });
    const result = await tool.execute({ action: 'report' });
    expect(result).toContain('Evaluation Report');
    expect(result).toContain('dryRun=true');
  });
  it('compares reports', async () => {
    await tool.execute({ action: 'run', eval_name: 'Run 1', max_tasks: 2 });
    await tool.execute({ action: 'run', eval_name: 'Run 2', max_tasks: 2 });
    const result = await tool.execute({ action: 'compare' });
    expect(result).toContain('Comparison');
    expect(result).toContain('dryRun=true');
  });
  it('exports report', async () => {
    await tool.execute({ action: 'run', eval_name: 'Export Test', max_tasks: 1 });
    const result = await tool.execute({ action: 'export' });
    expect(result).toContain('exported');
    expect(result).toContain('dryRun=true');
    const exported = fs.readdirSync(tempDir).find((name) => name.startsWith('report_') && name.endsWith('.json'));
    expect(exported).toBeTruthy();
    const payload = JSON.parse(fs.readFileSync(path.join(tempDir, exported!), 'utf8'));
    expect(payload.dryRun).toBe(true);
    expect(payload.liveLlmEval).toBe(false);
    expect(payload.claimsLiveIntelligence).toBe(false);
  });
  it('imports tasks', async () => {
    const tasks = JSON.stringify([{ name: 'Imported', input: 'test', expected_output: 'result' }]);
    const result = await tool.execute({ action: 'import_tasks', tasks_json: tasks });
    expect(result).toContain('Imported 1');
  });
});

describe('ZavorthPrivacyVaultTool', () => {
  let tool: ZavorthPrivacyVaultTool;
  let tempDir: string;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-')); tool = new ZavorthPrivacyVaultTool({ storageDir: tempDir }); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  it('exposes correct name', () => { expect(tool.name).toBe('zavorth_privacy_vault'); });
  it('returns error without action', async () => { expect(await tool.execute({})).toContain('Error'); });
  it('stores a secret', async () => {
    const result = await tool.execute({ action: 'store', name: 'GitHub Token', value: 'ghp_xxx', category: 'api_key' });
    expect(result).toContain('stored');
  });
  it('retrieves a secret', async () => {
    await tool.execute({ action: 'store', name: 'Test Key', value: 'secret123', category: 'api_key' });
    const list = await tool.execute({ action: 'list' });
    const idMatch = list.match(/vault_\w+/);
    expect(idMatch).toBeTruthy();
    const result = await tool.execute({ action: 'retrieve', secret_id: idMatch![0] });
    expect(result).toContain('secret123');
  });
  it('lists vault entries', async () => {
    await tool.execute({ action: 'store', name: 'Key 1', value: 'val1' });
    await tool.execute({ action: 'store', name: 'Key 2', value: 'val2' });
    const result = await tool.execute({ action: 'list' });
    expect(result).toContain('2');
  });
  it('deletes a secret', async () => {
    await tool.execute({ action: 'store', name: 'Delete Me', value: 'temp' });
    const list = await tool.execute({ action: 'list' });
    const idMatch = list.match(/vault_\w+/);
    const result = await tool.execute({ action: 'delete', secret_id: idMatch![0] });
    expect(result).toContain('deleted');
  });
  it('rotates a secret', async () => {
    await tool.execute({ action: 'store', name: 'Rotate Me', value: 'old_pass' });
    const list = await tool.execute({ action: 'list' });
    const idMatch = list.match(/vault_\w+/);
    const result = await tool.execute({ action: 'rotate', secret_id: idMatch![0], new_value: 'new_pass' });
    expect(result).toContain('rotated');
  });
  it('searches vault', async () => {
    await tool.execute({ action: 'store', name: 'GitHub Token', value: 'ghp_xxx' });
    const result = await tool.execute({ action: 'search', query: 'github' });
    expect(result).toContain('GitHub');
  });
  it('gets audit log', async () => {
    await tool.execute({ action: 'store', name: 'Audit Test', value: 'test' });
    const result = await tool.execute({ action: 'audit_log' });
    expect(result).toContain('Audit Log');
  });
  it('exports vault metadata', async () => {
    await tool.execute({ action: 'store', name: 'Export Test', value: 'test' });
    const result = await tool.execute({ action: 'export' });
    expect(result).toContain('exported');
  });
  it('handles expiration', async () => {
    const result = await tool.execute({ action: 'store', name: 'Expiring', value: 'temp', expires_in_days: 0 });
    expect(result).toContain('expires');
  });
  it('returns error for non-existent retrieve', async () => {
    const result = await tool.execute({ action: 'retrieve', secret_id: 'nonexistent' });
    expect(result).toContain('not found');
  });
});
