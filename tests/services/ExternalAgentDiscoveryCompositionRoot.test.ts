import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  getSharedExternalAgentDiscoveryComposition,
  resetSharedExternalAgentDiscoveryCompositionForTests,
} from '../../src/services/ExternalAgentDiscoveryCompositionRoot.js';
import type { ExternalAgentDiscoveryCompositionRootRuntime } from '../../src/services/ExternalAgentDiscoveryCompositionRoot.js';
import {
  getSharedComposedCapabilitySearchAdapter,
  resetSharedComposedCapabilitySearchAdapterForTests,
} from '../../src/domain/ecosystem/infrastructure/retrieval/SharedComposedCapabilitySearchAdapter.js';
import { ZavorthExternalAgentGatewayService } from '../../src/services/ZavorthExternalAgentGatewayService.js';
import { buildCandidateDiscoveryBatch } from '../../src/domain/discovery/CandidateDiscoveryBatch.js';
import type { DiscoveryTriageChat } from '../../src/infrastructure/discovery/BatchDiscoveryTriageService.js';

function stubTriageChat(approvedFingerprint: string): DiscoveryTriageChat & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    complete: async (prompt: string) => {
      calls.push(prompt);
      return JSON.stringify({
        assessments: [
          {
            fingerprint: approvedFingerprint,
            verdict: 'agent',
            preferredTransport: 'cli',
            capabilities: ['tool.search'],
            operationalConstraints: [],
            rationale: 'declares an agent identity with structured tools',
          },
        ],
      });
    },
  };
}

describe('ExternalAgentDiscoveryCompositionRoot (Frente P production wiring)', () => {
  let tempDir: string;
  let registryFile: string;
  const openCompositions: Array<{
    gateway: { close(): void };
    cacheStore: { close(): void };
  }> = [];

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-discovery-root-test-'));
    registryFile = path.join(tempDir, 'data', 'runtime', 'external-agent-profiles.json');
    fs.mkdirSync(path.dirname(registryFile), { recursive: true });
    resetSharedComposedCapabilitySearchAdapterForTests();
    resetSharedExternalAgentDiscoveryCompositionForTests();
  });

  afterEach(async () => {
    for (const composition of openCompositions.splice(0)) {
      try {
        composition.gateway.close();
      } catch {
        // ignore
      }
      try {
        composition.cacheStore.close();
      } catch {
        // ignore
      }
    }
    resetSharedComposedCapabilitySearchAdapterForTests();
    resetSharedExternalAgentDiscoveryCompositionForTests();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  function makeComposition(runtime: Partial<ExternalAgentDiscoveryCompositionRootRuntime> = {}) {
    const gateway = new ZavorthExternalAgentGatewayService({ projectRoot: tempDir, registryFile });
    const composition = getSharedExternalAgentDiscoveryComposition({
      projectRoot: tempDir,
      registryFile,
      gateway,
      ...runtime,
    });
    openCompositions.push(composition);
    return composition;
  }

  it('serves one process-wide composition, first-wins with a test seam', () => {
    const first = makeComposition();
    expect(getSharedExternalAgentDiscoveryComposition()).toBe(first);
    resetSharedExternalAgentDiscoveryCompositionForTests();
    const second = makeComposition();
    expect(second).not.toBe(first);
    expect(getSharedExternalAgentDiscoveryComposition()).toBe(second);
  });

  it('builds every collector and the zero-noise default plans', () => {
    const composition = makeComposition();
    expect(Object.keys(composition.sources)).toEqual([
      'workspace',
      'mcpConfig',
      'localRegistry',
      'httpOpenApi',
      'acpPort',
      'runningDaemon',
      'networkService',
      'federatedRegistry',
    ]);
    // Opt-in collectors stay constructed but never join the default round.
    expect(composition.defaultPlans.map((plan) => plan.source.sourceKind)).toEqual([
      'workspace-manifest',
      'mcp-config',
      'local-registry',
      'federated-registry',
    ]);
  });

  it('closes the discovery-to-registry loop: register -> aggregate -> candidate surfaces', async () => {
    const composition = makeComposition();
    composition.gateway.registerProfile({
      id: 'demo-agent',
      label: 'Demo Agent',
      adapter: 'cli',
      command: 'demo-agent',
      approvalGranted: true,
    });

    const result = await composition.aggregator.aggregate(composition.defaultPlans);
    const fromLocalRegistry = result.batch.candidates.filter(
      (candidate) => candidate.sourceKind === 'local-registry',
    );
    expect(fromLocalRegistry.map((candidate) => (candidate.rawManifest as Record<string, unknown>).id)).toContain(
      'demo-agent',
    );
  });

  it('refreshes the arsenal from registered profiles with external provenance', async () => {
    const composition = makeComposition();
    composition.gateway.registerProfile({
      id: 'demo-agent',
      label: 'Demo Agent',
      adapter: 'cli',
      command: 'demo-agent',
      approvalGranted: true,
      allowedCapabilities: ['tool.search'],
    });

    const published = await composition.refreshDelegatedArsenal();
    expect(published).toBeGreaterThanOrEqual(1);

    const manifest = composition.arsenal.resolve('external:demo-agent:tool.search');
    expect(manifest?.provenance).toBe('external:demo-agent');
    expect(manifest?.sourceFingerprint).toMatch(/^[a-f0-9]{64}$/);
  });

  it('delegates end-to-end through the house gates: transport, isolation, approval', async () => {
    const composition = makeComposition();
    composition.gateway.registerProfile({
      id: 'demo-agent',
      label: 'Demo Agent',
      adapter: 'cli',
      command: 'demo-agent',
      approvalGranted: true,
      allowedCapabilities: ['tool.search'],
    });
    await composition.refreshDelegatedArsenal();

    const outcome = await composition.delegatingTool.delegate({
      capabilityId: 'external:demo-agent:tool.search',
      prompt: 'run the demo task',
      sessionId: 'wiring-session-1',
      approvalGranted: false,
    });

    // Transport policy picked the declared adapter; isolation was mounted
    // from the profile's local-supervised declaration and released after.
    expect(outcome.provenance).toBe('external:demo-agent');
    expect(outcome.transportKind).toBe('cli');
    expect(outcome.isolationKind).toBe('process-direct');
    // The house gate holds: registration without enableLive never runs live.
    expect(outcome.status).toBe('blocked');
    expect(outcome.reason).toContain('status "blocked"');
    expect(outcome.receipt).toBeDefined();

    const release = await composition.isolationPreparer.releaseForAgent('demo-agent');
    expect(release.released).toBe(false);
  });

  it('wires the injected triage chat through the batch triage service', async () => {
    const chat = stubTriageChat('a'.repeat(64));
    const composition = makeComposition({ triageChat: chat });

    const batch = buildCandidateDiscoveryBatch(
      [{ fingerprint: 'a'.repeat(64), sourceKind: 'workspace-manifest', evidence: ['found in workspace'] }],
      { now: () => new Date('2026-06-01T12:00:00.000Z') },
    );
    const report = await composition.triage.triage(batch);

    expect(chat.calls).toHaveLength(1);
    expect(report.usedLlm).toBe(true);
    expect(report.approved).toHaveLength(1);
    expect(report.approved[0]?.candidate.fingerprint).toBe('a'.repeat(64));
  });

  it('publishes the arsenal into the SHARED composed index without evicting skills', async () => {
    const composed = getSharedComposedCapabilitySearchAdapter();
    await composed
      .forSource('skills')
      .indexCapabilities([{ capabilityId: 'skill.invoice', description: 'quarterly invoice reconciliation' }]);

    const composition = makeComposition();
    composition.gateway.registerProfile({
      id: 'demo-agent',
      label: 'Demo Agent',
      adapter: 'cli',
      command: 'demo-agent',
      approvalGranted: true,
      allowedCapabilities: ['tool.search'],
    });
    await composition.refreshDelegatedArsenal();

    const sharedNow = getSharedComposedCapabilitySearchAdapter();
    const invoice = await sharedNow.search('invoice reconciliation');
    expect(invoice.map((match) => match.capabilityId)).toContain('skill.invoice');

    const external = await composition.arsenal.search('tool.search');
    expect(external.length).toBeGreaterThanOrEqual(1);
    expect(external[0]?.manifest.provenance).toBe('external:demo-agent');
  });
});
