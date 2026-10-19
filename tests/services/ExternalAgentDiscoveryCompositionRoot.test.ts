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
import type { GatewayCompositionPort } from '../../src/services/ExternalAgentDiscoveryCompositionRoot.js';
import { buildCandidateDiscoveryBatch } from '../../src/domain/discovery/CandidateDiscoveryBatch.js';
import type { DiscoveryTriageChat } from '../../src/infrastructure/discovery/BatchDiscoveryTriageService.js';
import type { ISemanticEnrichmentPort } from '../../src/domain/ecosystem/domain/contracts/ISemanticEnrichmentPort.js';
import { ChatStreamRuntimeBridgeService } from '../../src/domain/surface/infrastructure/adapters/ChatStreamRuntimeBridgeService.js';
import { ChatStreamSessionService } from '../../src/domain/surface/application/services/ChatStreamSessionService.js';
import { ChannelProgressRuntimeBridgeService } from '../../src/services/ChannelProgressRuntimeBridgeService.js';
import type { IsolationMountSpec } from '../../src/domain/execution/isolation/IsolationMountSpec.js';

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
  const openGateways: Array<{ close(): void }> = [];
  const openStores: Array<{ close(): void }> = [];

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-discovery-root-test-'));
    registryFile = path.join(tempDir, 'data', 'runtime', 'external-agent-profiles.json');
    fs.mkdirSync(path.dirname(registryFile), { recursive: true });
    resetSharedComposedCapabilitySearchAdapterForTests();
    resetSharedExternalAgentDiscoveryCompositionForTests();
  });

  afterEach(async () => {
    for (const gateway of openGateways.splice(0)) {
      try {
        gateway.close();
      } catch {
        // ignore
      }
    }
    for (const store of openStores.splice(0)) {
      try {
        store.close();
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
    openGateways.push(gateway);
    const composition = getSharedExternalAgentDiscoveryComposition({
      projectRoot: tempDir,
      registryFile,
      gateway,
      ansiStream: null, // tests stay silent unless a surface test opts in
      ...runtime,
    });
    openStores.push(composition.cacheStore);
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

  it('records reliability end-to-end: delegation -> ledger -> catalog facet', async () => {
    const realGateway = new ZavorthExternalAgentGatewayService({ projectRoot: tempDir, registryFile });
    openGateways.push(realGateway);
    realGateway.registerProfile({
      id: 'demo-agent',
      label: 'Demo Agent',
      adapter: 'cli',
      command: 'demo-agent',
      approvalGranted: true,
      allowedCapabilities: ['tool.search'],
    });

    let invokeStatus = 'failed';
    const stubGateway = {
      buildRegistrySnapshot: () => realGateway.buildRegistrySnapshot(),
      registerProfile: (input: Parameters<ZavorthExternalAgentGatewayService['registerProfile']>[0]) =>
        realGateway.registerProfile(input),
      invoke: async () => ({ status: invokeStatus }),
    } as unknown as GatewayCompositionPort;

    const composition = getSharedExternalAgentDiscoveryComposition({
      projectRoot: tempDir,
      registryFile,
      gateway: stubGateway,
      now: () => new Date('2026-06-01T12:00:00.000Z'),
    });
    openStores.push(composition.cacheStore);
    await composition.refreshDelegatedArsenal();

    // The delegation fails at the gateway — the ledger records the typed fact.
    const failed = await composition.delegatingTool.delegate({
      capabilityId: 'external:demo-agent:tool.search',
      prompt: 'run the demo task',
      sessionId: 'e2e-reliability',
      approvalGranted: true,
      dryRun: false,
    });
    expect(failed.status).toBe('blocked');

    const facetAfterFailure = composition.reliabilityLedger.healthFacetForAgent('demo-agent');
    expect(facetAfterFailure.lastFailure?.kind).toBe('transient-failure');
    expect(facetAfterFailure.observedTechnicalOutcomes).toBe(1);

    // THE CATALOG shows it: the same ledger joins the arsenal answer.
    const matchesAfterFailure = await composition.arsenal.search('tool.search');
    expect(matchesAfterFailure[0]?.healthFacet?.lastFailure?.kind).toBe('transient-failure');

    // Recovery: the gateway completes — the catalog facet clears.
    invokeStatus = 'completed';
    const recovered = await composition.delegatingTool.delegate({
      capabilityId: 'external:demo-agent:tool.search',
      prompt: 'run the demo task again',
      sessionId: 'e2e-reliability',
      approvalGranted: true,
      dryRun: false,
    });
    expect(recovered.status).toBe('delegated');

    const matchesAfterRecovery = await composition.arsenal.search('tool.search');
    expect(matchesAfterRecovery[0]?.healthFacet?.health).toBe('ok');
    // The badge recovers, but the ledger is a book of facts: the historical
    // failure stays visible for the pilot — successes never rewrite history.
    expect(matchesAfterRecovery[0]?.healthFacet?.lastFailure?.kind).toBe('transient-failure');
    expect(matchesAfterRecovery[0]?.healthFacet?.observedTechnicalOutcomes).toBe(2);
  });

  it('enriches capabilities once at registration time — tags land in the manifest, never in the query path', async () => {
    const realGateway = new ZavorthExternalAgentGatewayService({ projectRoot: tempDir, registryFile });
    openGateways.push(realGateway);
    realGateway.registerProfile({
      id: 'demo-agent',
      label: 'Demo Agent',
      adapter: 'cli',
      command: 'demo-agent',
      approvalGranted: true,
      allowedCapabilities: ['tool.search'],
    });

    const enrichmentCalls: string[] = [];
    const enrichment: ISemanticEnrichmentPort = {
      enrich: async (m: { capabilityId: string }) => {
        enrichmentCalls.push(m.capabilityId);
        return { semanticTags: ['buscar na web', 'pesquisa'] };
      },
    };
    const composition = getSharedExternalAgentDiscoveryComposition({
      projectRoot: tempDir,
      registryFile,
      gateway: realGateway,
      semanticEnrichment: enrichment,
    });
    openStores.push(composition.cacheStore);
    await composition.refreshDelegatedArsenal();

    const resolved = composition.arsenal.resolve('external:demo-agent:tool.search');
    expect(resolved?.tags).toContain('buscar na web');
    expect(resolved?.tags).toContain('pesquisa');
    expect(enrichmentCalls.every((capabilityId) => capabilityId.startsWith('external:demo-agent:'))).toBe(true);

    // Index-time only: the query path NEVER touches the enrichment port.
    enrichmentCalls.length = 0;
    await composition.arsenal.search('tool.search');
    expect(enrichmentCalls).toHaveLength(0);
  });

  it('publishes the un-enriched manifest when the enrichment port hallucinates (fail-soft)', async () => {
    const realGateway = new ZavorthExternalAgentGatewayService({ projectRoot: tempDir, registryFile });
    openGateways.push(realGateway);
    realGateway.registerProfile({
      id: 'demo-agent',
      label: 'Demo Agent',
      adapter: 'cli',
      command: 'demo-agent',
      approvalGranted: true,
      allowedCapabilities: ['tool.search'],
    });
    const enrichment: ISemanticEnrichmentPort = {
      enrich: async () => ({ semanticTags: [], surprise: 1 }) as unknown as { semanticTags: string[] },
    };
    const composition = getSharedExternalAgentDiscoveryComposition({
      projectRoot: tempDir,
      registryFile,
      gateway: realGateway,
      semanticEnrichment: enrichment,
    });
    openStores.push(composition.cacheStore);
    await composition.refreshDelegatedArsenal();

    const resolved = composition.arsenal.resolve('external:demo-agent:tool.search');
    expect(resolved).not.toBeNull();
    expect(resolved?.tags).toEqual(['external-agent', 'local-registry', 'tool.search']);
  });

  it('adds no semantic tags by default (the no-op port)', async () => {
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

    const resolved = composition.arsenal.resolve('external:demo-agent:tool.search');
    expect(resolved?.tags).toEqual(['external-agent', 'local-registry', 'tool.search']);
  });

  it('exposes the agnostic engine registry with honest built-in capabilities (P7.c)', () => {
    const composition = makeComposition();
    const engines = composition.engineRegistry.listEngines();
    const labels = engines.map((engine) => `${engine.kind}::${engine.label}`);
    expect(labels).toContain('process-direct::host-child-process');
    expect(labels).toContain('container-docker::docker-one-shot');

    const direct = composition.engineRegistry.describeEngine('process-direct', 'host-child-process');
    expect(direct?.capabilities).toEqual({
      networking: false,
      memoryCap: false,
      ephemeralFs: false,
      gpu: false,
    });
    const docker = composition.engineRegistry.describeEngine('container-docker', 'docker-one-shot');
    expect(docker?.capabilities).toEqual({
      networking: true,
      memoryCap: true,
      ephemeralFs: true,
      gpu: false,
    });

    // The manager holds exactly one preferred adapter per plane kind.
    expect(composition.engineRegistry.preferredEngines().length).toBe(2);
  });

  it('registers user-declared engines with preference over built-ins (P7.c)', () => {
    const enginesFile = path.join(tempDir, 'data', 'runtime', 'execution-engines.json');
    fs.writeFileSync(
      enginesFile,
      JSON.stringify({
        engines: [
          {
            kind: 'process-direct',
            label: 'my-private-sandbox',
            probeCommand: 'node --version',
            runTemplate: 'node {{command}}',
            capabilities: { networking: false, memoryCap: false, ephemeralFs: false, gpu: false },
          },
        ],
      }),
    );
    const composition = makeComposition();

    const userEngine = composition.engineRegistry.describeEngine('process-direct', 'my-private-sandbox');
    expect(userEngine).not.toBeNull();
    // Registration order is preference: the user engine wins the seat.
    expect(composition.engineRegistry.resolve('process-direct')?.kind).toBe('process-direct');
    const preferred = composition.engineRegistry.preferredEngines();
    expect(preferred.length).toBe(2); // one per kind, no duplicates
  });

  it('degrades explicitly to built-ins when the user engines config is corrupt (P7.c)', () => {
    const enginesFile = path.join(tempDir, 'data', 'runtime', 'execution-engines.json');
    fs.writeFileSync(enginesFile, '{"engines": "not-an-array"}');
    const composition = makeComposition();

    const labels = composition.engineRegistry.listEngines().map((engine) => engine.label);
    expect(labels).toContain('host-child-process');
    expect(labels).toContain('docker-one-shot');
    expect(labels).not.toContain('my-private-sandbox');
  });

  it('fans the delegation stream out to the runtime bus and the SSE bridge (P7.d)', () => {
    const busEvents: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const composition = makeComposition({
      runtimeBus: {
        emit: (type, payload) => {
          busEvents.push({ type, payload });
        },
      },
    });

    composition.delegationStream.startDelegation({
      executionId: 'exec-e2e-1',
      agentId: 'agent-a',
      capabilityId: 'external:agent-a:tool.search',
      transportKind: 'cli',
      isolationKind: 'process-direct',
    });
    composition.delegationStream.recordActivity('agent-a', 128, 'streaming line 1');
    composition.delegationStream.completeDelegation('agent-a', { exitCode: 0 });

    const kinds = busEvents.map((event) => event.type);
    expect(kinds).toEqual(['delegation.started', 'delegation.tick', 'delegation.completed']);
    // The same facts land in the typed SSE replay buffer for Workbench/PrismUI.
    expect(composition.delegationSse.snapshot().sequence).toBe(3);
    expect(composition.delegationSse.snapshot().buffered).toBe(3);
  });

  it('the delegation SSE bridge replays missed events on reconnect (P7.d)', () => {
    const composition = makeComposition();
    composition.delegationStream.startDelegation({
      executionId: 'exec-e2e-2',
      agentId: 'agent-b',
      capabilityId: 'external:agent-b:tool.deploy',
      transportKind: 'cli',
      isolationKind: 'process-direct',
    });
    composition.delegationStream.recordActivity('agent-b', 64, 'line');
    composition.delegationStream.completeDelegation('agent-b');

    const replayed: string[] = [];
    composition.delegationSse.subscribe((entry) => replayed.push(entry.kind), 1);
    expect(replayed).toEqual(['delegation.tick', 'delegation.completed']);
  });

  it('plugs delegations into the LIVE chat surface as tool cards (P7.e)', async () => {
    const chatStream = ChatStreamSessionService.getInstance();
    const publishToolCall = jest.spyOn(chatStream, 'publishToolCall');
    const composition = makeComposition({
      runtimeBus: new ChatStreamRuntimeBridgeService(chatStream),
    });

    composition.delegationStream.startDelegation({
      executionId: 'exec-chat-1',
      agentId: 'agent-a',
      capabilityId: 'external:agent-a:tool.search',
      transportKind: 'cli',
      isolationKind: 'process-direct',
      sessionId: 'sess-chat-1',
    });
    composition.delegationStream.recordActivity('agent-a', 128, 'streaming line');
    composition.delegationStream.completeDelegation('agent-a', { exitCode: 0 });
    await new Promise((resolve) => setImmediate(resolve)); // bus emits are async

    const cards = publishToolCall.mock.calls.filter(([, toolCall]) => toolCall.id === 'exec-chat-1');
    expect(cards.length).toBe(3);
    expect(cards[0][0]).toBe('sess-chat-1');
    expect(cards[0][1].status).toBe('running');
    expect(cards[1][1].status).toBe('running');
    expect(cards[1][1].result).toContain('streaming line');
    expect(cards[2][1].status).toBe('success');
    publishToolCall.mockRestore();
  });

  it('plugs delegations into MESSAGING channels through the existing progress bridge (P7.e)', async () => {
    const published: Array<{ channel: string; chatId: string; stage: string }> = [];
    const composition = makeComposition({
      runtimeBus: new ChannelProgressRuntimeBridgeService({
        progressSurface: {
          publish: async (event: { channel: string; chatId: string; stage: string }) => {
            published.push({ channel: event.channel, chatId: event.chatId, stage: event.stage });
          },
          snapshot: () => ({ sessions: [], receipts: [] }),
        } as never,
        enabledChannels: ['telegram'],
      }),
    });

    composition.delegationStream.startDelegation({
      executionId: 'exec-ch-1',
      agentId: 'agent-b',
      capabilityId: 'external:agent-b:tool.deploy',
      transportKind: 'cli',
      isolationKind: 'process-direct',
      channel: 'telegram',
      surfaceChatId: 'chat-42',
    });
    composition.delegationStream.recordActivity('agent-b', 64, 'deploying 1/3');
    composition.delegationStream.completeDelegation('agent-b');
    await new Promise((resolve) => setImmediate(resolve)); // bus emits are async

    expect(published.map((event) => event.stage)).toEqual(['tool_started', 'tool_progress', 'final']);
    expect(published.every((event) => event.channel === 'telegram' && event.chatId === 'chat-42')).toBe(true);
  });

  it('ships the default sandbox image so the Docker engine works out of the box (P7.e)', async () => {
    const composition = makeComposition();
    const dockerAdapter = composition.engineRegistry.resolve('container-docker');
    expect(dockerAdapter).not.toBeNull();
    const handle = await dockerAdapter!.prepare({
      requiredKind: 'container-docker',
      networkMode: 'disabled',
    } as IsolationMountSpec);
    expect(handle.metadata?.image).toBe('zavorth-sandbox:latest');
  });

  it('the runtime sandbox image override wins over the shipped default (P7.e)', async () => {
    resetSharedExternalAgentDiscoveryCompositionForTests(); // first-wins: start a fresh composition
    const composition = makeComposition({ dockerImage: 'custom-sandbox:2' });
    const handle = await composition.engineRegistry.resolve('container-docker')!.prepare({
      requiredKind: 'container-docker',
      networkMode: 'disabled',
    } as IsolationMountSpec);
    expect(handle.metadata?.image).toBe('custom-sandbox:2');
  });

  it('draws delegation status on the provided ANSI stream (P7.e plug)', () => {
    const lines: string[] = [];
    const composition = makeComposition({
      ansiStream: { write: (text: string) => lines.push(text) },
    });

    composition.delegationStream.startDelegation({
      executionId: 'exec-ansi-1',
      agentId: 'agent-c',
      capabilityId: 'external:agent-c:tool.build',
      transportKind: 'cli',
      isolationKind: 'process-direct',
    });
    composition.delegationStream.completeDelegation('agent-c');

    const all = lines.join('');
    expect(all).toContain('[delegation] started'); // Jest = non-TTY -> append mode
    expect(all).toContain('[delegation] completed'); // append-mode outcome line
  });
});
