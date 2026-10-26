import { createHmac } from 'node:crypto';
import {
  PantheonFederationService,
  verifyCryptographicSignature,
  type FederationSource,
} from '../../../../src/domain/ecosystem/catalog/PantheonFederationService.js';
import type { ZavorthCatalogEntry } from '../../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';
import { computeContentHash } from '../../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';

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

  it('verifies HMAC signatures with constant-time comparison and rejects tampering', () => {
    const secret = 'federation-shared-secret';
    const goodSignature = createHmac('sha256', secret).update(validHash).digest('hex');

    expect(verifyCryptographicSignature(validHash, goodSignature, secret)).toBe(true);

    const flippedFirstChar = (goodSignature[0] === 'a' ? 'b' : 'a') + goodSignature.slice(1);
    expect(verifyCryptographicSignature(validHash, flippedFirstChar, secret)).toBe(false);

    // Length mismatch must fail closed without throwing
    expect(verifyCryptographicSignature(validHash, 'deadbeef', secret)).toBe(false);
    expect(verifyCryptographicSignature(validHash, '', secret)).toBe(false);
    expect(verifyCryptographicSignature(validHash, goodSignature, '')).toBe(false);
  });

  it('ignores anonymous attestations that have no registered key and no trust registration', () => {
    const service = new PantheonFederationService({ defaultPolicy: { minTrustScore: 0.3 } });
    service.registerLocalCapability(sampleEntry);
    service.addAttestation(validHash, {
      signerId: 'stranger:unknown',
      signature: 'made-up-signature',
      timestamp: new Date().toISOString(),
    });

    const evaluated = service.evaluateTransitiveTrust(validHash);
    expect(evaluated.trusted).toBe(false);
    expect(evaluated.score).toBe(0);
    expect(evaluated.reason).toContain('ignored');
    expect(evaluated.reason).toContain('no registered key');
  });

  it('grants a cryptographic trust basis to verified signers without score registration', () => {
    const secret = 'verified-signer-secret';
    const validSignature = createHmac('sha256', secret).update(validHash).digest('hex');
    const service = new PantheonFederationService({
      trustedPublicKeys: { 'org:verified-signer': secret },
      defaultPolicy: { minTrustScore: 0.5 },
    });
    service.registerLocalCapability(sampleEntry);
    service.addAttestation(validHash, {
      signerId: 'org:verified-signer',
      signature: validSignature,
      timestamp: new Date().toISOString(),
    });

    const evaluated = service.evaluateTransitiveTrust(validHash);
    expect(evaluated.trusted).toBe(true);
    expect(evaluated.score).toBe(0.5);
    expect(evaluated.reason).toContain('cryptographic');
  });

  it('rejects attestations whose registered key does not verify the signature', () => {
    const secret = 'registered-secret';
    const service = new PantheonFederationService({
      trustedPublicKeys: { 'org:verified-signer': secret },
      trustedSigners: { 'org:verified-signer': 0.9 },
      defaultPolicy: { minTrustScore: 0.5 },
    });
    service.registerLocalCapability(sampleEntry);
    service.addAttestation(validHash, {
      signerId: 'org:verified-signer',
      signature: 'f'.repeat(64),
      timestamp: new Date().toISOString(),
    });

    const evaluated = service.evaluateTransitiveTrust(validHash);
    expect(evaluated.trusted).toBe(false);
    expect(evaluated.score).toBe(0);
  });

  it('reports missing local source locations as warnings instead of silent success', async () => {
    const service = new PantheonFederationService({
      sources: [
        {
          id: 'missing-local',
          type: 'local',
          location: '.zavorth/definitely-missing-location-xyz',
          defaultTrust: 1,
          isLocal: true,
        },
      ],
    });

    const result = await service.syncFederatedSources();
    expect(result.successfulSources).not.toContain('missing-local');
    expect(result.warnings.join('\n')).toContain('missing-local');
    expect(result.warnings.join('\n')).toContain('location not found');
    expect(service.getLastSyncWarnings()).toEqual(result.warnings);
  });
});
