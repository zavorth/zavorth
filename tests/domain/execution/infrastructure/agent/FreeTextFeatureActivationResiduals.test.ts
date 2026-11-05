/**
 * Honesty: free-text chat must not activate product features via keyword/regex packs.
 * Explicit slash tokens, structured decision fields, and callback_data remain deterministic.
 * Matrix: docs/product/free-text-purity-matrix.md (Package C).
 */
import { UniversalApprovalIntentResolver } from '../../../../../src/domain/execution/infrastructure/agent/UniversalApprovalIntentResolver.js';
/**
 * Plugin seam (P8/S2): this honesty suite consumes the telegram plugin's
 * bridge-control service through a dynamic import — zero compile-time
 * coupling to the plugin package.
 */
type TelegramZavorthBridgeControlServiceModule = typeof import(
  '../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramZavorthBridgeControlService.js'
);
type TelegramZavorthBridgeControlService = TelegramZavorthBridgeControlServiceModule['TelegramZavorthBridgeControlService'];
let TelegramZavorthBridgeControlServiceClass: TelegramZavorthBridgeControlService;
import { SharedSurfacePresentationCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfacePresentationCommandPack.js';
import { SurfaceOperationalIntentService } from '../../../../../src/domain/surface/application/SurfaceOperationalIntentService.js';
import { UserExperienceIntentRouter } from '../../../../../src/domain/gateway/application/UserExperienceIntentRouter.js';
import {
  equalPillarWeights,
  scoreLearnedKnowledgeIntent,
  LearnedKnowledgePlaneService,
} from '../../../../../src/domain/memory/learned-knowledge/index.js';
import {
  AGENT_TEAM_COMPILER_CONTRACT_VERSION,
  AgentRunService,
  AgentTeamCompilerService,
} from '../../../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


beforeAll(async () => {
  ({ TelegramZavorthBridgeControlService: TelegramZavorthBridgeControlServiceClass } = await import(
    '../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramZavorthBridgeControlService.js'
  ));
});
describe('Free-text → product feature residuals (agent-first honesty)', () => {
  it('does not approve from free-text phrases', () => {
    const resolver = new UniversalApprovalIntentResolver();
    const result = resolver.resolve({
      text: 'aprovo, pode continuar e autorizo',
      source: 'text',
      channel: 'telegram',
      userId: 'u1',
      sessionId: 's1',
      runs: [],
    });
    expect(result.status).toBe('not_approval_intent');
  });

  it('still resolves explicit slash approve tokens', () => {
    const resolver = new UniversalApprovalIntentResolver();
    const result = resolver.resolve({
      text: '/approve approval-xyz',
      decision: null,
      ref: null,
      source: 'slash-command',
      channel: 'telegram',
      userId: 'u1',
      sessionId: 's1',
      runs: [
        {
          id: 'run-1',
          traceId: 't',
          requestId: 'r',
          sessionId: 's1',
          userId: 'u1',
          channel: 'telegram',
          title: 'x',
          input: 'y',
          status: 'waiting_approval',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          summary: '',
          events: [],
          toolExposure: { mode: 'confirm', summary: '', tools: [] },
          replyPorts: [],
          modelProfile: { providerLabel: 't', modelLabel: 't', routingPolicy: 'direct' },
          approvals: [
            {
              id: 'approval-xyz',
              runId: 'run-1',
              title: 'ok',
              reason: 'r',
              risk: 'attention',
              status: 'pending',
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          artifacts: [],
          memorySignals: [],
          metadata: {},
        },
      ],
    });
    expect(result.status).toBe('resolved');
    expect(result.decision).toBe('approved');
  });

  it('does not map free-text bridge phrases to control actions', () => {
    const service = new TelegramZavorthBridgeControlServiceClass({
      zavorthBridgeControlService: {
        open: jest.fn(),
        restart: jest.fn(),
        status: jest.fn(),
        setModel: jest.fn(),
      },
      zavorthBridgePreferenceStore: {
        getPreferredModel: jest.fn(),
        setPreferredModel: jest.fn(),
        forUser: jest.fn(),
      },
    });
    expect(service.parseControlCommand('abrir zavorth bridge')).toBeNull();
    expect(service.parseControlCommand('status do zavorthbridge')).toBeNull();
    expect(service.parseControlCommand('/ag_open')).toEqual({ action: 'open' });
  });

  it('keeps parseRuntimeMaintenanceIntent as a free-text no-op', () => {
    const pack = new SharedSurfacePresentationCommandPack(asPartial({}));
    expect(pack.parseRuntimeMaintenanceIntent('se autorepare agora')).toBeNull();
    expect(pack.parseRuntimeMaintenanceIntent('recarregue o zavorth')).toBeNull();
  });

  it('does not keyword-route free-text inspection phrases into local-inspector', async () => {
    const service = new SurfaceOperationalIntentService({ semanticClassifier: null });
    const decision = await service.decideResponse({
      surface: 'web',
      text: 'liste os arquivos da pasta downloads e analise as imagens',
    });
    expect(decision.responsePath).not.toBe('local-inspector');
    expect(decision.mode).not.toBe('file-inspection');
  });

  it('UX router keeps free-text low-confidence answer (model-owned)', () => {
    const router = new UserExperienceIntentRouter();
    for (const text of [
      'resuma o estado atual e o link do PR',
      'compile uma equipe de agentes swarm',
      'se autorepare e recarregue o zavorth',
    ]) {
      const d = router.decide({ text });
      expect(d.kind).toBe('answer');
      expect(d.confidence).toBe('low');
      expect(d.explicitAction).toBe(false);
      expect(d.signals).toContain('free-text-model-owned');
    }
  });

  it('learned knowledge intent scorer never starves a pillar', () => {
    const equal = equalPillarWeights();
    // Signals only grow a pillar's hit budget within the equal baseline; no
    // phrase can drop or remove one (that would be keyword routing).
    for (const weights of [
      scoreLearnedKnowledgeIntent('what did we discuss about providers?'),
      scoreLearnedKnowledgeIntent('run the release checklist step by step'),
      scoreLearnedKnowledgeIntent('I prefer short answers'),
    ]) {
      expect(Object.keys(weights).sort()).toEqual(Object.keys(equal).sort());
      expect(weights.workflows).toBeGreaterThanOrEqual(equal.workflows);
      expect(weights.conversation).toBeGreaterThanOrEqual(equal.conversation);
      expect(weights['about-you']).toBeGreaterThanOrEqual(equal['about-you']);
      expect(weights.knowledge).toBeGreaterThanOrEqual(equal.knowledge);
    }
    const pack = new LearnedKnowledgePlaneService().buildPack({
      userId: 'purity-user',
      userMessage: 'arbitrary free text with no special words',
      tokenBudget: 400,
    });
    expect(pack.safety.noKeywordIntentRouting).toBe(true);
    expect(pack.pillarsQueried.sort()).toEqual(['about-you', 'conversation', 'knowledge', 'workflows'].sort());
  });

  it('agent team compiler ignores free-text team phrases without structured metadata', () => {
    const run = new AgentRunService({
      now: () => new Date('2026-05-04T00:40:00.000Z'),
    }).createRun({
      userId: 'purity',
      channel: 'cli',
      sessionId: 'session-purity-team',
      text: 'compile uma equipe de agentes swarm multi-agent team of subagents',
      requestedTools: ['workspace.read'],
    });
    const snapshot = new AgentTeamCompilerService().buildSnapshot({
      run,
      generatedAt: run.updatedAt,
    });
    expect(snapshot.contractVersion).toBe(AGENT_TEAM_COMPILER_CONTRACT_VERSION);
    expect(snapshot.status).toBe('not-needed');
    expect(snapshot.summary.requestedSwarm).toBe(false);
    expect(snapshot.summary.roleCount).toBe(0);
  });
});
