import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { McpConfigDiscoverySource } from '../../../src/infrastructure/discovery/McpConfigDiscoverySource.js';
import type { WorkerDiscoveryHit } from '../../../src/domain/ecosystem/application/SkillWorkerDiscoveryService.js';

function hit(overrides: Partial<WorkerDiscoveryHit> = {}): WorkerDiscoveryHit {
  return {
    kind: 'worker-candidate',
    id: 'demo-mcp',
    label: 'MCP worker',
    adapter: 'mcp',
    command: 'demo-mcp-server',
    endpoint: null,
    root: null,
    evidence: ['MCP config .mcp.json server=demo-mcp'],
    score: 0.7,
    alreadyRegistered: false,
    registerPreview: 'agent_manager register target=demo-mcp-server (preview)',
    ...overrides,
  };
}

describe('McpConfigDiscoverySource (discovery P1.b.2)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mcp-config-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('maps command-based MCP servers through the existing config discovery', async () => {
    fs.writeFileSync(
      path.join(tempDir, '.mcp.json'),
      JSON.stringify({ mcpServers: { 'demo-mcp': { command: 'demo-mcp-server' } } }),
      'utf8',
    );

    const source = new McpConfigDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.warnings).toEqual([]);
    expect(result.candidates).toHaveLength(1);
    const candidate = result.candidates[0];
    expect(candidate?.sourceKind).toBe('mcp-config');
    expect(candidate?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(candidate?.evidence[0]).toContain('MCP config .mcp.json server=demo-mcp');
    expect((candidate?.rawManifest as WorkerDiscoveryHit | undefined)?.command).toBe('demo-mcp-server');
  });

  it('maps URL-based MCP servers with their endpoint as the transport anchor', async () => {
    fs.writeFileSync(
      path.join(tempDir, '.mcp.json'),
      JSON.stringify({ mcpServers: { remote: { url: 'http://localhost:9000/sse' } } }),
      'utf8',
    );

    const source = new McpConfigDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.candidates).toHaveLength(1);
    const raw = result.candidates[0]?.rawManifest as WorkerDiscoveryHit | undefined;
    expect(raw?.adapter).toBe('http');
    expect(raw?.endpoint).toBe('http://localhost:9000/sse');
  });

  it('keeps only MCP worker hits from the shared scan', async () => {
    const source = new McpConfigDiscoverySource({
      discovery: {
        scanWorkerCandidates: () => [
          hit({
            id: 'demo-cli',
            label: 'CLI worker',
            adapter: 'cli',
            evidence: ['package.json bin in .'],
          }),
          hit(),
        ],
      },
    });

    const result = await source.collect();
    expect(result.candidates).toHaveLength(1);
    expect((result.candidates[0]?.rawManifest as WorkerDiscoveryHit).label).toBe('MCP worker');
  });

  it('degrades a throwing scan into a warning, never a rejection', async () => {
    const source = new McpConfigDiscoverySource({
      discovery: {
        scanWorkerCandidates: () => {
          throw new Error('workspace unreadable');
        },
      },
    });

    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('mcp config scan failed: workspace unreadable');
  });

  it('returns a clean empty collection when no mcp config exists', async () => {
    const source = new McpConfigDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual([]);
  });
});
