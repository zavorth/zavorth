import {
  CatalogIntentResolver,
} from '../../../../src/domain/ecosystem/catalog/CatalogIntentResolver.js';
import type { ZavorthCatalogEntry } from '../../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';
import { computeContentHash } from '../../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';

describe('CatalogIntentResolver', () => {
  const dummyHash = computeContentHash('sample');

  const existingCapabilities: ZavorthCatalogEntry[] = [
    {
      id: 'tool-whatsapp-send',
      name: 'WhatsApp Message Dispatcher',
      description: 'Send text and notification messages via WhatsApp Web',
      source: 'bundled',
      kind: 'skill',
      version: '1.0.0',
      contentHash: dummyHash,
      permissions: ['network_outbound'],
      secrets: [],
      blastRadius: ['network_outbound'],
      compat: ['zavorth>=1.0'],
      effects: [{ kind: 'dispatch_message' }],
      lane: 'stable',
      tier: 'trusted',
      tags: ['whatsapp', 'messaging', 'send', 'text'],
    },
    {
      id: 'tool-image-compressor',
      name: 'Image Compressor',
      description: 'Compress and resize photos and image files locally',
      source: 'bundled',
      kind: 'skill',
      version: '1.0.0',
      contentHash: dummyHash,
      permissions: ['fs_read', 'fs_write'],
      secrets: [],
      blastRadius: ['fs_write'],
      compat: ['zavorth>=1.0'],
      effects: [{ kind: 'compress_file', inverse: 'restore_original' }],
      lane: 'stable',
      tier: 'trusted',
      tags: ['image', 'photos', 'compress', 'media'],
    },
  ];

  it('decomposes natural language intent into structured primitives', () => {
    const resolver = new CatalogIntentResolver();
    const decomposed = resolver.decomposeIntent('Send photos through WhatsApp securely');

    expect(decomposed.action).toBe('send');
    expect(decomposed.target).toContain('photos');
    expect(decomposed.constraints).toContain('secure');
  });

  it('provides honest partial matching showing matched parts and missing capabilities', () => {
    const resolver = new CatalogIntentResolver();
    const result = resolver.resolveIntent('Send photos through WhatsApp', existingCapabilities);

    expect(result.candidates.length).toBeGreaterThan(0);
    const top = result.candidates[0];
    expect(top.capability.id).toBe('tool-whatsapp-send');
    expect(top.matchedParts.length).toBeGreaterThan(0);
  });

  it('returns safe empty result on blank or empty input', () => {
    const resolver = new CatalogIntentResolver();
    const result = resolver.resolveIntent('', existingCapabilities);

    expect(result.candidates).toEqual([]);
    expect(result.isExactMatch).toBe(false);
    expect(result.deltaSynthesisRequired).toBe(false);
  });

  it('refuses delta synthesis if operator consent is missing', async () => {
    const resolver = new CatalogIntentResolver();
    const decomposed = resolver.decomposeIntent('Sync calendar with custom CRM');

    const result = await resolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['crm-adapter'],
      operatorConsent: false,
      executeInSandboxFirst: true,
      compensationPlan: [{ kind: 'crm_sync', inverse: 'crm_revert' }],
    });

    expect(result.canonized).toBe(false);
    expect(result.reason).toContain('operator consent is mandatory');
  });

  it('refuses delta synthesis if sandbox execution or compensation plan is missing', async () => {
    const resolver = new CatalogIntentResolver();
    const decomposed = resolver.decomposeIntent('Deploy staging database');

    const noSandbox = await resolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['db-deploy'],
      operatorConsent: true,
      executeInSandboxFirst: false,
      compensationPlan: [{ kind: 'deploy', inverse: 'teardown' }],
    });
    expect(noSandbox.canonized).toBe(false);
    expect(noSandbox.reason).toContain('must execute in sandbox');

    const noCompensation = await resolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['db-deploy'],
      operatorConsent: true,
      executeInSandboxFirst: true,
      compensationPlan: [],
    });
    expect(noCompensation.canonized).toBe(false);
    expect(noCompensation.reason).toContain('compensation plan missing');
  });

  it('synthesizes, verifies in sandbox, and canonizes delta capability upon full approval', async () => {
    const sandboxTrialCalls: string[] = [];
    const resolver = new CatalogIntentResolver({
      sandboxRunner: async (entry, _plan) => {
        sandboxTrialCalls.push(entry.id);
        return { ok: true, logs: 'Sandbox trial succeeded without leaks.' };
      },
    });

    const decomposed = resolver.decomposeIntent('Send photos through WhatsApp');

    const result = await resolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['photo-uploader-bridge'],
      operatorConsent: true,
      executeInSandboxFirst: true,
      compensationPlan: [{ kind: 'upload_photo', inverse: 'delete_uploaded_photo' }],
    });

    expect(result.canonized).toBe(true);
    expect(result.synthesizedEntry).toBeDefined();
    expect(result.synthesizedEntry?.tier).toBe('probation');
    expect(result.sandboxExecutionReceipt?.sandboxPassed).toBe(true);
    expect(sandboxTrialCalls.length).toBe(1);
  });

  it('updates capability reputation based on outcome feedback and degrades score on consecutive failures', () => {
    const resolver = new CatalogIntentResolver();
    const capId = 'tool-whatsapp-send';

    resolver.recordOutcome({
      capabilityId: capId,
      intent: 'Send alert',
      success: true,
      latencyMs: 120,
    });
    expect(resolver.getReputation(capId).successCount).toBe(1);

    // Record 3 consecutive failures
    resolver.recordOutcome({ capabilityId: capId, intent: 'Send alert', success: false, latencyMs: 500 });
    resolver.recordOutcome({ capabilityId: capId, intent: 'Send alert', success: false, latencyMs: 500 });
    resolver.recordOutcome({ capabilityId: capId, intent: 'Send alert', success: false, latencyMs: 500 });

    const rep = resolver.getReputation(capId);
    expect(rep.consecutiveFailures).toBe(3);
    expect(rep.score).toBeLessThan(1.0);
  });

  it('fails closed when custom sandbox runner reports failure or throws an exception', async () => {
    const failingResolver = new CatalogIntentResolver({
      sandboxRunner: async () => ({ ok: false, logs: 'Detected illegal filesystem access in dry run.' }),
    });

    const decomposed = failingResolver.decomposeIntent('Backup server data');
    const result = await failingResolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['backup-engine'],
      operatorConsent: true,
      executeInSandboxFirst: true,
      compensationPlan: [{ kind: 'backup', inverse: 'restore' }],
    });

    expect(result.canonized).toBe(false);
    expect(result.sandboxExecutionReceipt?.sandboxPassed).toBe(false);
    expect(result.reason).toContain('Sandbox verification failed');
  });

  it('synthesizes safely using built-in isolated vm when no custom runner is provided', async () => {
    const resolver = new CatalogIntentResolver();
    const decomposed = resolver.decomposeIntent('Resize image to thumbnail');

    const result = await resolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['resize-engine'],
      operatorConsent: true,
      executeInSandboxFirst: true,
      compensationPlan: [{ kind: 'create_thumbnail', inverse: 'delete_thumbnail' }],
    });

    expect(result.canonized).toBe(true);
    expect(result.sandboxExecutionReceipt?.sandboxPassed).toBe(true);
    expect(result.sandboxExecutionReceipt?.logs).toContain('Isolated node:vm sandbox trial executed safely');
    expect(result.synthesizedArtifactSource).toContain('__synthesizedDelta');
    expect(result.synthesizedArtifactSource).toContain('"inverse": "delete_thumbnail"');
    expect(result.synthesizedEntry?.contentHash).toBe(
      computeContentHash(result.synthesizedArtifactSource ?? ''),
    );
  });

  it('binds the sandbox verdict to the executed artifact and its compensation plan', async () => {
    const resolver = new CatalogIntentResolver();
    const decomposed = resolver.decomposeIntent('Resize image to thumbnail');

    const singleStep = await resolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['resize-engine'],
      operatorConsent: true,
      executeInSandboxFirst: true,
      compensationPlan: [{ kind: 'create_thumbnail', inverse: 'delete_thumbnail' }],
    });
    const twoSteps = await resolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['resize-engine'],
      operatorConsent: true,
      executeInSandboxFirst: true,
      compensationPlan: [
        { kind: 'create_thumbnail', inverse: 'delete_thumbnail' },
        { kind: 'notify_owner', inverse: 'retract_notification' },
      ],
    });

    expect(singleStep.sandboxExecutionReceipt?.logs).toContain('compensation steps: 1');
    expect(twoSteps.sandboxExecutionReceipt?.logs).toContain('compensation steps: 2');
    expect(twoSteps.synthesizedArtifactSource).toContain('"inverse": "retract_notification"');
    expect(singleStep.synthesizedArtifactSource).not.toContain('retract_notification');
  });

  it('ranks capabilities by hybrid semantic similarity (synonyms + coverage), not raw keywords', () => {
    const resolver = new CatalogIntentResolver();
    const migratorEntry: ZavorthCatalogEntry = {
      id: 'tool-db-migrator',
      name: 'Database Record Migrator',
      description: 'Moves database records between shards safely',
      source: 'bundled',
      kind: 'skill',
      version: '1.0.0',
      contentHash: dummyHash,
      permissions: ['fs_read', 'fs_write'],
      secrets: [],
      blastRadius: ['fs_write'],
      compat: ['zavorth>=1.0'],
      effects: [{ kind: 'migrate', inverse: 'rollback' }],
      lane: 'stable',
      tier: 'trusted',
      tags: ['database', 'migration', 'shard'],
    };

    const result = resolver.resolveIntent('move database records to another shard', [
      ...existingCapabilities,
      migratorEntry,
    ]);

    expect(result.candidates[0].capability.id).toBe('tool-db-migrator');
    const whatsappScore =
      result.candidates.find((c) => c.capability.id === 'tool-whatsapp-send')?.score ?? 0;
    expect(result.candidates[0].score).toBeGreaterThan(whatsappScore);
  });

  it('rejects synthesis when compensation plan contains invalid blank steps', async () => {
    const resolver = new CatalogIntentResolver();
    const decomposed = resolver.decomposeIntent('Deploy cluster');

    const result = await resolver.synthesizeDelta({
      intent: decomposed,
      missingRequirements: ['cluster-deploy'],
      operatorConsent: true,
      executeInSandboxFirst: true,
      compensationPlan: [{ kind: 'deploy', inverse: ' ' }],
    });

    expect(result.canonized).toBe(false);
    expect(result.reason).toContain('Resilience violation');
  });
});

