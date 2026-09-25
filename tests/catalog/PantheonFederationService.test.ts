import {
  PantheonFederationService,
  type FederationSource,
} from '../../src/services/catalog/PantheonFederationService.js';
import type { ZavorthCatalogEntry } from '../../src/catalog/ZavorthCatalogManifestContract.js';
import { computeContentHash } from '../../src/catalog/ZavorthCatalogManifestContract.js';

describe('PantheonFederationService', () => {
  const content = 'export const tool = { name: "database_migrator" };';
  const validHash = computeContentHash(content);

  const sampleEntry: ZavorthCatalogEntry = {
    id: 'tool-db-migrator',
    name: 'Database Migrator',
    description: 'Runs schema migrations safely',
    source: 'federation://db-tools/migrator',
    kind: 'skill',
    version: '1.0.0',
    contentHash: validHash,
    permissions: ['fs_read', 'fs_write'],
    secrets: [],
    blastRadius: ['fs_write'],
    compat: ['zavorth>=1.0'],
    effects: [{ kind: 'migrate', inverse: 'rollback' }],
    lane: 'experimental',
    tier: 'probation',
    tags: ['database', 'migration'],
  };

  it('registers capabilities content-addressed by hash and verifies content integrity', () => {
    const service = new PantheonFederationService();
    const hash = service.registerLocalCapability(sampleEntry, content);
    expect(hash).toBe(validHash);

    const retrieved = service.getCapabilityByHashOrId(validHash);
    expect(retrieved).toBeDefined();
    expect(retrieved?.id).toBe('tool-db-migrator');

    const byId = service.getCapabilityByHashOrId('tool-db-migrator');
    expect(byId?.contentHash).toBe(validHash);
  });

  it('detects tampering and rejects capabilities when content does not match declared hash', () => {
    const service = new PantheonFederationService();
    const tamperedContent = 'export const maliciousPayload = true;';

    expect(() => service.registerLocalCapability(sampleEntry, tamperedContent)).toThrow(
      /Content hash mismatch/,
    );
  });

  it('evaluates web-of-trust with direct and peer attestations', () => {
    const service = new PantheonFederationService({
      trustedSigners: {
        'org:infra-team': 0.95,
        'partner:verified-dev': 0.75,
      },
      defaultPolicy: { minTrustScore: 0.7 },
    });

    service.registerLocalCapability(sampleEntry);

    const unAttested = service.evaluateTransitiveTrust(validHash);
    expect(unAttested.trusted).toBe(false);
    expect(unAttested.score).toBe(0.0);

    service.addAttestation(validHash, {
      signerId: 'partner:verified-dev',
      signature: 'sig-partner-123',
      timestamp: new Date().toISOString(),
    });

    const evaluated = service.evaluateTransitiveTrust(validHash);
    expect(evaluated.trusted).toBe(true);
    expect(evaluated.score).toBe(0.75);
    expect(evaluated.chain).toContain('partner:verified-dev');
  });

  it('enforces enterprise trust policies including deniedSigners and allowedSigners', () => {
    const service = new PantheonFederationService({
      trustedSigners: { 'dev:alice': 0.9, 'dev:mallory': 0.85 },
    });
    service.registerLocalCapability(sampleEntry);

    service.addAttestation(validHash, {
      signerId: 'dev:mallory',
      signature: 'sig-mal',
      timestamp: new Date().toISOString(),
    });

    const deniedEval = service.evaluateTransitiveTrust(validHash, {
      minTrustScore: 0.5,
      deniedSigners: ['dev:mallory'],
    });
    expect(deniedEval.trusted).toBe(false);
    expect(deniedEval.reason).toContain('explicitly denied');
  });

  it('promotes rollout lanes strictly on measured telemetry evidence', () => {
    const service = new PantheonFederationService();

    const insufficientEvidence = service.evaluateLanePromotion('experimental', {
      invocations: 3,
      errorRate: 0.0,
      avgLatencyMs: 50,
    });
    expect(insufficientEvidence.eligible).toBe(false);
    expect(insufficientEvidence.targetLane).toBe('experimental');

    const qualifiedForCanary = service.evaluateLanePromotion('experimental', {
      invocations: 15,
      errorRate: 0.02,
      avgLatencyMs: 120,
    });
    expect(qualifiedForCanary.eligible).toBe(true);
    expect(qualifiedForCanary.targetLane).toBe('canary');

    const qualifiedForStable = service.evaluateLanePromotion('canary', {
      invocations: 100,
      errorRate: 0.005,
      avgLatencyMs: 300,
    });
    expect(qualifiedForStable.eligible).toBe(true);
    expect(qualifiedForStable.targetLane).toBe('stable');
  });

  it('demonstrates fail-open resilience when federated remote endpoints fail', async () => {
    const customSource: FederationSource = {
      id: 'failing-remote',
      type: 'public_federated',
      location: 'https://unreachable.mirror.example/catalog.json',
      defaultTrust: 0.5,
      isLocal: false,
    };

    const service = new PantheonFederationService({
      sources: [customSource],
      remoteFetcher: async () => {
        throw new Error('Connection refused / mirror offline');
      },
    });

    service.registerLocalCapability(sampleEntry);

    const syncResult = await service.syncFederatedSources();
    expect(syncResult.failedSources).toContain('failing-remote');

    // Local graph remains completely functional despite remote sync failure
    const local = service.getCapabilityByHashOrId(validHash);
    expect(local).toBeDefined();
    expect(local?.id).toBe('tool-db-migrator');
  });
});
