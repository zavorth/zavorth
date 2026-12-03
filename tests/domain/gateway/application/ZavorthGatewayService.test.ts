import { ZavorthGatewayService } from '../../../../src/domain/gateway/application/ZavorthGatewayService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthGatewayService', () => {
  it('aggregates gateway slices and forwards the effective workspace to team snapshots', async () => {
    const buildTeamSnapshot = jest.fn(() => ({
      generatedAt: '2026-04-02T12:00:00.000Z',
      summary: {
        total: 3,
        active: 1,
        resumable: 1,
        completedRecently: 1,
        executors: ['codex', 'external_executor'],
      },
      teams: [],
      narrative: {
        headline: '3 teams compostos.',
        operatorSummary: '1 retomada pronta.',
      },
    }));

    const service = new ZavorthGatewayService({
      now: () => new Date('2026-04-02T12:00:00.000Z'),
      capabilityCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          integrations: { ready: 2 },
        })),
      }),
      runtimeModesService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { ready: 4, partial: 1 },
          entries: [],
        })),
      }),
      securityMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          posture: {
            level: 'strong',
            label: 'Strong',
          },
          suggestedActions: [
            {
              id: 'security-review',
              label: 'Revisar policy',
              command: '/runtime',
              severity: 'warn',
              reason: 'Runtime principal exige revisao.',
            },
          ],
        })),
      }),
      teamCatalogService: asPartial({
        buildSnapshot: buildTeamSnapshot,
      }),
      sessionToolsService: asPartial({
        buildSnapshot: jest.fn(() => ({
          sessions: [{ id: 'session-1' }],
          continuity: {
            focusTask: {
              workspace: 'workspace-alpha',
            },
          },
        })),
      }),
      toolSurfaceService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { families: 7 },
        })),
      }),
      hookPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { supportedEvents: 2, coveredEvents: 2, registeredHooks: 3 },
        })),
      }),
      nodeMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            total: 2,
            paired: 1,
            pending: 1,
            online: 1,
            offline: 0,
            invokable: 1,
            capabilities: 3,
          },
          entries: [],
          selected: {
            id: 'node-alpha',
            maintenance: {
              supported: true,
              pending: 0,
              claimed: 0,
              latestStatus: 'completed',
              latestAction: 'repair',
              latestResultSummary: 'Repair concluido.',
              recoverKind: null,
            },
          },
          capabilityCatalog: [],
          suggestedActions: [],
          narrative: {
            headline: '2 nodes no control plane.',
            operatorSummary: '1 node pareado.',
          },
        })),
      }),
      pluginRegistryService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { total: 1 },
        })),
      }),
      remoteTransportService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            total: 3,
            ready: 2,
            partial: 1,
            planned: 0,
            disabled: 0,
            live: 2,
            reachable: 1,
            attentionRequired: 1,
            pendingWork: 2,
          },
          entries: [],
          selected: null,
          suggestedActions: [
            {
              id: 'transport-repair',
              label: 'Reparar transporte',
              command: '/transports repair node-host',
              severity: 'warn',
              reason: 'Node host aguardando heartbeat.',
            },
          ],
          narrative: {
            headline: 'Transportes remotos prontos.',
            operatorSummary: '2 prontos.',
          },
        })),
      }),
      platformCapabilityService: asPartial({
        getCapabilities: jest.fn(() => [
          { platform: 'telegram', readiness: 'ready' },
          { platform: 'discord', readiness: 'partial' },
        ]),
        getSummary: jest.fn(),
      }),
    });

    const snapshot = await service.buildSnapshot({
      sessionId: 'session-web-1',
      chatId: 'web:session-web-1',
      userId: 'telegram-admin',
    });

    expect(snapshot.generatedAt).toBe('2026-04-02T12:00:00.000Z');
    expect(snapshot.sessionTools).not.toBeNull();
    expect(snapshot.summary.channelsReady).toBe(2);
    expect(snapshot.summary.nodesPaired).toBe(1);
    expect(snapshot.summary.remoteTransportsReady).toBe(2);
    expect(snapshot.summary.sessionTargets).toBe(1);
    expect(snapshot.domains.summary).toEqual({
      total: 12,
      initialized: 12,
      pending: 0,
    });
    expect(snapshot.remoteTransports.summary.ready).toBe(2);
    expect(snapshot.controlPlane.summary).toEqual(
      expect.objectContaining({
        hooksRegistered: 3,
        hooksCovered: 2,
        runtimeModesReady: 4,
        runtimeModesPartial: 1,
        securityLevel: 'strong',
        remoteTransportsReady: 2,
        remoteAttention: 1,
        remotePendingWork: 2,
        toolFamilies: 7,
      }),
    );
    expect(snapshot.controlPlane.suggestedActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'security-review' }),
        expect.objectContaining({ id: 'transport-repair' }),
      ]),
    );
    expect(snapshot.controlPlane.narrative.operatorSummary).toContain('4 runtime(s) ready');
    expect(snapshot.narrative.operatorSummary).toContain('Focused workspace: workspace-alpha.');
    expect(buildTeamSnapshot).toHaveBeenCalledWith({ workspace: 'workspace-alpha' });
  });

  it('accepts an explicit workspace hint even without session context', async () => {
    const buildTeamSnapshot = jest.fn(() => ({
      generatedAt: '2026-04-02T12:00:00.000Z',
      summary: {
        total: 1,
        active: 0,
        resumable: 0,
        completedRecently: 0,
        executors: ['codex'],
      },
      teams: [],
      narrative: {
        headline: '1 team composto.',
        operatorSummary: 'idle',
      },
    }));

    const service = new ZavorthGatewayService({
      teamCatalogService: asPartial({
        buildSnapshot: buildTeamSnapshot,
      }),
      capabilityCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          integrations: { ready: 0 },
        })),
      }),
      runtimeModesService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { ready: 0 },
          entries: [],
        })),
      }),
      securityMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          posture: {
            level: 'guarded',
            label: 'Guarded',
          },
        })),
      }),
      toolSurfaceService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { families: 3 },
        })),
      }),
      hookPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { supportedEvents: 1 },
        })),
      }),
      nodeMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            total: 0,
            paired: 0,
            pending: 0,
            online: 0,
            offline: 0,
            invokable: 0,
            capabilities: 0,
          },
          entries: [],
          selected: null,
          capabilityCatalog: [],
          suggestedActions: [],
          narrative: {
            headline: 'Sem nodes.',
            operatorSummary: 'Nada pareado.',
          },
        })),
      }),
      pluginRegistryService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { total: 0 },
        })),
      }),
      platformCapabilityService: asPartial({
        getCapabilities: jest.fn(() => []),
        getSummary: jest.fn(),
      }),
    });

    await service.buildSnapshot({ workspaceHint: 'workspace-explicit' });

    expect(buildTeamSnapshot).toHaveBeenCalledWith({ workspace: 'workspace-explicit' });
  });

  it('hydrates the memory plane when a full builder is available', async () => {
    const service = new ZavorthGatewayService({
      memoryPlaneService: asPartial({
        buildSnapshotFast: jest.fn(() => ({
          generatedAt: '2026-04-02T12:00:00.000Z',
          summary: {
            persistedMemories: 0,
            relevantMemories: 0,
            replayTasks: 0,
            workflowRuns: 0,
            artifacts: 0,
            workspaceSignals: 0,
          },
          memory: { recent: [], relevant: [], categories: [], vectorRecall: false },
          replay: null,
          artifacts: { recent: [], kinds: [], latestLabel: null, reusableCount: 0 },
          workspace: null,
          suggestedActions: [],
          narrative: {
            headline: 'fast',
            operatorSummary: 'snapshot rapido',
          },
        })),
        buildSnapshot: jest.fn(async () => ({
          generatedAt: '2026-04-02T12:00:00.000Z',
          summary: {
            persistedMemories: 2,
            relevantMemories: 1,
            replayTasks: 1,
            workflowRuns: 1,
            artifacts: 3,
            workspaceSignals: 2,
          },
          memory: { recent: [], relevant: [], categories: ['workspace'], vectorRecall: true },
          replay: null,
          artifacts: { recent: [], kinds: ['doc'], latestLabel: 'briefing.md', reusableCount: 3 },
          workspace: null,
          suggestedActions: [],
          narrative: {
            headline: 'Memory, Replay & Artifacts',
            operatorSummary: 'snapshot hidratado',
          },
        })),
      }),
      capabilityCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          integrations: { ready: 0 },
        })),
      }),
      runtimeModesService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { ready: 0 },
          entries: [],
        })),
      }),
      securityMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          posture: {
            level: 'guarded',
            label: 'Guarded',
          },
        })),
      }),
      toolSurfaceService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { families: 1 },
        })),
      }),
      hookPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { supportedEvents: 0 },
        })),
      }),
      nodeMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            total: 0,
            paired: 0,
            pending: 0,
            online: 0,
            offline: 0,
            invokable: 0,
            capabilities: 0,
          },
          entries: [],
          selected: null,
          capabilityCatalog: [],
          suggestedActions: [],
          narrative: {
            headline: 'Sem nodes.',
            operatorSummary: 'Nada pareado.',
          },
        })),
      }),
      pluginRegistryService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { total: 0 },
        })),
      }),
      platformCapabilityService: asPartial({
        getCapabilities: jest.fn(() => []),
        getSummary: jest.fn(),
      }),
    });

    const snapshot = await service.buildHydratedSnapshot({
      sessionId: 'session-web-1',
      chatId: 'web:session-web-1',
      userId: 'telegram-admin',
    });

    expect(snapshot.memoryPlane.narrative.operatorSummary).toBe('snapshot hidratado');
    expect(snapshot.summary.memoryArtifacts).toBe(3);
  });

  it('prioritizes node mesh maintenance state for node host repair actions in the control plane', async () => {
    const service = new ZavorthGatewayService({
      capabilityCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          integrations: { ready: 0 },
        })),
      }),
      runtimeModesService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { ready: 1, partial: 0 },
          entries: [],
        })),
      }),
      securityMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          posture: {
            level: 'guarded',
            label: 'Guarded',
          },
          suggestedActions: [],
        })),
      }),
      toolSurfaceService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { families: 2 },
        })),
      }),
      hookPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { supportedEvents: 2, coveredEvents: 1, registeredHooks: 1 },
        })),
      }),
      nodeMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            total: 2,
            paired: 2,
            pending: 0,
            online: 2,
            offline: 0,
            invokable: 2,
            capabilities: 4,
          },
          entries: [
            {
              id: 'node-host-alpha',
              label: 'Node Host Alpha',
              kind: 'headless',
              transport: 'remote',
              status: 'online',
              pairingStatus: 'paired',
              paired: true,
              createdAt: '2026-04-05T12:00:00.000Z',
              updatedAt: '2026-04-05T12:10:00.000Z',
              pairedAt: '2026-04-05T12:01:00.000Z',
              lastSeenAt: '2026-04-05T12:10:00.000Z',
              requestedBy: 'ops',
              capabilityIds: ['node.maintenance'],
              hostHints: {
                hostname: 'alpha',
                platform: 'linux',
                workspace: 'workspace-alpha',
                surface: 'node-host',
              },
              notes: [],
              operatorSummary: 'Host aguardando repair operacional.',
              capabilities: [],
              canInvoke: true,
              nextAction: 'Acionar repair do host alpha.',
              trustLabel: 'trusted',
              pendingInvocations: 1,
              claimedInvocations: 0,
              recentInvocation: null,
              maintenance: {
                supported: true,
                pending: 1,
                claimed: 0,
                latestStatus: 'failed',
                latestAction: 'repair',
                latestResultSummary: 'Repair falhou no host.',
                recoverKind: 'queue-node-host-maintenance',
              },
            },
          ],
          selected: {
            id: 'node-passive',
            label: 'Node Passive',
            kind: 'desktop',
            transport: 'local',
            status: 'online',
            pairingStatus: 'paired',
            paired: true,
            createdAt: '2026-04-05T12:00:00.000Z',
            updatedAt: '2026-04-05T12:10:00.000Z',
            pairedAt: '2026-04-05T12:01:00.000Z',
            lastSeenAt: '2026-04-05T12:10:00.000Z',
            requestedBy: 'ops',
            capabilityIds: ['system.run'],
            hostHints: {
              hostname: 'passive',
              platform: 'windows',
              workspace: 'workspace-beta',
              surface: 'desktop',
            },
            notes: [],
            operatorSummary: 'Node passivo.',
            capabilities: [],
            canInvoke: true,
            nextAction: 'Acompanhar fila.',
            trustLabel: 'trusted',
            pendingInvocations: 0,
            claimedInvocations: 0,
            recentInvocation: null,
            maintenance: {
              supported: false,
              pending: 0,
              claimed: 0,
              latestStatus: null,
              latestAction: null,
              latestResultSummary: null,
              recoverKind: null,
            },
          },
          capabilityCatalog: [],
          suggestedActions: [],
          selectedActivity: null,
          narrative: {
            headline: '2 nodes no control plane.',
            operatorSummary: 'Node host precisa de repair.',
          },
        })),
      }),
      pluginRegistryService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { total: 0 },
        })),
      }),
      remoteTransportService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            total: 1,
            ready: 0,
            partial: 1,
            planned: 0,
            disabled: 0,
            live: 1,
            reachable: 0,
            attentionRequired: 1,
            pendingWork: 1,
          },
          entries: [],
          selected: null,
          suggestedActions: [
            {
              id: 'node-host-repair',
              label: 'Repair fallback remoto',
              command: '/transports repair node-host',
              severity: 'warn',
              reason: 'Fallback do plano remoto.',
            },
          ],
          narrative: {
            headline: 'Transportes remotos com atenção.',
            operatorSummary: 'Node host aguardando recover.',
          },
        })),
      }),
      platformCapabilityService: asPartial({
        getCapabilities: jest.fn(() => []),
        getSummary: jest.fn(),
      }),
    });

    const snapshot = await service.buildSnapshot();

    expect(snapshot.controlPlane.suggestedActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'node-host-repair',
          label: 'Trigger node host repair',
          reason: 'Acionar repair do host alpha.',
        }),
      ]),
    );
    expect(snapshot.controlPlane.suggestedActions.filter((entry) => entry.id === 'node-host-repair')).toHaveLength(1);
    expect(snapshot.controlPlane.narrative.operatorSummary).toContain('repair');
    expect(snapshot.controlPlane.narrative.operatorSummary).toContain('Node Host Alpha');
    expect(snapshot.narrative.operatorSummary).toContain('repair');
  });

  it('builds a domain snapshot from injected gateway-adjacent services', async () => {
    const service = new ZavorthGatewayService({
      channelRegistryService: asPartial({
        listChannels: jest.fn(() => [
          { id: 'telegram', readiness: 'ready' },
          { id: 'web', readiness: 'ready' },
        ]),
      }),
      sessionPlaneService: asPartial({
        buildStatusSummaryFast: jest.fn(() => ({
          summary: {
            sessions: 3,
            historyItems: 8,
            sendReady: true,
            spawnReady: true,
          },
          narrative: {
            headline: 'Sessions prontas.',
            operatorSummary: '3 sessoes visiveis.',
          },
        })),
      }),
      memoryPlaneService: asPartial({
        buildSnapshotFast: jest.fn(() => ({
          generatedAt: '2026-04-08T12:00:00.000Z',
          summary: {
            persistedMemories: 4,
            relevantMemories: 2,
            replayTasks: 1,
            workflowRuns: 1,
            artifacts: 5,
            workspaceSignals: 1,
            timelineEvents: 6,
            historicalEvents: 2,
            changedFacts: 1,
          },
          memory: { recent: [], relevant: [], categories: [], vectorRecall: true },
          timeline: { recent: [], conflicts: [], latestHistoricalAt: null },
          replay: null,
          artifacts: { recent: [], kinds: ['doc'], latestLabel: 'briefing.md', reusableCount: 5 },
          workspace: null,
          suggestedActions: [],
          narrative: {
            headline: 'Memory plane',
            operatorSummary: '5 artefatos e 4 memorias.',
          },
        })),
      }),
      nodeMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            total: 2,
            paired: 1,
            pending: 1,
            online: 1,
            offline: 1,
            invokable: 1,
            queued: 2,
            capabilities: 4,
          },
          entries: [],
          selected: null,
          capabilityCatalog: [],
          suggestedActions: [],
          narrative: {
            headline: 'Nodes ativos.',
            operatorSummary: '1 node pareado.',
          },
        })),
      }),
      remoteTransportService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            total: 2,
            ready: 1,
            partial: 1,
            planned: 0,
            disabled: 0,
            live: 1,
            reachable: 1,
            attentionRequired: 1,
            pendingWork: 1,
          },
          entries: [],
          selected: null,
          suggestedActions: [],
          narrative: {
            headline: 'Transportes ativos.',
            operatorSummary: '1 transporte pronto.',
          },
        })),
      }),
      securityMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: {
            totalModes: 3,
            coreReady: 2,
            extensionsReady: 1,
            gvisorActive: true,
            firecrackerReady: false,
            neverDowngrade: true,
          },
          posture: {
            level: 'strong',
            label: 'Strong',
          },
          narrative: {
            operatorSummary: 'Security forte.',
            trustBoundary: 'Boundary forte.',
          },
        })),
      }),
      platformRegistryService: asPartial({
        buildStatusSummarySnapshot: jest.fn(() => ({
          summary: {
            total: 6,
            plugins: 2,
            skills: 2,
            mcps: 1,
            collections: 1,
            recipes: 3,
          },
          catalogSync: {
            summary: 'ready',
          },
          narrative: {
            headline: 'Platform pronto.',
            operatorSummary: '2 plugins ativos.',
          },
        })),
      }),
      operationsHealthService: asPartial({
        readSnapshotFast: jest.fn(() => ({
          sidecars: {
            AIGateway: { enabled: true, ready: true },
            ZavorthTerminal: { enabled: true, ready: false },
          },
          errors: {
            recent: [{ message: 'last' }],
          },
          nodeMeshSmoke: {
            status: 'passed',
          },
          channels: {
            telegram: { enabled: true, ready: true },
            discordBridge: { enabled: true, configured: true },
            whatsapp: { enabled: true, started: true },
            slack: { enabled: false, ready: false },
          },
          storage: { freePercent: 42 },
          publish: { available: true, publishedAt: '2026-04-08T12:00:00.000Z' },
          remoteTransportDoctor: { summary: 'Remote ok.' },
          security: { needsAttention: false },
        })),
      }),
      providerControlPlaneService: asPartial({
        listProviders: jest.fn(() => [
          { id: 'openai', ready: true },
          { id: 'AIGateway', ready: true },
          { id: 'gemini', ready: false },
        ]),
        listProfiles: jest.fn(() => [
          { id: 'default', label: 'Default' },
          { id: 'coding', label: 'Coding' },
        ]),
        getCurrentConversationalProvider: jest.fn(() => 'AIGateway'),
        getCurrentConversationalModel: jest.fn(() => 'gpt-5.4'),
      }),
    });

    const snapshot = await service.buildDomainSnapshot();

    expect(snapshot.summary).toEqual({
      total: 12,
      initialized: 12,
      pending: 0,
    });
    expect(snapshot.domains.gateway.metrics.channels).toBe(2);
    expect(snapshot.domains.execution.metrics.decisionPipelineReady).toBe(true);
    expect(snapshot.domains.sessions.metrics.sessions).toBe(3);
    expect(snapshot.domains.memory.metrics.artifacts).toBe(5);
    expect(snapshot.domains.platform.metrics.plugins).toBe(2);
    expect(snapshot.domains.channels.metrics.remoteReady).toBeGreaterThanOrEqual(0);
    expect(snapshot.domains.nodes.metrics.queued).toBe(2);
    expect(snapshot.domains.transports.metrics.ready).toBe(1);
    expect(snapshot.domains.security.metrics.gvisorActive).toBe(true);
    expect(snapshot.domains.ops.metrics.nodeMeshReady).toBe(true);
    expect(snapshot.domains.providers.metrics.currentProvider).toBe('AIGateway');
  });
});
