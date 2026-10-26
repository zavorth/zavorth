import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { WorkspaceManifestDiscoverySource } from '../../../src/infrastructure/discovery/WorkspaceManifestDiscoverySource.js';
import type { WorkerDiscoveryHit } from '../../../src/domain/ecosystem/application/SkillWorkerDiscoveryService.js';

function hit(overrides: Partial<WorkerDiscoveryHit> = {}): WorkerDiscoveryHit {
  return {
    kind: 'worker-candidate',
    id: 'demo-cli',
    label: 'CLI worker',
    adapter: 'cli',
    command: 'demo-cli',
    endpoint: null,
    root: '/workspace/demo',
    evidence: ['package.json bin in .'],
    score: 0.65,
    alreadyRegistered: false,
    registerPreview: 'agent_manager register target=/workspace/demo (preview)',
    ...overrides,
  };
}

describe('WorkspaceManifestDiscoverySource (discovery P1.b.2)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ws-manifest-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('maps real package.json bin hits through the existing workspace scan', async () => {
    fs.writeFileSync(
      path.join(tempDir, 'package.json'),
      JSON.stringify({ name: 'demo-pack', bin: { 'demo-cli': './bin/demo.js' } }),
      'utf8',
    );

    const source = new WorkspaceManifestDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.warnings).toEqual([]);
    expect(result.candidates).toHaveLength(1);
    const candidate = result.candidates[0];
    expect(candidate?.sourceKind).toBe('workspace-manifest');
    expect(candidate?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(candidate?.evidence[0]).toContain('package.json bin');
    expect((candidate?.rawManifest as WorkerDiscoveryHit | undefined)?.command).toBe('demo-cli');
  });

  it('maps agent identity markers through the existing workspace scan', async () => {
    fs.writeFileSync(path.join(tempDir, 'AGENTS.md'), '# Demo agent project', 'utf8');

    const source = new WorkspaceManifestDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.evidence[0]).toContain('AGENTS.md');
  });

  it('leaves MCP config hits to the mcp-config source', async () => {
    const source = new WorkspaceManifestDiscoverySource({
      discovery: {
        scanWorkerCandidates: () => [
          hit(),
          hit({
            id: 'demo-mcp',
            label: 'MCP worker',
            adapter: 'mcp',
            command: 'demo-mcp-server',
            evidence: ['MCP config .mcp.json server=demo-mcp'],
          }),
        ],
      },
    });

    const result = await source.collect();
    expect(result.candidates).toHaveLength(1);
    const labels = result.candidates.map((candidate) => (candidate.rawManifest as WorkerDiscoveryHit).label);
    expect(labels).toEqual(['CLI worker']);
  });

  it('skips unanchored hits fail-closed with a receipt', async () => {
    const source = new WorkspaceManifestDiscoverySource({
      discovery: {
        scanWorkerCandidates: () => [
          hit({ id: 'ghost', label: 'Agent project', command: null, endpoint: null, root: null }),
        ],
      },
    });

    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual(['workspace scan skipped 1 unanchored candidate(s) fail-closed']);
  });

  it('preserves hit evidence and synthesizes a receipt when evidence is empty', async () => {
    const source = new WorkspaceManifestDiscoverySource({
      discovery: {
        scanWorkerCandidates: () => [hit({ evidence: ['marker found'] }), hit({ id: 'quiet', evidence: [] })],
      },
    });

    const result = await source.collect();
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0]?.evidence).toEqual(['marker found']);
    expect(result.candidates[1]?.evidence).toHaveLength(1);
    expect(result.candidates[1]?.evidence[0]).toContain('found by workspace scan');
  });

  it('degrades a throwing scan into a warning, never a rejection', async () => {
    const source = new WorkspaceManifestDiscoverySource({
      discovery: {
        scanWorkerCandidates: () => {
          throw new Error('disk unavailable');
        },
      },
    });

    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('workspace manifest scan failed: disk unavailable');
  });
});
