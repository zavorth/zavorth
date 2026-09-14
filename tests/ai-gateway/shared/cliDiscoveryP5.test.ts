import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  exportDiscoveryBundle,
  getCliToolDefinition,
  getToolProvenance,
  importDiscoveryBundle,
  isExternalTool,
  listLearnedAliases,
  recordLearnedAlias,
  removeExternalCliToolDefinition,
  resetCliToolsRegistryCache,
  resolveCanonicalToolId,
  saveExternalCliToolDefinition,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliToolsRegistry.js';
import { confirmDynamicCliTool } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js';
import { searchCliToolCandidates } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryOrchestrator.js';
import {
  CLI_DISCOVER_ACTION,
  CLI_DISCOVER_CAPABILITY_ID,
  handleFederatedDiscoveryRequest,
  MeshDiscoveryTransport,
  searchWithFederation,
  type FederatedDiscoveryTransport,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryFederation.js';import {
  registerDiscoverySource,
  unregisterDiscoverySource,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoverySources.js';

const registryOverrideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p5-registry-'));
process.env.ZAVORTH_CLI_TOOLS_PATH = path.join(registryOverrideDir, 'cli-tools.json');

afterAll(() => {
  delete process.env.ZAVORTH_CLI_TOOLS_PATH;
  fs.rmSync(registryOverrideDir, { recursive: true, force: true });
});

beforeEach(() => {
  resetCliToolsRegistryCache();
});

describe('P5 registry v2 with migration', () => {
  it('migrates a v1 plain-map document transparently', () => {
    fs.writeFileSync(
      process.env.ZAVORTH_CLI_TOOLS_PATH as string,
      JSON.stringify({ v1tool: { paths: { config: '.v1tool/config.json' } } }),
      'utf8',
    );
    resetCliToolsRegistryCache();
    expect(getCliToolDefinition('v1tool')?.paths).toEqual({ config: '.v1tool/config.json' });
    expect(listLearnedAliases()).toEqual({});
    expect(getToolProvenance('v1tool')).toBeNull();
  });

  it('writes v2 documents on save', () => {
    expect(saveExternalCliToolDefinition('p5v2tool', { paths: { config: '.x' } })).toBe(true);
    const raw = JSON.parse(fs.readFileSync(process.env.ZAVORTH_CLI_TOOLS_PATH as string, 'utf8'));
    expect(raw.schemaVersion).toBe(2);
    expect(raw.tools['p5v2tool']).toBeDefined();
  });

  it('records provenance alongside the definition', () => {
    saveExternalCliToolDefinition('p5provtool', { paths: { config: '.x' } }, {
      provenance: { source: 'operator-manual', confirmedBy: 'operator', confirmedAt: '2026-01-01T00:00:00.000Z' },
    });
    expect(getToolProvenance('p5provtool')).toEqual({
      source: 'operator-manual',
      confirmedBy: 'operator',
      confirmedAt: '2026-01-01T00:00:00.000Z',
      proposalId: null,
    });
  });
});

describe('P5 learned aliases', () => {
  it('records and resolves aliases, with tool ids winning', () => {
    saveExternalCliToolDefinition('p5canonical', { paths: { config: '.x' } });
    expect(recordLearnedAlias('p5-nickname', 'p5canonical')).toBe(true);
    expect(resolveCanonicalToolId('p5-nickname')).toBe('p5canonical');
    expect(listLearnedAliases()['p5-nickname']).toBe('p5canonical');
  });

  it('refuses self-maps, invalid ids and shadowing real tools', () => {
    expect(recordLearnedAlias('p5canonical', 'p5canonical')).toBe(false);
    expect(recordLearnedAlias('', 'p5canonical')).toBe(false);
    expect(recordLearnedAlias('../../x', 'p5canonical')).toBe(false);
    expect(recordLearnedAlias('claude', 'p5canonical')).toBe(false);
    saveExternalCliToolDefinition('p5shadowed', { paths: { config: '.x' } });
    expect(recordLearnedAlias('p5shadowed', 'p5canonical')).toBe(false);
  });

  it('removing a tool drops its inbound aliases', () => {
    saveExternalCliToolDefinition('p5doomed', { paths: { config: '.x' } });
    expect(recordLearnedAlias('p5-doom-alias', 'p5doomed')).toBe(true);
    expect(removeExternalCliToolDefinition('p5doomed')).toBe(true);
    expect(isExternalTool('p5doomed')).toBe(false);
    expect(listLearnedAliases()['p5-doom-alias']).toBeUndefined();
  });

  it('refuses to remove built-in tools', () => {
    expect(removeExternalCliToolDefinition('claude')).toBe(false);
    expect(removeExternalCliToolDefinition('nope-missing')).toBe(false);
  });
});

describe('P5 export and import', () => {
  it('round-trips tools, aliases and provenance, excluding pins', () => {
    saveExternalCliToolDefinition('p5exptool', { paths: { config: '.x' } }, {
      provenance: { source: 'operator-manual', confirmedBy: 'operator', confirmedAt: '2026-02-02T00:00:00.000Z' },
    });
    recordLearnedAlias('p5-exp-alias', 'p5exptool');
    const bundle = exportDiscoveryBundle();
    expect(bundle.schemaVersion).toBe(2);
    expect(bundle.tools['p5exptool']).toBeDefined();
    expect(bundle.aliases['p5-exp-alias']).toBe('p5exptool');
    expect(JSON.stringify(bundle)).not.toContain('sha256');

    removeExternalCliToolDefinition('p5exptool');
    const result = importDiscoveryBundle(bundle, { mode: 'merge' });
    expect(result.errors).toEqual([]);
    expect(result.imported).toBeGreaterThan(0);
    expect(getCliToolDefinition('p5exptool')).not.toBeNull();
    expect(resolveCanonicalToolId('p5-exp-alias')).toBe('p5exptool');
  });

  it('replace mode clears previous external entries', () => {
    saveExternalCliToolDefinition('p5temp', { paths: { config: '.x' } });
    const bundle = exportDiscoveryBundle();
    delete bundle.tools['p5temp'];
    const result = importDiscoveryBundle(bundle, { mode: 'replace' });
    expect(result.errors).toEqual([]);
    expect(isExternalTool('p5temp')).toBe(false);
  });

  it('rejects malformed bundles', () => {
    expect(importDiscoveryBundle(null).errors.length).toBeGreaterThan(0);
    expect(importDiscoveryBundle({ schemaVersion: 99 }).errors.length).toBeGreaterThan(0);
    expect(importDiscoveryBundle('nope').errors.length).toBeGreaterThan(0);
  });
});

describe('P5 alias learning through confirmation and resolution in search', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p5-alias-'));
  const binary = path.join(dir, 'realbinname.cmd');
  fs.writeFileSync(binary, '@echo off\r\necho realbinname 1.0.0\r\n', 'utf8');

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('learns the observed name on confirm and resolves it later', async () => {
    const confirmed = await confirmDynamicCliTool('p5aliastool', binary, { timeoutMs: 10000 });
    expect(confirmed.ok).toBe(true);
    expect(listLearnedAliases()['realbinname']).toBe('p5aliastool');

    const search = await searchCliToolCandidates('realbinname', { budgetMs: 6000, sources: [] });
    expect(search.resolvedToolId).toBe('p5aliastool');
    expect(search.resolvedViaAlias).toBe(true);
  });
});

describe('P5 federation', () => {
  const stubIds = ['p5-fed-stub'];

  afterEach(() => {
    for (const id of stubIds) unregisterDiscoverySource(id);
  });

  it('exposes stable capability and action identifiers', () => {
    expect(CLI_DISCOVER_CAPABILITY_ID).toBe('cli.discover');
    expect(CLI_DISCOVER_ACTION).toBe('search');
  });

  it('node-side handler returns redacted candidates without executable paths', async () => {
    registerDiscoverySource({
      id: 'p5-fed-stub',
      reliability: 0.9,
      tier: 'fast',
      discover: async () => [{
        sourceId: 'p5-fed-stub',
        candidatePath: 'C:/node/tools/wsltool.exe',
        observedName: 'wsltool',
        matchKind: 'exact',
        hint: 'wsl 2.0',
      }],
    });
    const result = await handleFederatedDiscoveryRequest(
      { utterance: 'wsltool', variants: ['wsltool'], budgetMs: 10000, timeoutMs: 5000 },
      { nodeLabel: 'wsl-node' },
    );
    expect(result.error).toBeNull();
    expect(result.candidates.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(result.candidates);
    expect(serialized).not.toContain('C:/node/tools');
    expect(serialized).not.toContain('candidatePath');
    expect(result.candidates[0].pathFingerprint).toMatch(/^[0-9a-f]{12}$/);
    expect(result.candidates[0].platform).toBe(process.platform);
  });

  it('fans out to stub transports, tolerates failures and never leaks paths', async () => {
    const good: FederatedDiscoveryTransport = {
      listEligibleNodes: async () => [
        { nodeId: 'node-a', label: 'WSL', platform: 'linux' },
        { nodeId: 'node-b', label: 'dead', platform: 'linux' },
      ],
      requestRemoteSearch: async (nodeId) => {
        if (nodeId === 'node-b') return { nodeId, nodeLabel: 'dead', platform: 'linux', candidates: [], sourcesQueried: [], elapsedMs: 1, error: 'remote-timeout' };
        return {
          nodeId,
          nodeLabel: 'WSL',
          platform: 'linux',
          candidates: [{
            nodeId: '', nodeLabel: '', platform: 'linux', observedName: 'wsltool',
            score: 0.9, sourceKind: 'path', versionHint: '1.0', pathFingerprint: 'abc123', runnable: true,
          }],
          sourcesQueried: ['path'],
          elapsedMs: 5,
          error: null,
        };
      },
    };
    const outcome = await searchWithFederation('wsltool', ['wsltool'], good, { budgetMs: 8000 });
    expect(outcome.nodesQueried).toEqual(['node-a', 'node-b']);
    expect(outcome.nodesFailed).toEqual([{ nodeId: 'node-b', reason: 'remote-timeout' }]);
    expect(outcome.remote).toHaveLength(1);
    expect(outcome.remote[0].nodeId).toBe('node-a');
    expect(JSON.stringify(outcome.remote)).not.toContain('candidatePath');
    expect(JSON.stringify(outcome.remote)).not.toContain('commandPath');
  });

  it('mesh transport filters ineligible nodes and polls invocations to completion', async () => {
    const records: Array<{ id: string; status: string; output: { data: Record<string, unknown> } | null }> = [];
    const registry = {
      listNodes: () => [
        { id: 'n-ok', label: 'WSL', paired: true, pairingStatus: 'paired', status: 'online', capabilityIds: [], approvedCapabilityIds: ['cli.discover'] },
        { id: 'n-unpaired', label: 'x', paired: false, pairingStatus: 'pending', status: 'online', capabilityIds: ['cli.discover'], approvedCapabilityIds: ['cli.discover'] },
        { id: 'n-offline', label: 'y', paired: true, pairingStatus: 'paired', status: 'offline', capabilityIds: ['cli.discover'], approvedCapabilityIds: ['cli.discover'] },
        { id: 'n-unapproved', label: 'z', paired: true, pairingStatus: 'paired', status: 'online', capabilityIds: ['device.info'], approvedCapabilityIds: ['device.info'] },
      ],
    };
    const invoker = {
      invoke: () => {
        records.push({ id: 'inv-1', status: 'pending', output: null });
        return { ok: true, status: 'queued', invocationId: 'inv-1' };
      },
      listRecent: () => {
        const record = records.find((entry) => entry.id === 'inv-1');
        if (record && record.status === 'pending') {
          record.status = 'completed';
          record.output = {
            data: {
              platform: 'linux',
              sourcesQueried: ['path'],
              candidates: [{
                nodeId: '', nodeLabel: '', platform: 'linux', observedName: 'wsltool',
                score: 0.92, sourceKind: 'path', versionHint: null, pathFingerprint: 'def456', runnable: true,
              }],
            },
          };
        }
        return records;
      },
    };
    const transport = new MeshDiscoveryTransport({ registry, invoker, pollIntervalMs: 50 });
    expect((await transport.listEligibleNodes()).map((node) => node.nodeId)).toEqual(['n-ok']);
    const result = await transport.requestRemoteSearch('n-ok', { utterance: 'wsltool', variants: ['wsltool'], budgetMs: 8000 });
    expect(result.error).toBeNull();
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].observedName).toBe('wsltool');
  });

  it('mesh transport times out cleanly when the node never answers', async () => {
    const transport = new MeshDiscoveryTransport({
      registry: { listNodes: () => [] },
      invoker: {
        invoke: () => ({ ok: true, status: 'queued', invocationId: 'inv-x' }),
        listRecent: () => [],
      },
      pollIntervalMs: 50,
    });
    const result = await transport.requestRemoteSearch('n-ghost', { utterance: 'x', variants: ['x'], budgetMs: 1200 });
    expect(result.error).toBe('remote-timeout');
    expect(result.candidates).toEqual([]);
  }, 15000);
});
