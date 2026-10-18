import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { FederatedRegistryDiscoverySource } from '../../../src/infrastructure/discovery/FederatedRegistryDiscoverySource.js';

const FED_CANDIDATE_FROM_NODE = {
  fingerprint: 'a'.repeat(64),
  sourceKind: 'local-registry',
  evidence: ['federated node declared the agent profile'],
};

const FED_CANDIDATE_OWN = {
  fingerprint: 'b'.repeat(64),
  sourceKind: 'federated-registry',
  evidence: ['federated registry own entry'],
  declaredCapabilities: ['tool.invoke'],
};

describe('FederatedRegistryDiscoverySource (discovery P1.b.3)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-federated-registry-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  function writeRegistryFile(payload: unknown, fileName = 'federated-agent-registry.json'): string {
    const dir = path.join(tempDir, 'data', 'runtime');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, fileName);
    fs.writeFileSync(file, typeof payload === 'string' ? payload : JSON.stringify(payload), 'utf8');
    return file;
  }

  it('projects federated entries preserving their original sourceKind provenance', async () => {
    writeRegistryFile({ candidates: [FED_CANDIDATE_FROM_NODE, FED_CANDIDATE_OWN] });

    const source = new FederatedRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.warnings).toEqual([]);
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0]?.sourceKind).toBe('local-registry');
    expect(result.candidates[1]?.sourceKind).toBe('federated-registry');
    expect(result.candidates[1]?.declaredCapabilities).toEqual(['tool.invoke']);
  });

  it('drops invalid entries fail-closed with a counted receipt', async () => {
    writeRegistryFile({ candidates: [{ junk: true }, FED_CANDIDATE_OWN] });

    const source = new FederatedRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.fingerprint).toBe('b'.repeat(64));
    expect(result.warnings).toEqual(['federated registry dropped 1 invalid candidate(s) fail-closed']);
  });

  it('treats a missing federated registry as a clean offline state', async () => {
    const source = new FederatedRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('federated registry file not found (ecosystem not federated yet)');
  });

  it('degrades a corrupt federated registry into a warning', async () => {
    writeRegistryFile('{broken json');

    const source = new FederatedRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('federated registry file is not valid JSON');
  });

  it('rejects a federated payload without a candidates array', async () => {
    writeRegistryFile({ profiles: [] });

    const source = new FederatedRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual(['federated registry has no candidates array']);
  });
});
