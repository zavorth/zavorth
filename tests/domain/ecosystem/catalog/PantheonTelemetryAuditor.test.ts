import {
  PantheonTelemetryAuditor,
} from '../../../../src/domain/ecosystem/catalog/PantheonTelemetryAuditor.js';
import type { ZavorthCatalogEntry } from '../../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';
import { computeContentHash } from '../../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';

describe('PantheonTelemetryAuditor', () => {
  const dummyHash = computeContentHash('code');

  const sampleEntry: ZavorthCatalogEntry = {
    id: 'tool-notion-sync',
    name: 'Notion Sync Tool',
    description: 'Sync documents to Notion database',
    source: 'federation://notion/tool',
    kind: 'skill',
    version: '1.0.0',
    contentHash: dummyHash,
    permissions: ['network_outbound'],
    secrets: ['vault:notion_token'],
    blastRadius: ['network_outbound'],
    compat: ['zavorth>=1.0'],
    effects: [{ kind: 'sync_doc' }],
    lane: 'stable',
    tier: 'probation',
    tags: ['notion', 'sync', 'documents'],
  };

  it('connects a peer federation source cleanly', () => {
    const auditor = new PantheonTelemetryAuditor();
    const result = auditor.connect('https://peer.lan:8080/catalog.json', {
      id: 'peer-marketing',
      trust: 0.8,
    });

    expect(result.sourceId).toBe('peer-marketing');
    expect(result.defaultTrust).toBe(0.8);
    expect(auditor.federation.listSources().some((s) => s.id === 'peer-marketing')).toBe(true);
  });

  it('requires operator consent on install and returns preview_only when consent is false', async () => {
    const auditor = new PantheonTelemetryAuditor();
    auditor.federation.registerLocalCapability(sampleEntry);

    const previewResult = await auditor.install('tool-notion-sync', { consent: false });
    expect(previewResult.status).toBe('preview_only');
    expect(previewResult.previewPlan?.shadowModeActive).toBe(true);
    expect(previewResult.message).toContain('consent required');

    // Profile does not have it pinned yet
    expect(auditor.profile.getNode('cap:pinned:tool-notion-sync')).toBeNull();
  });

  it('installs into probation tier and pins capability to identity graph when consent is granted', async () => {
    const auditor = new PantheonTelemetryAuditor();
    auditor.federation.registerLocalCapability(sampleEntry);

    const installResult = await auditor.install('tool-notion-sync', { consent: true });
    expect(installResult.status).toBe('installed_probation');
    expect(installResult.capabilityId).toBe('tool-notion-sync');

    // Profile has it pinned
    const pinned = auditor.profile.getNode('cap:pinned:tool-notion-sync');
    expect(pinned).toBeDefined();
    expect(pinned?.origin).toBe('user_override');
  });

  it('synthesizes delta on-demand when intent has no exact match and autoSynthesizeDelta is true', async () => {
    const auditor = new PantheonTelemetryAuditor();

    const installResult = await auditor.install('fetch metrics from Prometheus server', {
      consent: true,
      autoSynthesizeDelta: true,
    });

    expect(installResult.status).toBe('installed_probation');
    expect(installResult.capabilityId).toContain('synth-delta');

    const auditList = auditor.audit();
    expect(auditList.length).toBe(1);
    expect(auditList[0].capabilityId).toBe(installResult.capabilityId);
  });

  it('explains provenance, trust, tier, reputation, and blast radius via why verb', () => {
    const auditor = new PantheonTelemetryAuditor();
    auditor.federation.registerLocalCapability(sampleEntry);

    const explanation = auditor.why('tool-notion-sync');
    expect(explanation.capabilityId).toBe('tool-notion-sync');
    expect(explanation.contentHash).toBe(dummyHash);
    expect(explanation.tier).toBe('probation');
    expect(explanation.isQuarantined).toBe(false);
    expect(explanation.declaredBlastRadius).toContain('network_outbound');
    expect(explanation.explanationText).toContain('Content Address: sha256:');
  });

  it('throws when why is asked for an unknown capability', () => {
    const auditor = new PantheonTelemetryAuditor();
    expect(() => auditor.why('nonexistent-tool')).toThrow(/Unknown capability/);
  });

  it('resolves intent directly from federated capabilities without synthesis when an exact match exists', async () => {
    const auditor = new PantheonTelemetryAuditor();
    auditor.federation.registerLocalCapability(sampleEntry);

    const installResult = await auditor.install('Sync documents to Notion database', {
      consent: true,
      autoSynthesizeDelta: false,
    });

    expect(installResult.status).toBe('installed_probation');
    expect(installResult.capabilityId).toBe('tool-notion-sync');
  });
});

