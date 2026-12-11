import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { buildInboundChannelEvent } from '../../../src/domain/channels/domain/contracts/ChannelMessageContract.js';
import { ChannelMeshOnboardingGate } from '../../../src/domain/channels/application/onboarding/ChannelMeshOnboardingGate.js';
import { GatewayEventBus } from '../../../src/infrastructure/gateway/src/gateways/events/GatewayEventBus';
import {
  ZavorthAgentGateway,
  type ZavorthAgentGatewayRuntime,
} from '../../../src/domain/execution/infrastructure/agent/ZavorthAgentGateway.js';
import {
  JsonAgentRunStore,
  MemoryAgentRunStore,
} from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunStore.js';
import {
  JsonAgentWorkflowQueueStore,
  MemoryAgentWorkflowQueueStore,
} from '../../../src/domain/execution/infrastructure/agent/AgentWorkflowQueueStore.js';
import { openAgentRuntimeSqliteDatabase } from '../../../src/domain/execution/infrastructure/agent/AgentRuntimeSqliteDatabase.js';
import { SqliteAgentWorkflowQueueStore } from '../../../src/domain/execution/infrastructure/agent/SqliteAgentWorkflowQueueStore.js';
import { SqliteAgentRunStore } from '../../../src/domain/execution/infrastructure/agent/flows/SqliteAgentRunStore.js';
import { MemoryReplyPort } from '../../../src/domain/execution/infrastructure/reply/ports/MemoryReplyPort';

import {
  type UniversalAgentExecutor,
  type UniversalAgentRun,
  type UniversalAgentWorkflowJob,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => {
    index += 1;
    return `${prefix}-${index}`;
  };
}

function createPassThroughOnboardingGate(): ChannelMeshOnboardingGate {
  return new ChannelMeshOnboardingGate({ isGlobalProfileComplete: () => true });
}

function createWorkflowRun(id: string, updatedAt: string): UniversalAgentRun {
  return {
    id,
    traceId: `trace-${id}`,
    requestId: `request-${id}`,
    sessionId: `session-${id}`,
    userId: 'grey',
    channel: 'web',
    title: id,
    input: `Resume ${id}`,
    status: 'queued',
    createdAt: updatedAt,
    updatedAt,
    summary: 'Waiting for durable execution.',
    events: [],
    toolExposure: {
      mode: 'safe',
      summary: 'safe',
      tools: [],
    },
    replyPorts: [],
    modelProfile: {
      providerLabel: 'test',
      modelLabel: 'test',
      routingPolicy: 'direct',
    },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
  };
}

function createWorkflowJobForRun(
  run: UniversalAgentRun,
  id: string,
  status: UniversalAgentWorkflowJob['status'],
  updatedAt: string,
): UniversalAgentWorkflowJob {
  return {
    id,
    kind: 'resume_after_approval',
    runId: run.id,
    approvalId: run.approvals[0]?.id || `approval-${id}`,
    request: {
      userId: run.userId,
      channel: run.channel,
      sessionId: run.sessionId,
      text: run.input,
      requestedTools: ['write_file'],
    },
    status,
    createdAt: run.createdAt,
    updatedAt,
    attempts: status === 'running' ? 1 : 0,
    maxAttempts: 3,
    leaseOwner: status === 'running' ? 'legacy-worker' : null,
    leaseExpiresAt: status === 'running' ? '2026-04-26T14:40:10.000Z' : null,
    lockedAt: status === 'running' ? updatedAt : null,
    heartbeatAt: status === 'running' ? updatedAt : null,
    nextRunAt: status === 'queued' ? updatedAt : null,
    backoffMs: 1000,
    completedAt: status === 'completed' ? updatedAt : null,
    failedAt: status === 'failed' ? updatedAt : null,
    cancelledAt: status === 'cancelled' ? updatedAt : null,
    lastError: status === 'failed' ? 'Legacy job failed.' : null,
    resultRunStatus: status === 'waiting_approval' || status === 'queued' || status === 'running'
      ? run.status
      : status,
    fencingToken: status === 'running' ? 1 : 0,
    metadata: {},
  };
}

function createSqliteGatewayStores(dbPath: string) {
  const db = openAgentRuntimeSqliteDatabase(dbPath);
  return {
    db,
    runStore: new SqliteAgentRunStore({ db }),
    workflowQueueStore: new SqliteAgentWorkflowQueueStore({ db }),
  };
}

// Contention budget: agent-run pipeline tests exceed the 5s Jest default
// when full-group parallel workers load the machine.
jest.setTimeout(120000);

describe('ZavorthAgentGateway', () => {
  it('runs a channel-neutral agent execution and replies through the origin port', async () => {
    const executor: UniversalAgentExecutor = ({ run }) => ({
      status: 'completed',
      summary: 'Comparei o workspace e preparei um resumo.',
      replyText: 'Resumo pronto no Dashboard.',
      events: [
        {
          kind: 'tool',
          title: 'workspace_compare',
          detail: 'Comparacao executada em modo leitura.',
          status: 'done',
        },
      ],
      artifacts: [
        {
          id: 'artifact-1',
          title: 'Resumo de mudancas',
          kind: 'report',
          createdAt: run.createdAt,
          sessionId: run.sessionId,
          status: 'ready',
        },
      ],
    });
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T12:00:00.000Z'),
      idFactory: createIdFactory(),
      defaultProviderLabel: 'OpenAI',
      defaultModelLabel: 'gpt-4o',
      executor,
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-1',
      text: 'compare o que mudou nessa pasta',
      requestedTools: ['read_file'],
      modelProfile: {
        routingPolicy: 'gateway',
        supportsTools: true,
      },
    });

    expect(result.ok).toBe(true);
    expect(result.run).toEqual(
      expect.objectContaining({
        status: 'completed',
        sessionId: 'session-1',
        channel: 'web',
        summary: 'Comparei o workspace e preparei um resumo.',
      }),
    );
    expect(result.run.toolExposure).toEqual(
      expect.objectContaining({
        mode: 'safe',
        tools: expect.arrayContaining([
          expect.objectContaining({
            id: 'read_file',
            risk: 'safe',
            requiresApproval: false,
          }),
        ]),
      }),
    );
    expect(result.run.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'input',
          title: 'Request received',
        }),
        expect.objectContaining({
          kind: 'tool',
          title: 'workspace_compare',
        }),
      ]),
    );
    expect(result.run.artifacts).toEqual([
      expect.objectContaining({
        id: 'artifact-1',
        status: 'ready',
      }),
    ]);
    expect(result.replies).toEqual([
      expect.objectContaining({
        runId: result.run.id,
        text: 'Resumo pronto no Dashboard.',
        port: expect.objectContaining({
          kind: 'web',
          label: 'ZavorthControl',
          primary: true,
        }),
      }),
    ]);
    expect(gateway.buildSnapshot().activeRun?.id).toBe(result.run.id);
  });

  it('subscribes to Channel Mesh events and routes normalized inbound messages through the gateway', async () => {
    const eventBus = new GatewayEventBus();
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(({ request }) => ({
      status: 'completed',
      summary: `Canal ${request.metadata?.platform} roteado.`,
      replyText: `Recebido de ${request.metadata?.platform}: ${request.text}`,
    }));
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-27T14:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const subscription = gateway.attachChannelMeshEventBus(eventBus, {}, {
      onboardingGate: createPassThroughOnboardingGate(),
    });

    await eventBus.emit(
      buildInboundChannelEvent({
        platform: 'slack',
        userId: 'U123',
        chatId: 'C-ops',
        rawText: 'compare o deploy',
        messageId: '171234.0001',
        now: new Date('2026-04-27T13:59:30.000Z'),
        fields: {
          channelId: 'C-ops',
        },
      }),
    );

    expect(executor).toHaveBeenCalledTimes(1);
    expect(executor.mock.calls[0]?.[0].request).toEqual(
      expect.objectContaining({
        userId: 'U123',
        sessionId: 'slack:C-ops',
        channel: 'api',
        text: 'compare o deploy',
        metadata: expect.objectContaining({
          source: 'channel-mesh',
          platform: 'slack',
          normalizedInboundMessage: true,
          channelMeshBridge: expect.objectContaining({
            source: 'ZavorthAgentGateway.attachChannelMeshEventBus',
            receivedAt: '2026-04-27T14:00:00.000Z',
          }),
        }),
      }),
    );
    expect(gateway.buildSnapshot({ activeSessionId: 'slack:C-ops' }).activeRun).toEqual(
      expect.objectContaining({
        channel: 'api',
        sessionId: 'slack:C-ops',
        input: 'compare o deploy',
      }),
    );

    subscription.detach();
    await eventBus.emit(
      buildInboundChannelEvent({
        platform: 'slack',
        userId: 'U123',
        chatId: 'C-ops',
        rawText: 'ignorar depois do detach',
        messageId: '171234.0002',
        now: new Date('2026-04-27T14:01:00.000Z'),
      }),
    );

    expect(executor).toHaveBeenCalledTimes(1);
    expect(gateway.listRuns()).toHaveLength(1);
  });

  it('accepts a selfmod service attached after bootstrap-time gateway construction', async () => {
    const createGoalPreview = jest.fn().mockResolvedValue({
      success: true,
      mode: 'goal',
      previewId: 'bootstrap-selfmod-preview-1',
      traceId: 'trace-bootstrap-selfmod',
      runId: 'run-bootstrap-selfmod',
      sessionId: 'telegram:4242',
      artifactId: 'bootstrap-selfmod-preview-1',
      summary: 'Preview de bootstrap preparado.',
      changeCount: 1,
      validationPlan: ['npm run runtime:check'],
      execution_lifecycle: [
        {
          kind: 'plan',
          status: 'planned',
          source: 'selfmod',
        },
      ],
    });
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-27T13:00:00.000Z'),
      idFactory: createIdFactory(),
      defaultProviderLabel: 'Zavorth',
      defaultModelLabel: 'modelo atual',
    });

    gateway.attachSelfModificationService({ createGoalPreview });

    const result = await gateway.handle({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:4242',
      text: 'proponha uma auto melhoria segura no boot',
      requestedTools: ['selfmod.preview'],
    });

    expect(createGoalPreview).toHaveBeenCalledWith('proponha uma auto melhoria segura no boot', 'operator');
    expect(result.run.status).toBe('completed');
    expect(result.run.summary).toBe('Preview de bootstrap preparado.');
    expect(result.run.metadata).toEqual(
      expect.objectContaining({
        selfModificationPreview: expect.objectContaining({
          previewId: 'bootstrap-selfmod-preview-1',
          previewFirst: true,
          applyServiceCalled: false,
          rollbackServiceCalled: false,
        }),
      }),
    );
    expect(result.replies[0].text).toContain('Apply was not executed.');
  });

  it('keeps run, trace and session identity on gateway replies delivered by MemoryReplyPort', async () => {
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T12:03:00.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed',
        summary: 'Identidade de run preservada.',
        replyText: 'Pacote pronto para entrega em memoria.',
      }),
    });

    const result = await gateway.handle({
      requestId: 'request-identity',
      traceId: 'trace-dashboard',
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-identity',
      text: 'confirme os identificadores do run',
      requestedTools: [],
    });
    const memoryPort = new MemoryReplyPort({
      now: () => new Date('2026-04-26T12:04:00.000Z'),
    });

    const deliveries = await memoryPort.sendAll(result.replies);

    expect(result.run).toEqual(
      expect.objectContaining({
        id: expect.stringMatching(/^agent-run-/),
        requestId: 'request-identity',
        traceId: 'trace-dashboard',
        sessionId: 'session-identity',
      }),
    );
    expect(result.run.metadata).toEqual(
      expect.objectContaining({
        traceId: 'trace-dashboard',
        adapterSource: 'universal-agent-runtime',
      }),
    );
    expect(deliveries).toEqual([
      expect.objectContaining({
        runId: result.run.id,
        deliveredAt: '2026-04-26T12:04:00.000Z',
        metadata: expect.objectContaining({
          traceId: 'trace-dashboard',
          sessionId: 'session-identity',
        }),
      }),
    ]);
  });

  it('queries local runs through the Run Observatory by run, trace, session and status', async () => {
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T12:04:30.000Z'),
      idFactory: createIdFactory(),
      executor: ({ request }) => ({
        status: request.text.includes('falhe') ? 'failed' : 'completed',
        summary: `Run ${request.traceId} processada.`,
        replyText: 'Run registrada.',
      }),
    });

    const first = await gateway.handle({
      requestId: 'request-observatory-1',
      traceId: 'trace-observatory-a',
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-observatory-a',
      text: 'responda algo simples',
      requestedTools: [],
    });
    const second = await gateway.handle({
      requestId: 'request-observatory-2',
      traceId: 'trace-observatory-b',
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-observatory-b',
      text: 'falhe de forma observavel',
      requestedTools: [],
    });

    expect(gateway.queryRuns({ runId: first.run.id }).runs).toEqual([
      expect.objectContaining({
        run: expect.objectContaining({ id: first.run.id }),
        matchedBy: ['runId'],
      }),
    ]);
    expect(gateway.queryRuns({ traceId: 'trace-observatory-b' }).runs).toEqual([
      expect.objectContaining({
        run: expect.objectContaining({ id: second.run.id }),
        matchedBy: ['traceId'],
      }),
    ]);
    expect(gateway.queryRuns({ sessionId: 'session-observatory-a' }).runs).toEqual([
      expect.objectContaining({
        run: expect.objectContaining({ id: first.run.id }),
        matchedBy: ['sessionId'],
      }),
    ]);
    expect(gateway.queryRuns({ status: 'failed' }).runs).toEqual([
      expect.objectContaining({
        run: expect.objectContaining({ id: second.run.id, status: 'failed' }),
        matchedBy: ['status'],
      }),
    ]);

    const snapshot = gateway.buildSnapshot({
      activeTraceId: 'trace-observatory-b',
      runStatus: 'failed',
    });

    expect(snapshot.activeRun?.id).toBe(second.run.id);
    expect(snapshot.runObservatory).toEqual(
      expect.objectContaining({
        query: expect.objectContaining({
          traceId: 'trace-observatory-b',
          status: 'failed',
        }),
        totalRuns: 2,
        matchedRuns: 1,
      }),
    );
    expect(snapshot.runObservatory.indexes.sessionIds).toEqual(
      expect.arrayContaining(['session-observatory-a', 'session-observatory-b']),
    );
  });

  it('keeps imported capability trust metadata observable in gateway snapshots', async () => {
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T12:04:30.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed',
        summary: 'Trust snapshot preservado.',
        replyText: 'Trust snapshot preservado.',
      }),
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-trust-snapshot',
      text: 'observe capabilities importadas',
      requestedTools: [],
      metadata: {
        coldContext: {
          skillContext: {
            trustSummary: {
              trusted: 0,
              safe: 1,
              quarantined: 1,
            },
            riskReports: [
              {
                kind: 'skill',
                id: 'imported-skill-draft',
                trustState: 'quarantined',
                quarantined: true,
              },
            ],
          },
          mcpContext: {
            trustSummary: {
              trusted: 1,
              safe: 0,
              quarantined: 0,
            },
            riskReports: [
              {
                kind: 'mcp',
                id: 'zavorth-core',
                trustState: 'trusted',
                quarantined: false,
              },
            ],
          },
        },
      },
    });

    const snapshot = gateway.buildSnapshot({
      activeRunId: result.run.id,
    });

    expect(snapshot.activeRun?.metadata.importedCapabilityTrust).toEqual(
      expect.objectContaining({
        skill: {
          trusted: 0,
          safe: 1,
          quarantined: 1,
        },
        mcp: {
          trusted: 1,
          safe: 0,
          quarantined: 0,
        },
        total: {
          trusted: 1,
          safe: 1,
          quarantined: 1,
        },
        hasQuarantined: true,
        blockedTools: ['imported-skill-draft'],
        toolExposureGatedByImportedCapabilityTrust: true,
      }),
    );
    expect((asPartial(snapshot.activeRun?.metadata.importedCapabilityTrust)).riskReports).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'imported-skill-draft',
          trustState: 'quarantined',
        }),
        expect.objectContaining({
          id: 'zavorth-core',
          trustState: 'trusted',
        }),
      ]),
    );
  });

  it('suppresses executor artifacts when the response decision says artifacts are not allowed', async () => {
    const executor: UniversalAgentExecutor = ({ run }) => ({
      status: 'completed',
      summary: 'Resposta simples processada.',
      replyText: 'Oi! Estou aqui.',
      artifacts: [
        {
          id: 'artifact-should-not-exist',
          title: 'Artefato indevido',
          kind: 'report',
          createdAt: run.createdAt,
          sessionId: run.sessionId,
          status: 'ready',
        },
      ],
    });
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T12:05:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-chat-only',
      text: 'responda oi',
      requestedTools: [],
      metadata: {
        artifactPolicy: {
          shouldCreateArtifact: false,
          shouldShowArtifactInChat: false,
          reason: 'conversation-response-does-not-create-artifact',
        },
      },
    });

    expect(result.run.status).toBe('completed');
    expect(result.run.artifacts).toEqual([]);
    expect(result.run.metadata).toEqual(
      expect.objectContaining({
        artifactPolicySuppressed: {
          count: 1,
          reason: 'conversation-response-does-not-create-artifact',
        },
      }),
    );
  });

  it('stops before sensitive tools and opens an approval request', async () => {
    const executor = jest.fn();
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-risky',
      text: 'rode um comando para corrigir tudo',
      requestedTools: ['shell.exec'],
    });

    expect(executor).not.toHaveBeenCalled();
    expect(result.ok).toBe(true);
    expect(result.run.status).toBe('waiting_approval');
    expect(result.run.approvals).toEqual([
      expect.objectContaining({
        title: 'Approve capability scope',
        risk: 'danger',
        status: 'pending',
      }),
    ]);
    expect(result.run.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'approval',
          status: 'pending',
        }),
      ]),
    );
    expect(result.replies[0]).toEqual(
      expect.objectContaining({
        text: expect.stringContaining('Capability Negotiation'),
        port: expect.objectContaining({
          kind: 'cli',
          label: 'Terminal',
        }),
      }),
    );
    expect(result.replies[0].text).toContain('Approval required: true');
  });

  it('approves a pending universal run and resumes the original executor', async () => {
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(({ run }) => ({
      status: 'completed',
      summary: 'Comando executado apos aprovacao.',
      replyText: 'Aprovado. Continuei a execucao com seguranca.',
      events: [
        {
          kind: 'tool',
          title: 'shell.exec',
          detail: `Run ${run.id} liberado.`,
          status: 'done',
        },
      ],
    }));
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:10:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const pending = await gateway.handle({
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-approval',
      text: 'rode npm test',
      requestedTools: ['shell.exec'],
    });

    const approvalId = pending.run.approvals[0].id;
    const approved = await gateway.approve(approvalId);

    expect(executor).toHaveBeenCalledTimes(1);
    expect(approved).toEqual(
      expect.objectContaining({
        ok: true,
        decision: 'approved',
        resumed: true,
      }),
    );
    expect(approved?.run.status).toBe('completed');
    expect(approved?.run.approvals[0].status).toBe('approved');
    expect(approved?.replies[0]).toEqual(
      expect.objectContaining({
        text: 'Aprovado. Continuei a execucao com seguranca.',
      }),
    );
  });

  it('resumes approved Echo Hands through the existing tool runtime without a parallel executor', async () => {
    const toolRuntime = {
      isAvailable: jest.fn(() => true),
      hasTool: jest.fn((toolName: string) => toolName === 'echo_hands'),
      executeTool: jest.fn().mockResolvedValue(
        JSON.stringify({
          ok: true,
          action: 'open_app',
          message: 'App iniciado: notepad.',
          approvalRequired: false,
        }),
      ),
    };
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:15:00.000Z'),
      idFactory: createIdFactory(),
      toolRuntime,
    });

    const pending = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-echo-tool-runtime',
      text: 'abra o notepad com Echo',
      requestedTools: ['echo_hands'],
      metadata: {
        echoHandsArgs: {
          action: 'open_app',
          args: { app: 'notepad' },
          risk: 'low',
        },
      },
    });

    const approved = await gateway.approve(pending.run.approvals[0].id);

    expect(toolRuntime.executeTool).toHaveBeenCalledWith(
      'echo_hands',
      expect.objectContaining({
        action: 'open_app',
        args: { app: 'notepad' },
        trusted: true,
        metadata: expect.objectContaining({
          governedBy: 'ToolExposurePolicy',
          sessionId: 'session-echo-tool-runtime',
        }),
      }),
      expect.objectContaining({ idempotencyKey: `${pending.run.id}:echo_hands`, attempt: 1 }),
    );
    expect(approved).toEqual(
      expect.objectContaining({
        ok: true,
        decision: 'approved',
        resumed: true,
        queued: false,
      }),
    );
    expect(approved?.run.status).toBe('completed');
    expect(approved?.run.summary).toBe('Echo Hands executed via governed tool runtime.');
    expect(approved?.workflowJob).toEqual(
      expect.objectContaining({
        status: 'completed',
        attempts: 1,
      }),
    );
  });

  it('approves a natural swarm proposal through the existing workflow and swarm service', async () => {
    const executor = jest.fn();
    const launchHierarchy = jest.fn();
    const launchHierarchyAndWait = jest.fn((input: unknown) => ({
      plan: {
        hierarchyId: input.hierarchyId,
        objective: input.objective,
        complexity: 'medium',
        maxDepth: 2,
        maxLeafRoles: 3,
        rootNodes: [],
        leafRoles: [{ id: 'planner', label: 'Planner', systemPrompt: 'Plan.' }],
        totalNodes: 1,
        traceId: input.hierarchyId,
        runId: input.hierarchyId,
        sessionId: null,
        execution_lifecycle: [],
        subagentReceipts: [{ roleId: 'planner', status: 'planned' }],
      },
      snapshot: {
        swarmId: input.hierarchyId,
        traceId: input.hierarchyId,
        runId: input.hierarchyId,
        sessionId: null,
        status: 'completed',
        objective: input.objective,
        roles: [],
        startedAt: '2026-04-26T13:18:00.000Z',
        finishedAt: '2026-04-26T13:18:01.000Z',
        synthesizedOutput: 'Swarm finalizou a revisao.',
        execution_lifecycle: [],
        subagentReceipts: [{ roleId: 'planner', status: 'completed' }],
      },
    }));
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:18:00.000Z'),
      idFactory: createIdFactory(),
      executor,
      swarmHierarchyService: asPartial({ launchHierarchy, launchHierarchyAndWait }),
    });

    const pending = await gateway.handle({
      userId: 'grey',
      channel: 'telegram',
      sessionId: 'session-natural-swarm',
      text: 'monte uma equipe de agentes para revisar esta arquitetura',
      requestedTools: ['swarm.run'],
    });
    const approved = await gateway.approve(pending.run.approvals[0].id);

    expect(executor).not.toHaveBeenCalled();
    expect(launchHierarchyAndWait).toHaveBeenCalledWith(
      expect.objectContaining({
        hierarchyId: pending.run.id,
        objective: 'monte uma equipe de agentes para revisar esta arquitetura',
        requestedBy: 'grey',
        surface: 'telegram',
      }),
    );
    expect(launchHierarchy).not.toHaveBeenCalled();
    expect(approved).toEqual(
      expect.objectContaining({
        ok: true,
        decision: 'approved',
        resumed: true,
        queued: false,
      }),
    );
    expect(approved?.run.status).toBe('completed');
    expect(approved?.run.metadata.swarmExecutionResult).toEqual(
      expect.objectContaining({
        source: 'DynamicHierarchySwarmService',
        launchServiceCalled: true,
        status: 'completed',
        asyncCompletionReturned: true,
      }),
    );
    expect(approved?.replies[0].text).toContain('Swarm finalizou a revisao.');
    expect(approved?.workflowJob).toEqual(
      expect.objectContaining({
        status: 'completed',
        attempts: 1,
      }),
    );
  });

  it('rejects a pending universal approval and atomically cancels every active sibling', async () => {
    const executor = jest.fn();
    const workflowQueueStore = new MemoryAgentWorkflowQueueStore();
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:20:00.000Z'),
      idFactory: createIdFactory(),
      workflowQueueStore,
      executor,
    });

    const pending = await gateway.handle({
      userId: 'grey',
      channel: 'telegram',
      sessionId: 'session-reject',
      text: 'edite o arquivo principal',
      requestedTools: ['write_file'],
    });

    const sibling = workflowQueueStore.upsertJob({
      ...createWorkflowJobForRun(
        pending.run,
        'reject-expired-sibling',
        'running',
        '2026-04-26T13:19:00.000Z',
      ),
      approvalId: 'reject-expired-sibling-approval',
      leaseExpiresAt: '2026-04-26T13:19:30.000Z',
    });
    expect(sibling).not.toBeNull();
    expect(workflowQueueStore.releaseExpiredLeases({
      now: '2026-04-26T13:19:31.000Z',
    })).toEqual([expect.objectContaining({ id: sibling!.id, status: 'queued' })]);

    const rejected = await gateway.reject(pending.run.id);

    expect(executor).not.toHaveBeenCalled();
    expect(rejected).toEqual(
      expect.objectContaining({
        ok: true,
        decision: 'rejected',
        resumed: false,
      }),
    );
    expect(rejected?.run.status).toBe('cancelled');
    expect(rejected?.run.approvals[0].status).toBe('rejected');
    expect(rejected?.run.metadata.lifecycleDefense).toEqual(
      expect.objectContaining({
        cancelled: expect.objectContaining({
          source: 'AgentRunRiskHooks',
          stage: 'cancelled',
          risk: 'danger',
          blocked: false,
          approvalRequiredToolIds: ['write_file'],
        }),
      }),
    );
    expect(rejected?.run.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'status',
          title: 'Defense hook cancelled',
          status: 'done',
          metadata: expect.objectContaining({
            source: 'AgentRunAuditHooks',
          }),
        }),
      ]),
    );
    expect(workflowQueueStore.listJobs()).toHaveLength(2);
    expect(workflowQueueStore.listJobs()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: sibling!.id, status: 'cancelled', leaseOwner: null }),
      expect.objectContaining({ id: rejected?.workflowJob?.id, status: 'cancelled', leaseOwner: null }),
    ]));
    expect(workflowQueueStore.releaseExpiredLeases({
      now: '2026-04-26T13:21:00.000Z',
    })).toEqual([]);
  });

  it('cancels a run without workflow jobs and leaves its terminal state unchanged on replay', () => {
    const runStore = new MemoryAgentRunStore();
    const run = runStore.upsertRun({
      ...createWorkflowRun('run-only-cancel', '2026-04-26T13:24:00.000Z'),
      status: 'running',
    });
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:25:00.000Z'),
      runStore,
    });

    const cancelled = gateway.cancelRun(run.id, {
      reason: 'Operator stopped the direct run.',
      requestedBy: 'operator-test',
    });

    expect(cancelled).toEqual(expect.objectContaining({
      ok: true,
      outcome: 'cancelled',
      abortedExecutions: 0,
      workflowJobs: [],
    }));
    expect(cancelled.run).toEqual(expect.objectContaining({
      id: run.id,
      status: 'cancelled',
      version: 1,
      metadata: expect.objectContaining({
        durableCancellation: expect.objectContaining({
          requestedBy: 'operator-test',
          reason: 'Operator stopped the direct run.',
          interruptionRequested: true,
        }),
      }),
    }));
    const terminal = runStore.getRun(run.id);
    expect(gateway.cancelRun(run.id)).toEqual(expect.objectContaining({
      ok: false,
      outcome: 'already_terminal',
      run: terminal,
    }));
    expect(runStore.getRun(run.id)).toEqual(terminal);
  });

  it('commits direct-run cancellation before abort and records its late finalization as stale', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-direct-cancel-race-'));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    let abortSawDurableCancellation = false;
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:25:15.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      executor: async ({ run, signal, authority }) => {
        expect(authority).toBeDefined();
        markStarted();
        await new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => {
            abortSawDurableCancellation = stores.runStore.getRun(run.id)?.status === 'cancelled';
            resolve();
          }, { once: true });
        });
        return {
          status: 'completed',
          summary: 'Late direct completion.',
          replyText: 'Late direct completion.',
        };
      },
    });
    let handling: ReturnType<ZavorthAgentGateway['handle']> | null = null;

    try {
      handling = gateway.handle({
        userId: 'grey',
        channel: 'web',
        sessionId: 'session-direct-cancel-race',
        text: 'run directly until cancellation',
        requestedTools: [],
      });
      await started;
      const [activeRun] = gateway.queryRuns({
        sessionId: 'session-direct-cancel-race',
        status: ['queued', 'thinking', 'running'],
        limit: 1,
      }).runs;
      expect(activeRun).toBeDefined();

      expect(gateway.cancelRun(activeRun!.run.id)).toEqual(expect.objectContaining({
        outcome: 'cancelled',
        abortedExecutions: 1,
        workflowJobs: [],
      }));
      const result = await handling;
      handling = null;

      expect(abortSawDurableCancellation).toBe(true);
      expect(result).toEqual(expect.objectContaining({
        ok: false,
        run: expect.objectContaining({ status: 'cancelled' }),
        replies: [],
      }));
      expect(stores.db.prepare(`
        SELECT operation, outcome, reason FROM agent_run_workflow_receipts
        WHERE run_id = ? AND operation = 'workflow_completed'
      `).get(activeRun!.run.id)).toEqual(expect.objectContaining({
        operation: 'workflow_completed',
        outcome: 'stale',
        reason: expect.stringContaining('already terminal with status cancelled'),
      }));
    } finally {
      if (handling) {
        const activeRun = gateway.queryRuns({ sessionId: 'session-direct-cancel-race', limit: 1 }).runs[0];
        if (activeRun) {
          gateway.cancelRun(activeRun.run.id);
        }
        await handling;
      }
      stores.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports already terminal without mutation when completion commits before cancellation', async () => {
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:25:30.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed',
        summary: 'Completed before cancellation.',
        replyText: 'Completed.',
      }),
    });
    const completed = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-completion-before-cancel',
      text: 'complete before cancellation',
      requestedTools: [],
    });
    const terminal = gateway.getRun(completed.run.id);

    expect(gateway.cancelRun(completed.run.id)).toEqual(expect.objectContaining({
      ok: false,
      outcome: 'already_terminal',
      run: terminal,
      workflowJobs: [],
      abortedExecutions: 0,
    }));
    expect(gateway.getRun(completed.run.id)).toEqual(terminal);
  });

  it('orders cancellation and approval by their persisted commit order', async () => {
    const first = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:26:00.000Z'),
      idFactory: createIdFactory(),
    });
    const cancelFirst = await first.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cancel-before-approval',
      text: 'edit after cancellation',
      requestedTools: ['write_file'],
    });

    expect(first.cancelRun(cancelFirst.run.id).outcome).toBe('cancelled');
    await expect(first.approve(cancelFirst.run.approvals[0].id)).resolves.toBeNull();
    expect(first.getRun(cancelFirst.run.id)?.status).toBe('cancelled');

    const second = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:27:00.000Z'),
      idFactory: createIdFactory(),
    });
    const approvalFirst = await second.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-approval-before-cancel',
      text: 'edit before cancellation',
      requestedTools: ['write_file'],
    });
    const approved = await second.approve(approvalFirst.run.approvals[0].id);
    expect(approved?.run.status).toBe('queued');

    const cancelled = second.cancelRun(approvalFirst.run.id);
    expect(cancelled.outcome).toBe('cancelled');
    expect(cancelled.workflowJobs).toEqual([
      expect.objectContaining({ status: 'cancelled', leaseOwner: null }),
    ]);
    expect(second.getRun(approvalFirst.run.id)?.status).toBe('cancelled');
  });

  it('persists run history through the configured store', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-runs-'));
    const filePath = path.join(dir, 'runs.json');
    const runStore = new JsonAgentRunStore({ filePath });
    const firstGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:30:00.000Z'),
      idFactory: createIdFactory(),
      runStore,
      executor: () => ({
        status: 'completed',
        summary: 'Run persistido.',
        replyText: 'Run persistido.',
      }),
    });

    const result = await firstGateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-persisted',
      text: 'registre esta run',
      requestedTools: [],
    });
    const secondGateway = new ZavorthAgentGateway({
      runStore: new JsonAgentRunStore({ filePath }),
    });

    expect(secondGateway.getRun(result.run.id)).toEqual(
      expect.objectContaining({
        id: result.run.id,
        sessionId: 'session-persisted',
        summary: 'Run persistido.',
      }),
    );

    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('hydrates legacy persisted runs with a derived trace id', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-legacy-runs-'));
    const filePath = path.join(dir, 'runs.json');
    fs.writeFileSync(
      filePath,
      `${JSON.stringify(
        {
          version: 'zavorth-universal-agent-runs/1',
          savedAt: '2026-04-26T13:35:00.000Z',
          runs: [
            {
              id: 'run-legacy',
              requestId: 'request-legacy',
              sessionId: 'session-legacy',
              userId: 'grey',
              channel: 'web',
              title: 'Run legado',
              input: 'pedido antigo',
              workspace: null,
              status: 'completed',
              createdAt: '2026-04-26T13:35:00.000Z',
              updatedAt: '2026-04-26T13:35:00.000Z',
              summary: 'Run salvo antes de traceId ser canonico.',
              events: [],
              toolExposure: {
                mode: 'unknown',
                summary: 'Sem ferramentas registradas.',
                tools: [],
              },
              replyPorts: [],
              modelProfile: {
                providerLabel: 'Zavorth',
                modelLabel: 'modelo legado',
                routingPolicy: 'unknown',
              },
              approvals: [],
              artifacts: [],
              memorySignals: [],
              metadata: {},
            },
          ],
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    const gateway = new ZavorthAgentGateway({
      runStore: new JsonAgentRunStore({ filePath }),
    });

    expect(gateway.getRun('run-legacy')).toEqual(
      expect.objectContaining({
        traceId: 'web:session-legacy:request-legacy',
        metadata: expect.objectContaining({
          traceId: 'web:session-legacy:request-legacy',
        }),
      }),
    );

    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('resumes an approved workflow after restart when a new executor is available', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-resume-'));
    const dbPath = path.join(dir, 'runtime.db');
    const stores = createSqliteGatewayStores(dbPath);
    const firstGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:40:00.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      executor: jest.fn(),
    });

    const pending = await firstGateway.handle({
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-durable-approval',
      text: 'rode npm test depois da aprovacao',
      requestedTools: ['shell.exec'],
      metadata: {
        originalInput: 'rode npm test depois da aprovacao',
      },
    });
    const approvalId = pending.run.approvals[0].id;
    const resumedExecutor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(
      ({ request, run }) => ({
        status: 'completed',
        summary: `Workflow duravel retomado para ${request.text}.`,
        replyText: 'Retomei a execucao depois do restart.',
        events: [
          {
            kind: 'tool',
            title: 'durable-resume',
            detail: run.id,
            status: 'done',
          },
        ],
      }),
    );
    const secondGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:45:00.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      executor: resumedExecutor,
    });

    const approved = await secondGateway.approve(approvalId);

    expect(resumedExecutor).toHaveBeenCalledTimes(1);
    expect(approved).toEqual(
      expect.objectContaining({
        ok: true,
        decision: 'approved',
        resumed: true,
        queued: false,
      }),
    );
    expect(approved?.run.status).toBe('completed');
    expect(approved?.workflowJob).toEqual(
      expect.objectContaining({
        runId: pending.run.id,
        approvalId,
        status: 'completed',
        attempts: 1,
      }),
    );
    expect(approved?.replies[0]).toEqual(
      expect.objectContaining({
        text: 'Retomei a execucao depois do restart.',
      }),
    );

    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('keeps approved workflow queued after restart until a worker processes it', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-queued-'));
    const dbPath = path.join(dir, 'runtime.db');
    const stores = createSqliteGatewayStores(dbPath);
    const firstGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:50:00.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });

    const pending = await firstGateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-durable-queue',
      text: 'edite um arquivo depois',
      requestedTools: ['write_file'],
    });
    const approvalId = pending.run.approvals[0].id;
    const secondGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T13:55:00.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });

    const approved = await secondGateway.approve(approvalId);

    expect(approved).toEqual(
      expect.objectContaining({
        ok: true,
        decision: 'approved',
        resumed: false,
        queued: true,
      }),
    );
    expect(approved?.run.status).toBe('queued');
    expect(approved?.workflowJob).toEqual(
      expect.objectContaining({
        status: 'queued',
        attempts: 0,
      }),
    );

    const workerExecutor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'Worker processou a fila duravel.',
      replyText: 'Fila duravel processada.',
    }));
    const workerGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:00:00.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      executor: workerExecutor,
    });

    const processed = await workerGateway.processQueuedWorkflows();

    expect(workerExecutor).toHaveBeenCalledTimes(1);
    expect(processed).toHaveLength(1);
    expect(processed[0].run.status).toBe('completed');
    expect(workerGateway.listWorkflowJobs()[0]).toEqual(
      expect.objectContaining({
        status: 'completed',
        attempts: 1,
      }),
    );

    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('executes one authoritative job per run and heartbeats and fences its siblings', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-run-group-'));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    const run = createWorkflowRun('grouped-workflow-run', '2026-04-26T14:05:00.000Z');
    const firstJob = createWorkflowJobForRun(run, 'grouped-workflow-first', 'queued', '2026-04-26T14:05:00.000Z');
    const siblingJob = createWorkflowJobForRun(run, 'grouped-workflow-sibling', 'queued', '2026-04-26T14:05:01.000Z');
    stores.runStore.upsertRun(run);
    stores.workflowQueueStore.upsertJob(firstJob);
    stores.workflowQueueStore.upsertJob(siblingJob);
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'The authoritative workflow completed once.',
      replyText: 'Completed once.',
    }));
    const heartbeatSpy = jest.spyOn(stores.workflowQueueStore, 'heartbeatJob');

    try {
      const gateway = new ZavorthAgentGateway({
        now: () => new Date('2026-04-26T14:05:02.000Z'),
        runStore: stores.runStore,
        workflowQueueStore: stores.workflowQueueStore,
        workflowWorkerId: 'worker-run-group',
        workflowLeaseMs: 60_000,
        executor,
      });
      const processed = await gateway.processQueuedWorkflows();

      expect(processed).toHaveLength(1);
      expect(processed[0]).toEqual(expect.objectContaining({
        ok: true,
        run: expect.objectContaining({ id: run.id, status: 'completed' }),
      }));
      expect(executor).toHaveBeenCalledTimes(1);
      expect(heartbeatSpy).toHaveBeenCalledWith(expect.objectContaining({ jobId: siblingJob.id }));
      expect(stores.workflowQueueStore.getJob(firstJob.id)).toEqual(expect.objectContaining({
        status: 'completed',
        leaseOwner: null,
      }));
      expect(stores.workflowQueueStore.getJob(siblingJob.id)).toEqual(expect.objectContaining({
        status: 'cancelled',
        resultRunStatus: 'cancelled',
        fencingToken: 2,
        leaseOwner: null,
        metadata: expect.objectContaining({ supersededByWorkflowJobId: firstJob.id }),
      }));
      const finalReceipt = stores.db.prepare(`
        SELECT job_ids_json FROM agent_run_workflow_receipts
        WHERE operation = 'workflow_completed' AND outcome = 'applied'
      `).get() as { job_ids_json: string };
      expect(JSON.parse(finalReceipt.job_ids_json)).toEqual([firstJob.id, siblingJob.id]);

      const terminalRun = stores.runStore.getRun(run.id);
      expect(await gateway.processQueuedWorkflows()).toEqual([]);
      expect(executor).toHaveBeenCalledTimes(1);
      expect(stores.runStore.getRun(run.id)).toEqual(terminalRun);
    } finally {
      heartbeatSpy.mockRestore();
      stores.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('cancels retained siblings in the same commit when the authoritative job retries', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-retry-group-'));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    const run = createWorkflowRun('retry-grouped-workflow-run', '2026-04-26T14:06:00.000Z');
    const firstJob = createWorkflowJobForRun(run, 'retry-grouped-workflow-first', 'queued', '2026-04-26T14:06:00.000Z');
    const siblingJob = createWorkflowJobForRun(run, 'retry-grouped-workflow-sibling', 'queued', '2026-04-26T14:06:01.000Z');
    stores.runStore.upsertRun(run);
    stores.workflowQueueStore.upsertJob(firstJob);
    stores.workflowQueueStore.upsertJob(siblingJob);
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => {
      throw new Error('Transient grouped workflow failure.');
    });

    try {
      const gateway = new ZavorthAgentGateway({
        now: () => new Date('2026-04-26T14:06:02.000Z'),
        runStore: stores.runStore,
        workflowQueueStore: stores.workflowQueueStore,
        workflowWorkerId: 'worker-retry-group',
        workflowBackoffMs: 60_000,
        workflowMaxAttempts: 3,
        executor,
      });
      const processed = await gateway.processQueuedWorkflows();

      expect(processed).toHaveLength(1);
      expect(processed[0].run.status).toBe('queued');
      expect(executor).toHaveBeenCalledTimes(1);
      expect(stores.workflowQueueStore.getJob(firstJob.id)).toEqual(expect.objectContaining({
        status: 'queued',
        attempts: 1,
        nextRunAt: '2026-04-26T14:07:02.000Z',
      }));
      expect(stores.workflowQueueStore.getJob(siblingJob.id)).toEqual(expect.objectContaining({
        status: 'cancelled',
        fencingToken: 2,
      }));
      const retryReceipt = stores.db.prepare(`
        SELECT job_ids_json FROM agent_run_workflow_receipts
        WHERE operation = 'workflow_retry' AND outcome = 'applied'
      `).get() as { job_ids_json: string };
      expect(JSON.parse(retryReceipt.job_ids_json)).toEqual([firstJob.id, siblingJob.id]);
      expect(await gateway.processQueuedWorkflows()).toEqual([]);
      expect(executor).toHaveBeenCalledTimes(1);
    } finally {
      stores.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leases queued workflows so another local worker cannot process the same job concurrently', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-lease-'));
    const dbPath = path.join(dir, 'runtime.db');
    const stores = createSqliteGatewayStores(dbPath);
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:10:00.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });
    const pending = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-lease',
      text: 'edite com lease',
      requestedTools: ['write_file'],
    });
    await gateway.approve(pending.run.approvals[0].id);

    let releaseExecutor!: () => void;
    let startedExecutor!: () => void;
    const started = new Promise<void>((resolve) => {
      startedExecutor = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseExecutor = resolve;
    });
    const workerAExecutor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(
      async () => {
        startedExecutor();
        await release;
        return {
          status: 'completed',
          summary: 'Worker A concluiu.',
          replyText: 'Worker A concluiu.',
        };
      },
    );
    const workerBExecutor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'Worker B nao deveria executar.',
      replyText: 'Worker B nao deveria executar.',
    }));
    const workerA = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:10:01.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowWorkerId: 'worker-a',
      workflowLeaseMs: 60_000,
      executor: workerAExecutor,
    });
    const workerB = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:10:02.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowWorkerId: 'worker-b',
      workflowLeaseMs: 60_000,
      executor: workerBExecutor,
    });

    const processingA = workerA.processQueuedWorkflows();
    await started;
    const processingB = await workerB.processQueuedWorkflows();
    releaseExecutor();
    const processedA = await processingA;

    expect(workerAExecutor).toHaveBeenCalledTimes(1);
    expect(workerBExecutor).not.toHaveBeenCalled();
    expect(processingB).toHaveLength(0);
    expect(processedA).toHaveLength(1);

    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('renews the workflow lease throughout a long-running execution', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-heartbeat-'));
    const dbPath = path.join(dir, 'runtime.db');
    const stores = createSqliteGatewayStores(dbPath);
    const queueStore = stores.workflowQueueStore;
    const seed = new ZavorthAgentGateway({
      runStore: stores.runStore,
      workflowQueueStore: queueStore,
    });
    const pending = await seed.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-heartbeat',
      text: 'execute with a continuous heartbeat',
      requestedTools: ['write_file'],
    });
    await seed.approve(pending.run.approvals[0].id);

    let releaseExecutor!: () => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseExecutor = resolve;
    });
    const worker = new ZavorthAgentGateway({
      runStore: stores.runStore,
      workflowQueueStore: queueStore,
      workflowWorkerId: 'worker-heartbeat',
      workflowLeaseMs: 1000,
      executor: async () => {
        markStarted();
        await release;
        return {
          status: 'completed',
          summary: 'Completed after continuous heartbeats.',
          replyText: 'Completed.',
        };
      },
    });
    const heartbeatSpy = jest.spyOn(queueStore, 'heartbeatJob');
    const processing = worker.processQueuedWorkflows();

    try {
      await started;
      await new Promise((resolve) => setTimeout(resolve, 450));
      expect(heartbeatSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    } finally {
      releaseExecutor();
      await processing;
      heartbeatSpy.mockRestore();
      stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ignores a stale worker completion after another worker claims the job', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-stale-completion-'));
    const dbPath = path.join(dir, 'runtime.db');
    const stores = createSqliteGatewayStores(dbPath);
    const queueStore = stores.workflowQueueStore;
    const seed = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:10:59.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: queueStore,
    });
    const pending = await seed.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-stale-completion',
      text: 'execute with a stale completion',
      requestedTools: ['write_file'],
    });
    await seed.approve(pending.run.approvals[0].id);

    let nowMs = Date.parse('2026-04-26T14:11:00.000Z');
    let releaseExecutor!: () => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseExecutor = resolve;
    });
    const staleWorker = new ZavorthAgentGateway({
      now: () => new Date(nowMs),
      runStore: stores.runStore,
      workflowQueueStore: queueStore,
      workflowWorkerId: 'worker-stale',
      workflowLeaseMs: 1000,
      executor: async () => {
        markStarted();
        await release;
        return {
          status: 'completed',
          summary: 'Stale worker must not win.',
          replyText: 'Stale worker must not win.',
        };
      },
    });
    const processing = staleWorker.processQueuedWorkflows();

    try {
      await started;
      nowMs = Date.parse('2026-04-26T14:11:03.000Z');
      queueStore.releaseExpiredLeases({ now: new Date(nowMs).toISOString() });
      const [newerClaim] = queueStore.claimQueuedJobs({
        workerId: 'worker-current',
        now: new Date(nowMs).toISOString(),
        leaseMs: 1000,
        limit: 1,
      });
      expect(newerClaim).toEqual(expect.objectContaining({
        leaseOwner: 'worker-current',
        fencingToken: 2,
      }));
    } finally {
      releaseExecutor();
    }

    const staleResult = await processing;
    expect(staleResult).toHaveLength(1);
    expect(staleResult[0]?.ok).toBe(false);
    expect(staleResult[0]?.replies).toHaveLength(0);
    expect(queueStore.listJobs({ limit: 1 })[0]).toEqual(expect.objectContaining({
      status: 'running',
      leaseOwner: 'worker-current',
      fencingToken: 2,
    }));

    const currentGateway = new ZavorthAgentGateway({
      runStore: stores.runStore,
      workflowQueueStore: queueStore,
    });
    expect(currentGateway.getRun(pending.run.id)?.status).toBe('queued');
    const staleReceipt = stores.db.prepare(`
      SELECT operation, outcome, reason
      FROM agent_run_workflow_receipts
      WHERE run_id = ? AND outcome = 'stale'
      ORDER BY created_at DESC
      LIMIT 1
    `).get(pending.run.id) as { operation: string; outcome: string; reason: string } | undefined;
    expect(staleReceipt).toEqual(expect.objectContaining({
      operation: 'workflow_completed',
      outcome: 'stale',
    }));
    expect(staleReceipt?.reason).toContain('fencing token does not match');
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('commits cancellation before abort and records the late completion as stale across restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-cancel-completion-race-'));
    const dbPath = path.join(dir, 'runtime.db');
    const stores = createSqliteGatewayStores(dbPath);
    const seed = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:11:59.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });
    const pending = await seed.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cancel-completion-race',
      text: 'execute until the operator cancels',
      requestedTools: ['write_file'],
    });
    await seed.approve(pending.run.approvals[0].id);
    const sibling = stores.workflowQueueStore.upsertJob({
      ...createWorkflowJobForRun(
        pending.run,
        'cancel-completion-sibling',
        'queued',
        '2026-04-26T14:11:59.500Z',
      ),
      approvalId: 'cancel-completion-sibling-approval',
    });
    let markStarted: () => void = () => undefined;
    let abortObserved = false;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const worker = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:12:00.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowWorkerId: 'worker-cancel-completion',
      workflowLeaseMs: 60_000,
      executor: async ({ run }) => {
        markStarted();
        const signal = run.metadata.voiceAbortSignal as AbortSignal | undefined;
        if (!signal || typeof signal.addEventListener !== 'function') {
          throw new Error('Expected the durable execution abort signal.');
        }
        await new Promise<void>((resolve) => {
          if (signal.aborted) {
            abortObserved = true;
            resolve();
            return;
          }
          signal.addEventListener('abort', () => {
            abortObserved = true;
            resolve();
          }, { once: true });
        });
        return {
          status: 'completed',
          summary: 'Late completion must not overwrite cancellation.',
          replyText: 'Late completion.',
        };
      },
    });
    let processing: ReturnType<ZavorthAgentGateway['processQueuedWorkflows']> | null = null;

    try {
      processing = worker.processQueuedWorkflows();
      await started;
      const cancelled = worker.cancelRun(pending.run.id, {
        reason: 'Operator cancelled the in-flight workflow.',
        requestedBy: 'operator-race-test',
      });

      expect(cancelled).toEqual(expect.objectContaining({
        ok: true,
        outcome: 'cancelled',
        abortedExecutions: 1,
      }));
      expect(stores.runStore.getRun(pending.run.id)).toEqual(expect.objectContaining({
        status: 'cancelled',
      }));
      expect(stores.workflowQueueStore.listJobs()).toHaveLength(2);
      expect(stores.workflowQueueStore.listJobs()).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: sibling!.id, status: 'cancelled', fencingToken: 2, leaseOwner: null }),
        expect.objectContaining({ approvalId: pending.run.approvals[0].id, status: 'cancelled', fencingToken: 2, leaseOwner: null }),
      ]));

      const processed = await processing;
      processing = null;
      expect(abortObserved).toBe(true);
      expect(processed).toEqual([
        expect.objectContaining({
          ok: false,
          run: expect.objectContaining({ status: 'cancelled' }),
          replies: [],
        }),
      ]);
      const staleReceipt = stores.db.prepare(`
        SELECT operation, outcome, reason FROM agent_run_workflow_receipts
        WHERE run_id = ? AND operation = 'workflow_completed' AND outcome = 'stale'
      `).get(pending.run.id) as { operation: string; outcome: string; reason: string } | undefined;
      expect(staleReceipt).toEqual(expect.objectContaining({
        operation: 'workflow_completed',
        outcome: 'stale',
      }));
      expect(staleReceipt?.reason).toContain('already terminal with status cancelled');

      const terminal = stores.runStore.getRun(pending.run.id);
      expect(worker.cancelRun(pending.run.id)).toEqual(expect.objectContaining({
        outcome: 'already_terminal',
        run: terminal,
      }));
      expect(stores.workflowQueueStore.releaseExpiredLeases({
        now: '2026-04-26T14:20:00.000Z',
      })).toEqual([]);
      const receiptCount = stores.db.prepare(`
        SELECT COUNT(*) AS count FROM agent_run_workflow_receipts WHERE run_id = ?
      `).get(pending.run.id) as { count: number };

      new ZavorthAgentGateway({
        now: () => new Date('2026-04-26T14:21:00.000Z'),
        runStore: stores.runStore,
        workflowQueueStore: stores.workflowQueueStore,
      });
      expect(stores.runStore.getRun(pending.run.id)).toEqual(terminal);
      expect(stores.db.prepare(`
        SELECT COUNT(*) AS count FROM agent_run_workflow_receipts WHERE run_id = ?
      `).get(pending.run.id)).toEqual(receiptCount);
    } finally {
      if (processing) {
        worker.cancelRun(pending.run.id);
        await processing;
      }
      stores.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    { maxAttempts: 1, lateOperation: 'workflow_failed' },
    { maxAttempts: 3, lateOperation: 'workflow_retry' },
  ])('does not persist $lateOperation after cancellation wins the late failure race', async ({ maxAttempts, lateOperation }) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `zavorth-agent-cancel-${lateOperation}-race-`));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    const seed = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:12:59.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowMaxAttempts: maxAttempts,
    });
    const pending = await seed.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cancel-retry-race',
      text: 'fail only after cancellation',
      requestedTools: ['write_file'],
    });
    await seed.approve(pending.run.approvals[0].id);
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const worker = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:13:00.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowWorkerId: 'worker-cancel-retry',
      workflowLeaseMs: 60_000,
      workflowMaxAttempts: maxAttempts,
      executor: async ({ run }) => {
        markStarted();
        const signal = run.metadata.voiceAbortSignal as AbortSignal | undefined;
        if (!signal || typeof signal.addEventListener !== 'function') {
          throw new Error('Expected the durable execution abort signal.');
        }
        await new Promise<void>((resolve) => {
          if (signal.aborted) {
            resolve();
            return;
          }
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
        throw new Error('Late executor failure must not schedule a retry.');
      },
    });
    let processing: ReturnType<ZavorthAgentGateway['processQueuedWorkflows']> | null = null;

    try {
      processing = worker.processQueuedWorkflows();
      await started;
      expect(worker.cancelRun(pending.run.id)).toEqual(expect.objectContaining({
        outcome: 'cancelled',
        abortedExecutions: 1,
      }));
      const processed = await processing;
      processing = null;

      expect(processed).toEqual([
        expect.objectContaining({
          ok: false,
          run: expect.objectContaining({ status: 'cancelled' }),
          replies: [],
        }),
      ]);
      expect(stores.workflowQueueStore.listJobs()).toEqual([
        expect.objectContaining({
          status: 'cancelled',
          nextRunAt: null,
          leaseOwner: null,
        }),
      ]);
      const lateReceipts = stores.db.prepare(`
        SELECT operation, outcome, reason FROM agent_run_workflow_receipts
        WHERE run_id = ? ORDER BY rowid ASC
      `).all(pending.run.id) as Array<{ operation: string; outcome: string; reason: string | null }>;
      expect(lateReceipts).toEqual(expect.arrayContaining([
        expect.objectContaining({ operation: lateOperation, outcome: 'stale' }),
      ]));
      await expect(worker.processQueuedWorkflows()).resolves.toEqual([]);
    } finally {
      if (processing) {
        worker.cancelRun(pending.run.id);
        await processing;
      }
      stores.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('backs off failed workflow jobs and retries when the next run time arrives', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-backoff-'));
    const dbPath = path.join(dir, 'runtime.db');
    const stores = createSqliteGatewayStores(dbPath);
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:20:00.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowMaxAttempts: 2,
      workflowBackoffMs: 1000,
    });
    const pending = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-backoff',
      text: 'rode com retry',
      requestedTools: ['shell.exec'],
    });
    await gateway.approve(pending.run.approvals[0].id);

    const failingWorker = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:20:01.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowWorkerId: 'worker-fail',
      workflowBackoffMs: 1000,
      workflowMaxAttempts: 2,
      executor: jest.fn(() => {
        throw new Error('falha transiente');
      }),
    });

    const failed = await failingWorker.processQueuedWorkflows();
    expect(failed).toHaveLength(1);
    expect(failed[0].run.status).toBe('queued');
    expect(failingWorker.listWorkflowJobs()[0]).toEqual(
      expect.objectContaining({
        status: 'queued',
        attempts: 1,
        backoffMs: 1000,
        lastError: 'falha transiente',
      }),
    );

    const earlyWorker = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:20:01.500Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      executor: jest.fn(() => ({
        status: 'completed',
        summary: 'cedo demais',
        replyText: 'cedo demais',
      })),
    });

    expect(await earlyWorker.processQueuedWorkflows()).toHaveLength(0);

    const retryExecutor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'Retry concluiu.',
      replyText: 'Retry concluiu.',
    }));
    const retryWorker = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:20:03.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowWorkerId: 'worker-retry',
      workflowBackoffMs: 1000,
      workflowMaxAttempts: 2,
      executor: retryExecutor,
    });

    const retried = await retryWorker.processQueuedWorkflows();

    expect(retryExecutor).toHaveBeenCalledTimes(1);
    expect(retried).toHaveLength(1);
    expect(retried[0].run.status).toBe('completed');
    expect(retryWorker.listWorkflowJobs()[0]).toEqual(
      expect.objectContaining({
        status: 'completed',
        attempts: 2,
      }),
    );

    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('resolves a queued run by identity when it is outside the 200-run hydration page', async () => {
    const runStore = new MemoryAgentRunStore();
    const queueStore = new MemoryAgentWorkflowQueueStore();
    const targetRun = createWorkflowRun('run-outside-hydration', '2026-04-26T14:25:00.000Z');
    runStore.saveRuns([
      targetRun,
      ...Array.from({ length: 200 }, (_, index) => createWorkflowRun(
        `hydrated-run-${index}`,
        new Date(Date.parse('2026-04-26T14:25:01.000Z') + index * 1000).toISOString(),
      )),
    ]);
    queueStore.upsertJob({
      id: 'job-outside-hydration',
      kind: 'resume_after_approval',
      runId: targetRun.id,
      approvalId: 'approval-outside-hydration',
      request: {
        userId: targetRun.userId,
        channel: targetRun.channel,
        sessionId: targetRun.sessionId,
        text: targetRun.input,
      },
      status: 'queued',
      createdAt: targetRun.createdAt,
      updatedAt: targetRun.updatedAt,
      attempts: 0,
      maxAttempts: 3,
      leaseOwner: null,
      leaseExpiresAt: null,
      lockedAt: null,
      heartbeatAt: null,
      nextRunAt: targetRun.updatedAt,
      backoffMs: 1000,
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      lastError: null,
      resultRunStatus: 'queued',
      metadata: {},
    });
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'The run outside the hydration page completed.',
      replyText: 'Completed by identity lookup.',
    }));
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:30:00.000Z'),
      idFactory: createIdFactory(),
      runStore,
      workflowQueueStore: queueStore,
      workflowWorkerId: 'worker-identity-lookup',
      executor,
    });

    expect(gateway.listRuns(201)).toHaveLength(200);
    const processed = await gateway.processQueuedWorkflows();

    expect(executor).toHaveBeenCalledTimes(1);
    expect(processed).toHaveLength(1);
    expect(processed[0]?.run).toEqual(expect.objectContaining({
      id: targetRun.id,
      status: 'completed',
    }));
    expect(queueStore.getJob('job-outside-hydration')).toEqual(expect.objectContaining({
      status: 'completed',
      lastError: null,
    }));
    expect(runStore.getRun(targetRun.id)?.status).toBe('completed');
  });

  it('uses claim fencing when failing a job whose original run is missing', async () => {
    const queueStore = new MemoryAgentWorkflowQueueStore();
    const job: UniversalAgentWorkflowJob = {
      id: 'missing-run-job',
      kind: 'resume_after_approval',
      runId: 'missing-run',
      approvalId: 'missing-run-approval',
      request: {
        userId: 'grey',
        channel: 'web',
        text: 'resume a missing run',
      },
      status: 'queued',
      createdAt: '2026-04-26T14:25:00.000Z',
      updatedAt: '2026-04-26T14:25:00.000Z',
      attempts: 0,
      maxAttempts: 3,
      leaseOwner: null,
      leaseExpiresAt: null,
      lockedAt: null,
      heartbeatAt: null,
      nextRunAt: '2026-04-26T14:25:00.000Z',
      backoffMs: 1000,
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      lastError: null,
      resultRunStatus: 'queued',
      metadata: {},
    };
    const siblingJob: UniversalAgentWorkflowJob = {
      ...structuredClone(job),
      id: 'missing-run-sibling',
      approvalId: 'missing-run-sibling-approval',
    };
    queueStore.upsertJob(job);
    queueStore.upsertJob(siblingJob);
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'The executor must not run without the original run.',
      replyText: 'Unexpected reply.',
    }));
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:26:00.000Z'),
      workflowQueueStore: queueStore,
      workflowWorkerId: 'worker-missing-run',
      executor,
    });
    await expect(gateway.processQueuedWorkflows({ limit: 1 })).resolves.toEqual([]);

    expect(executor).not.toHaveBeenCalled();
    expect(queueStore.getJob(job.id)).toEqual(expect.objectContaining({
      status: 'failed',
      version: 2,
      fencingToken: 2,
      leaseOwner: null,
    }));
    expect(queueStore.getJob(siblingJob.id)).toEqual(expect.objectContaining({
      status: 'cancelled',
      version: 2,
      fencingToken: 2,
      leaseOwner: null,
    }));
  });

  it('recovers expired workflow leases so another worker can continue', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-workflow-expired-'));
    const dbPath = path.join(dir, 'runtime.db');
    const stores = createSqliteGatewayStores(dbPath);
    const queueStore = stores.workflowQueueStore;
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:30:00.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: queueStore,
    });
    const pending = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-expired-lease',
      text: 'retome lease expirado',
      requestedTools: ['write_file'],
    });
    await gateway.approve(pending.run.approvals[0].id);
    const [claimedByOldWorker] = queueStore.claimQueuedJobs({
      workerId: 'old-worker',
      now: '2026-04-26T14:30:01.000Z',
      leaseMs: 1000,
      limit: 1,
    });

    expect(claimedByOldWorker).toEqual(
      expect.objectContaining({
        status: 'running',
        leaseOwner: 'old-worker',
      }),
    );

    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'Lease expirado recuperado.',
      replyText: 'Lease expirado recuperado.',
    }));
    const recoveryWorker = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:30:03.000Z'),
      idFactory: createIdFactory(),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowWorkerId: 'recovery-worker',
      workflowLeaseMs: 1000,
      executor,
    });

    const recovered = await recoveryWorker.processQueuedWorkflows();

    expect(executor).toHaveBeenCalledTimes(1);
    expect(recovered).toHaveLength(1);
    expect(recovered[0].run.status).toBe('completed');
    expect(recoveryWorker.listWorkflowJobs()[0]).toEqual(
      expect.objectContaining({
        status: 'completed',
        attempts: 2,
      }),
    );

    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('commits waiting approval with only its affected job', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-waiting-pair-'));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    const gateway = new ZavorthAgentGateway({
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });

    const pending = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-waiting-pair',
      text: 'edit after approval',
      requestedTools: ['write_file'],
    });
    const [affectedJob] = stores.workflowQueueStore.listJobs({ limit: 1 });
    expect(pending.run.status).toBe('waiting_approval');
    expect(affectedJob).toEqual(expect.objectContaining({
      runId: pending.run.id,
      status: 'waiting_approval',
    }));
    const waitingReceipt = stores.db.prepare(`
      SELECT job_ids_json FROM agent_run_workflow_receipts
      WHERE operation = 'waiting_approval' AND outcome = 'applied'
    `).get() as { job_ids_json: string };
    expect(JSON.parse(waitingReceipt.job_ids_json)).toEqual([affectedJob.id]);

    const unrelated = stores.workflowQueueStore.upsertJob({
      ...structuredClone(affectedJob),
      id: 'unrelated-running-job',
      approvalId: 'unrelated-approval',
      status: 'running',
      leaseOwner: 'another-worker',
      fencingToken: 7,
      version: 0,
    });
    await gateway.approve(pending.run.approvals[0].id);

    expect(stores.workflowQueueStore.getJob('unrelated-running-job')).toEqual(unrelated);
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('rolls back the waiting pair before trusted auto-approval when the receipt fails', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-waiting-rollback-'));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    stores.db.exec(`
      CREATE TRIGGER fail_waiting_receipt
      BEFORE INSERT ON agent_run_workflow_receipts
      BEGIN
        SELECT RAISE(ABORT, 'injected waiting receipt failure');
      END;
    `);
    const decide = jest.fn(() => ({ autoApprove: true }));
    const gateway = new ZavorthAgentGateway({
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      trustedOperator: asPartial<ZavorthAgentGatewayRuntime['trustedOperator']>({
        isEnabled: () => true,
        decide,
      }),
    });

    await expect(gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-waiting-rollback',
      text: 'edit after approval',
      requestedTools: ['write_file'],
    })).rejects.toMatchObject({
      message: expect.stringContaining('injected waiting receipt failure'),
    });

    expect(stores.runStore.listRuns()).toEqual([
      expect.objectContaining({ status: 'running', version: 0 }),
    ]);
    expect(stores.workflowQueueStore.listJobs()).toEqual([]);
    expect(stores.db.prepare('SELECT COUNT(*) AS count FROM agent_run_workflow_receipts').get()).toEqual({ count: 0 });
    expect(decide).not.toHaveBeenCalled();
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('persists waiting and queued receipts before trusted auto-approval without an executor', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-auto-queued-'));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    const gateway = new ZavorthAgentGateway({
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      trustedOperator: asPartial<ZavorthAgentGatewayRuntime['trustedOperator']>({
        isEnabled: () => true,
        decide: () => ({ autoApprove: true }),
      }),
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-auto-queued',
      text: 'edit after trusted approval',
      requestedTools: ['write_file'],
    });

    expect(result.run.status).toBe('queued');
    expect(stores.workflowQueueStore.listJobs({ limit: 1 })[0]?.status).toBe('queued');
    const operations = stores.db.prepare(`
      SELECT operation FROM agent_run_workflow_receipts ORDER BY rowid ASC
    `).all() as Array<{ operation: string }>;
    expect(operations.map((receipt) => receipt.operation)).toEqual([
      'waiting_approval',
      'approval_queued',
    ]);
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('returns the terminal pair produced by trusted auto-approval with an executor', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-auto-terminal-'));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    const gateway = new ZavorthAgentGateway({
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      executor: () => ({
        status: 'completed',
        summary: 'Trusted execution completed.',
        replyText: 'Completed.',
      }),
      trustedOperator: asPartial<ZavorthAgentGatewayRuntime['trustedOperator']>({
        isEnabled: () => true,
        decide: () => ({ autoApprove: true }),
      }),
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-auto-terminal',
      text: 'edit after trusted approval',
      requestedTools: ['write_file'],
    });

    expect(result.run.status).toBe('completed');
    expect(stores.workflowQueueStore.listJobs({ limit: 1 })[0]?.status).toBe('completed');
    const operations = stores.db.prepare(`
      SELECT operation FROM agent_run_workflow_receipts ORDER BY rowid ASC
    `).all() as Array<{ operation: string }>;
    expect(operations.map((receipt) => receipt.operation)).toEqual([
      'waiting_approval',
      'approval_queued',
      'workflow_started',
      'workflow_completed',
    ]);
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('preserves a live approval lease when another gateway starts during execution', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-live-approval-lease-'));
    const stores = createSqliteGatewayStores(path.join(dir, 'runtime.db'));
    let releaseExecutor: () => void = () => undefined;
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseExecutor = resolve;
    });
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(async () => {
      markStarted();
      await release;
      return {
        status: 'completed',
        summary: 'The live worker completed with its original lease.',
        replyText: 'Live worker completed.',
      };
    });
    const worker = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:39:02.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      workflowWorkerId: 'live-approval-worker',
      workflowLeaseMs: 60_000,
      executor,
    });
    const run: UniversalAgentRun = {
      ...createWorkflowRun('live-approval-run', '2026-04-26T14:39:00.000Z'),
      status: 'waiting_approval',
    };
    run.approvals = [{
      id: 'live-approval',
      runId: run.id,
      title: 'Approved before the live worker started',
      reason: 'Approval split regression coverage.',
      risk: 'danger',
      status: 'approved',
      createdAt: run.createdAt,
    }];
    const job = createWorkflowJobForRun(run, 'live-approval-job', 'queued', '2026-04-26T14:39:01.000Z');
    stores.runStore.upsertRun(run);
    stores.workflowQueueStore.upsertJob(job);
    let processing: Promise<unknown> | null = null;

    try {
      processing = worker.processQueuedWorkflows();
      await started;
      const runBeforeObserver = stores.runStore.getRun(run.id);
      const jobBeforeObserver = stores.workflowQueueStore.getJob(job.id);
      expect(jobBeforeObserver).toEqual(expect.objectContaining({
        status: 'running',
        leaseOwner: 'live-approval-worker',
      }));

      new ZavorthAgentGateway({
        now: () => new Date('2026-04-26T14:39:03.000Z'),
        runStore: stores.runStore,
        workflowQueueStore: stores.workflowQueueStore,
      });

      expect(stores.runStore.getRun(run.id)).toEqual(runBeforeObserver);
      expect(stores.workflowQueueStore.getJob(job.id)).toEqual(jobBeforeObserver);
      releaseExecutor();
      const processed = await processing;
      processing = null;
      expect(processed).toEqual([
        expect.objectContaining({
          ok: true,
          run: expect.objectContaining({ status: 'completed' }),
        }),
      ]);
      expect(executor).toHaveBeenCalledTimes(1);
      expect(stores.runStore.getRun(run.id)?.status).toBe('completed');
      expect(stores.workflowQueueStore.getJob(job.id)).toEqual(expect.objectContaining({
        status: 'completed',
        leaseOwner: null,
      }));
    } finally {
      releaseExecutor();
      if (processing) {
        await processing;
      }
      stores.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('atomically requeues an expired approval lease and revokes its fence', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-expired-approval-lease-'));
    const dbPath = path.join(dir, 'runtime.db');
    let stores = createSqliteGatewayStores(dbPath);
    const run: UniversalAgentRun = {
      ...createWorkflowRun('expired-approval-run', '2026-04-26T14:40:00.000Z'),
      status: 'waiting_approval',
    };
    run.approvals = [{
      id: 'expired-approval',
      runId: run.id,
      title: 'Approved before the lease expired',
      reason: 'Expired approval recovery coverage.',
      risk: 'danger',
      status: 'approved',
      createdAt: run.createdAt,
    }];
    const job = createWorkflowJobForRun(run, 'expired-approval-job', 'running', '2026-04-26T14:40:01.000Z');
    stores.runStore.upsertRun(run);
    stores.workflowQueueStore.upsertJob(job);
    stores.db.close();

    stores = createSqliteGatewayStores(dbPath);
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'Expired approval lease recovered.',
      replyText: 'Recovered.',
    }));
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:40:11.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
      executor,
    });

    expect(stores.runStore.getRun(run.id)).toEqual(expect.objectContaining({
      status: 'queued',
      version: 1,
    }));
    expect(stores.workflowQueueStore.getJob(job.id)).toEqual(expect.objectContaining({
      status: 'queued',
      version: 1,
      fencingToken: 2,
      leaseOwner: null,
      nextRunAt: '2026-04-26T14:40:11.000Z',
    }));
    await expect(gateway.processQueuedWorkflows()).resolves.toEqual([
      expect.objectContaining({ ok: true }),
    ]);
    expect(executor).toHaveBeenCalledTimes(1);
    expect(stores.runStore.getRun(run.id)?.status).toBe('completed');
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reconciles a legacy terminal run and active job during SQLite restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-reconcile-run-'));
    const dbPath = path.join(dir, 'runtime.db');
    let stores = createSqliteGatewayStores(dbPath);
    const run: UniversalAgentRun = {
      ...createWorkflowRun('legacy-terminal-run', '2026-04-26T14:40:00.000Z'),
      status: 'completed',
      summary: 'The run committed before the legacy job write.',
    };
    const job = createWorkflowJobForRun(
      run,
      'legacy-active-job',
      'running',
      '2026-04-26T14:40:01.000Z',
    );
    stores.runStore.upsertRun(run);
    stores.workflowQueueStore.upsertJob(job);
    stores.db.close();

    stores = createSqliteGatewayStores(dbPath);
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:40:02.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });

    expect(gateway.getRun(run.id)).toEqual(expect.objectContaining({
      status: 'completed',
      version: 0,
    }));
    expect(stores.workflowQueueStore.getJob(job.id)).toEqual(expect.objectContaining({
      status: 'completed',
      resultRunStatus: 'completed',
      version: 1,
      fencingToken: 2,
      leaseOwner: null,
    }));
    expect(stores.db.prepare(`
      SELECT operation, outcome FROM agent_run_workflow_receipts WHERE run_id = ?
    `).get(run.id)).toEqual({ operation: 'run_reconciled', outcome: 'applied' });
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reconciles a legacy terminal job and cancels older active jobs during restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-reconcile-job-'));
    const dbPath = path.join(dir, 'runtime.db');
    let stores = createSqliteGatewayStores(dbPath);
    const run = createWorkflowRun('legacy-active-run', '2026-04-26T14:40:00.000Z');
    const olderJob = createWorkflowJobForRun(
      run,
      'legacy-older-queued-job',
      'queued',
      '2026-04-26T14:40:01.000Z',
    );
    const latestJob = createWorkflowJobForRun(
      run,
      'legacy-latest-completed-job',
      'completed',
      '2026-04-26T14:40:02.000Z',
    );
    stores.runStore.upsertRun(run);
    stores.workflowQueueStore.upsertJob(olderJob);
    stores.workflowQueueStore.upsertJob(latestJob);
    stores.db.close();

    stores = createSqliteGatewayStores(dbPath);
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:40:03.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });

    expect(gateway.getRun(run.id)).toEqual(expect.objectContaining({
      status: 'completed',
      version: 1,
    }));
    expect(stores.workflowQueueStore.getJob(latestJob.id)).toEqual(expect.objectContaining({
      status: 'completed',
      version: 0,
    }));
    expect(stores.workflowQueueStore.getJob(olderJob.id)).toEqual(expect.objectContaining({
      status: 'cancelled',
      resultRunStatus: 'cancelled',
      fencingToken: 1,
    }));
    const receipt = stores.db.prepare(`
      SELECT operation, outcome, job_ids_json FROM agent_run_workflow_receipts WHERE run_id = ?
    `).get(run.id) as { operation: string; outcome: string; job_ids_json: string };
    expect(receipt).toEqual(expect.objectContaining({ operation: 'run_reconciled', outcome: 'applied' }));
    expect(JSON.parse(receipt.job_ids_json)).toEqual([latestJob.id, olderJob.id]);
    stores.db.close();

    stores = createSqliteGatewayStores(dbPath);
    new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:40:04.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });
    expect(stores.db.prepare(`
      SELECT operation, outcome FROM agent_run_workflow_receipts WHERE run_id = ?
    `).all(run.id)).toEqual([{ operation: 'run_reconciled', outcome: 'applied' }]);
    expect(stores.workflowQueueStore.getJob(olderJob.id)?.status).toBe('cancelled');
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('records a terminal conflict separately from sibling cleanup across repeated restarts', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-reconcile-conflict-'));
    const dbPath = path.join(dir, 'runtime.db');
    let stores = createSqliteGatewayStores(dbPath);
    const run: UniversalAgentRun = {
      ...createWorkflowRun('legacy-conflicting-run', '2026-04-26T14:40:00.000Z'),
      status: 'completed',
      summary: 'The terminal run remains authoritative.',
    };
    const job = createWorkflowJobForRun(
      run,
      'legacy-conflicting-job',
      'failed',
      '2026-04-26T14:40:01.000Z',
    );
    const sibling = createWorkflowJobForRun(
      run,
      'legacy-conflicting-queued-sibling',
      'queued',
      '2026-04-26T14:40:00.500Z',
    );
    stores.runStore.upsertRun(run);
    stores.workflowQueueStore.upsertJob(job);
    stores.workflowQueueStore.upsertJob(sibling);
    stores.db.close();

    stores = createSqliteGatewayStores(dbPath);
    new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:40:02.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });

    expect(stores.runStore.getRun(run.id)).toEqual(expect.objectContaining({
      status: 'completed',
      version: 0,
    }));
    expect(stores.workflowQueueStore.getJob(job.id)).toEqual(expect.objectContaining({
      status: 'failed',
      version: 0,
    }));
    expect(stores.workflowQueueStore.getJob(sibling.id)).toEqual(expect.objectContaining({
      status: 'cancelled',
      version: 1,
      fencingToken: 1,
      leaseOwner: null,
    }));
    const receipts = stores.db.prepare(`
      SELECT operation, outcome, reason FROM agent_run_workflow_receipts
      WHERE run_id = ? ORDER BY rowid ASC
    `).all(run.id) as Array<{ operation: string; outcome: string; reason: string | null }>;
    expect(receipts).toHaveLength(2);
    expect(receipts.map((receipt) => receipt.operation)).toEqual(['run_reconciled', 'run_reconciled']);
    expect(receipts.map((receipt) => receipt.outcome)).toEqual(['stale', 'applied']);
    expect(receipts[0].reason).toContain('already terminal with status completed');
    stores.db.close();

    stores = createSqliteGatewayStores(dbPath);
    new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:40:03.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });
    expect(stores.db.prepare(`
      SELECT COUNT(*) AS count FROM agent_run_workflow_receipts WHERE run_id = ?
    `).get(run.id)).toEqual({ count: 2 });
    expect(stores.runStore.getRun(run.id)).toEqual(expect.objectContaining({
      status: 'completed',
      version: 0,
    }));
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('repairs a legacy approved run whose job remained waiting after restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-reconcile-approval-'));
    const dbPath = path.join(dir, 'runtime.db');
    let stores = createSqliteGatewayStores(dbPath);
    const run = createWorkflowRun('legacy-approved-run', '2026-04-26T14:40:00.000Z');
    run.approvals = [{
      id: 'legacy-approved-approval',
      runId: run.id,
      title: 'Approved before the split write',
      reason: 'Legacy approval split.',
      risk: 'danger',
      status: 'approved',
      createdAt: run.createdAt,
    }];
    const job = createWorkflowJobForRun(
      run,
      'legacy-waiting-job',
      'waiting_approval',
      '2026-04-26T14:40:01.000Z',
    );
    stores.runStore.upsertRun(run);
    stores.workflowQueueStore.upsertJob(job);
    stores.db.close();

    stores = createSqliteGatewayStores(dbPath);
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T14:40:02.000Z'),
      runStore: stores.runStore,
      workflowQueueStore: stores.workflowQueueStore,
    });

    expect(gateway.getRun(run.id)).toEqual(expect.objectContaining({ status: 'queued', version: 0 }));
    expect(stores.workflowQueueStore.getJob(job.id)).toEqual(expect.objectContaining({
      status: 'queued',
      resultRunStatus: 'queued',
      version: 1,
      nextRunAt: '2026-04-26T14:40:02.000Z',
    }));
    expect(stores.db.prepare(`
      SELECT operation, outcome FROM agent_run_workflow_receipts WHERE run_id = ?
    `).get(run.id)).toEqual({ operation: 'run_reconciled', outcome: 'applied' });
    stores.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('rejects paired JSON workflow transitions without persisting waiting state alone', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-json-pair-blocked-'));
    const runStore = new JsonAgentRunStore({ filePath: path.join(dir, 'runs.json') });
    const workflowQueueStore = new JsonAgentWorkflowQueueStore({
      filePath: path.join(dir, 'jobs.json'),
    });
    const gateway = new ZavorthAgentGateway({ runStore, workflowQueueStore });

    await expect(gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-json-pair-blocked',
      text: 'edit after approval',
      requestedTools: ['write_file'],
    })).rejects.toThrow('does not support atomic run/workflow commits');

    expect(runStore.listRuns()).toEqual([
      expect.objectContaining({ status: 'running', version: 0 }),
    ]);
    expect(workflowQueueStore.listJobs()).toEqual([]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
