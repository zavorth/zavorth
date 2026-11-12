import {
  ChatFirstMetaToolsBridgeService,
  CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
} from '../../../../../src/domain/execution/infrastructure/agent/ChatFirstMetaToolsBridgeService.js';
import { ProofLedgerService } from '../../../../../src/domain/execution/infrastructure/proof/ProofLedgerService.js';
import type { ModeEscalationService } from '../../../../../src/application/services/ModeEscalationService.js';
import type { ModeEscalationEvaluation } from '../../../../../src/contracts/core/ModeEscalationContract.js';

function createEscalationEvaluation(allowed: boolean): ModeEscalationEvaluation {
  return {
    allowed,
    request: allowed
      ? null
      : {
          id: 'mode-req-1',
          sessionId: 'session-2',
          requiredMode: 'builder',
          recommendedScope: 'once',
          reason: 'Executing knowledge modification requires builder mode.',
          status: 'pending',
          createdAt: '2026-10-27T12:00:00.000Z',
          updatedAt: '2026-10-27T12:00:00.000Z',
          resolution: { decidedAt: null, decidedBy: null, scope: null, grantId: null },
        },
    snapshot: {
      generatedAt: '2026-10-27T12:00:00.000Z',
      sessionId: 'session-2',
      baseMode: {
        id: 'chat',
        label: 'Chat',
        summary: '',
        description: '',
        defaultRuntimeProfile: 'light',
        runtimeProfile: 'light',
        profileAligned: true,
        visibleSurfaces: [],
        hiddenByDefault: [],
        escalationTargets: ['builder'],
        commands: { show: '', set: '', cliStatus: '', cliSet: '' },
      },
      effectiveMode: {
        id: 'chat',
        label: 'Chat',
        summary: '',
        description: '',
        defaultRuntimeProfile: 'light',
        runtimeProfile: 'light',
        profileAligned: true,
        visibleSurfaces: [],
        hiddenByDefault: [],
        escalationTargets: ['builder'],
        commands: { show: '', set: '', cliStatus: '', cliSet: '' },
      },
      status: allowed ? 'clear' : 'pending',
      activeGrants: [],
      pendingRequest: null,
      recentRequests: [],
      commands: { show: '', approve: '', reject: '', inspect: '', resolve: '' },
    },
  };
}

describe('ChatFirstMetaToolsBridgeService', () => {
  let toolRuntime: { executeTool: jest.Mock; hasTool: jest.Mock };
  let modeEscalationService: jest.Mocked<Pick<ModeEscalationService, 'evaluateEscalation'>>;
  let receiptLedger: ProofLedgerService;
  let bridgeService: ChatFirstMetaToolsBridgeService;

  beforeEach(() => {
    toolRuntime = {
      executeTool: jest.fn(async () => 'tool output'),
      hasTool: jest.fn(() => true),
    };
    modeEscalationService = {
      evaluateEscalation: jest.fn(async () => createEscalationEvaluation(false)),
    };
    receiptLedger = new ProofLedgerService();

    bridgeService = new ChatFirstMetaToolsBridgeService({
      toolRuntime,
      modeEscalationService,
      receiptLedger,
    });
  });

  describe('Meta Intent Classification', () => {
    it('classifies empty input as none', () => {
      const result = bridgeService.classifyMetaIntent('');
      expect(result.category).toBe('none');
      expect(result.toolName).toBeNull();
      expect(result.confidence).toBe(0);
    });

    it('classifies general coding or conversational requests as none', () => {
      const result = bridgeService.classifyMetaIntent('Escreva uma função que ordene um array em TypeScript');
      expect(result.category).toBe('none');
      expect(result.toolName).toBeNull();
    });

    it('classifies knowledge recall read requests accurately', () => {
      const result = bridgeService.classifyMetaIntent('O que você sabe sobre a arquitetura do projeto?');
      expect(result.category).toBe('knowledge');
      expect(result.actionType).toBe('read');
      expect(result.toolName).toBe('knowledge_recall');
      expect(result.confidence).toBeGreaterThanOrEqual(0.85);
      expect(result.parameters.query).toBeDefined();
    });

    it('classifies remember fact mutation requests accurately', () => {
      const result = bridgeService.classifyMetaIntent('Lembre-se que em projetos Node devemos usar sempre pnpm');
      expect(result.category).toBe('knowledge');
      expect(result.actionType).toBe('mutate');
      expect(result.toolName).toBe('remember_fact');
      expect(result.confidence).toBeGreaterThanOrEqual(0.9);
      expect(result.parameters.fact).toContain('pnpm');
    });

    it('classifies system config read requests accurately', () => {
      const result = bridgeService.classifyMetaIntent('Quais provedores de IA estão configurados?');
      expect(result.category).toBe('config');
      expect(result.actionType).toBe('read');
      expect(result.toolName).toBe('system_config');
      expect(result.parameters.action).toBe('list');
    });

    it('classifies system config mutation requests accurately', () => {
      const result = bridgeService.classifyMetaIntent('Mude o provedor padrão para Gemini 1.5 Pro');
      expect(result.category).toBe('config');
      expect(result.actionType).toBe('mutate');
      expect(result.toolName).toBe('system_config');
      expect(result.parameters.action).toBe('propose');
      expect(result.parameters.subsystemId).toBe('providers');
    });

    it('classifies selfmod inspect read requests accurately', () => {
      const result = bridgeService.classifyMetaIntent('Mostre o preview da auto-modificação');
      expect(result.category).toBe('selfmod');
      expect(result.actionType).toBe('read');
      expect(result.toolName).toBe('selfmod');
      expect(result.parameters.action).toBe('inspect');
    });

    it('classifies selfmod modification mutation requests accurately', () => {
      const result = bridgeService.classifyMetaIntent('Modifique o arquivo index.ts para adicionar a nova rota');
      expect(result.category).toBe('selfmod');
      expect(result.actionType).toBe('mutate');
      expect(result.toolName).toBe('selfmod');
      expect(result.parameters.action).toBe('preview');
      expect(result.parameters.instruction).toContain('index.ts');
    });

    it('classifies a voice status request as a read of the voice subsystem', () => {
      const result = bridgeService.classifyMetaIntent('Qual é o status da voz?');
      expect(result.category).toBe('config');
      expect(result.actionType).toBe('read');
      expect(result.toolName).toBe('system_config');
      expect(result.parameters.action).toBe('get');
      expect(result.parameters.subsystemId).toBe('voice-dictation');
    });

    it('classifies a hotkey request as a read of the voice subsystem', () => {
      const result = bridgeService.classifyMetaIntent('Qual é o atalho da ditação?');
      expect(result.category).toBe('config');
      expect(result.actionType).toBe('read');
      expect(result.toolName).toBe('system_config');
      expect(result.parameters.action).toBe('get');
      expect(result.parameters.subsystemId).toBe('voice-dictation');
    });

    it('classifies a hotkey change as a configuration of the voice subsystem', () => {
      const result = bridgeService.classifyMetaIntent('Mude o atalho da ditação para CommandOrControl+Alt+D');
      expect(result.category).toBe('config');
      expect(result.actionType).toBe('mutate');
      expect(result.toolName).toBe('system_config');
      expect(result.parameters.action).toBe('configure');
      expect(result.parameters.subsystemId).toBe('voice-dictation');
      expect(result.parameters.change).toEqual({
        action: 'set_hotkey',
        hotkeyAction: 'island.dictate',
        combo: 'CommandOrControl+Alt+D',
      });
    });

    it('classifies a consent request as a configuration of the voice subsystem', () => {
      const result = bridgeService.classifyMetaIntent('Autorize a voz para capturar o microfone');
      expect(result.category).toBe('config');
      expect(result.actionType).toBe('mutate');
      expect(result.toolName).toBe('system_config');
      expect(result.parameters.action).toBe('configure');
      expect(result.parameters.subsystemId).toBe('voice-dictation');
      expect(result.parameters.change).toEqual({
        action: 'grant_consent',
        scope: 'voice-capture-local',
      });
    });

    it('names the external paste capability when the operator asks for it', () => {
      const result = bridgeService.classifyMetaIntent('Libere o microfone para colar fora do Zavorth');
      expect(result.parameters.change).toEqual({
        action: 'grant_consent',
        scope: 'voice-paste-external',
      });
    });

    it('leaves the combination empty when the operator named none', () => {
      const result = bridgeService.classifyMetaIntent('Troque o atalho da ditação');
      expect(result.parameters.change).toEqual({
        action: 'set_hotkey',
        hotkeyAction: 'island.dictate',
        combo: '',
      });
    });

    it('does not mistake a voice request for the generic configuration', () => {
      const result = bridgeService.classifyMetaIntent('Mostre o atalho da ditação');
      expect(result.parameters.subsystemId).toBe('voice-dictation');
      expect(result.parameters.action).toBe('get');
    });
  });

  describe('Chat-First Turn Evaluation & Mode Escalation', () => {
    it('allows read-only meta operations in chat mode via immediate Fast-Path without approvals', async () => {
      const evaluation = await bridgeService.evaluateChatFirstTurn({
        text: 'O que você sabe sobre as diretrizes de commit?',
        currentMode: 'chat',
        sessionId: 'session-1',
      });

      expect(evaluation.version).toBe(CHAT_FIRST_META_TOOLS_BRIDGE_VERSION);
      expect(evaluation.executionPosture).toBe('fast-path-immediate');
      expect(evaluation.canExecuteDirectly).toBe(true);
      expect(evaluation.intent.actionType).toBe('read');
      expect(modeEscalationService.evaluateEscalation).not.toHaveBeenCalled();
    });

    it('requires escalation when the mode service denies the mutation and surfaces the pending request', async () => {
      const evaluation = await bridgeService.evaluateChatFirstTurn({
        text: 'Lembre-se que em testes usamos jest',
        currentMode: 'chat',
        sessionId: 'session-2',
        userId: 'user-admin',
      });

      expect(evaluation.executionPosture).toBe('mode-escalation-required');
      expect(evaluation.canExecuteDirectly).toBe(false);
      expect(evaluation.requiredMode).toBe('builder');
      expect(evaluation.approvalRequestId).toBe('mode-req-1');
      expect(evaluation.escalationReason).toContain('requires builder mode');
      expect(modeEscalationService.evaluateEscalation).toHaveBeenCalledWith(expect.objectContaining({
        sessionId: 'session-2',
        requiredMode: 'builder',
      }));
    });

    it('executes immediately when the mode service already allows the mutation', async () => {
      modeEscalationService.evaluateEscalation.mockResolvedValueOnce(createEscalationEvaluation(true));

      const evaluation = await bridgeService.evaluateChatFirstTurn({
        text: 'Lembre-se que em testes usamos jest',
        currentMode: 'chat',
        sessionId: 'session-2',
      });

      expect(evaluation.executionPosture).toBe('fast-path-immediate');
      expect(evaluation.canExecuteDirectly).toBe(true);
      expect(evaluation.approvalRequestId).toBeNull();
      expect(modeEscalationService.evaluateEscalation).toHaveBeenCalledTimes(1);
    });

    it('allows mutation directly when already in builder mode', async () => {
      const evaluation = await bridgeService.evaluateChatFirstTurn({
        text: 'Lembre-se que em testes usamos jest',
        currentMode: 'builder',
        sessionId: 'session-3',
      });

      expect(evaluation.executionPosture).toBe('fast-path-immediate');
      expect(evaluation.canExecuteDirectly).toBe(true);
      expect(modeEscalationService.evaluateEscalation).not.toHaveBeenCalled();
    });

    it('passes unhandled non-meta prompts through gracefully', async () => {
      const evaluation = await bridgeService.evaluateChatFirstTurn({
        text: 'Crie uma função matemática de multiplicação',
        currentMode: 'chat',
      });

      expect(evaluation.executionPosture).toBe('unhandled-pass-through');
      expect(evaluation.canExecuteDirectly).toBe(true);
      expect(evaluation.intent.category).toBe('none');
    });
  });

  describe('Meta Action Execution & Safety', () => {
    it('executes remember_fact through the agent tool runtime', async () => {
      const intent = bridgeService.classifyMetaIntent('Lembre-se que o timeout padrão é 5000ms');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(result.toolName).toBe('remember_fact');
      expect(toolRuntime.executeTool).toHaveBeenCalledWith('remember_fact', expect.objectContaining({
        fact: expect.stringContaining('5000ms'),
      }));
    });

    it('writes the execution receipt into the proof ledger', async () => {
      const intent = bridgeService.classifyMetaIntent('Lembre-se que o timeout padrão é 5000ms');
      const result = await bridgeService.executeMetaAction(intent);

      const events = receiptLedger.list();
      expect(events).toHaveLength(1);
      expect(result.receiptId).toBe(events[0].id);
      expect(events[0]).toEqual(expect.objectContaining({
        kind: 'memory',
        surface: 'chat-first',
        status: 'ok',
        riskLevel: 'medium',
        source: 'ChatFirstMetaToolsBridgeService',
      }));
    });

    it('executes knowledge_recall successfully', async () => {
      const intent = bridgeService.classifyMetaIntent('O que decidimos sobre timeout?');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(result.toolName).toBe('knowledge_recall');
      expect(toolRuntime.executeTool).toHaveBeenCalledWith('knowledge_recall', expect.anything());
    });

    it('executes system_config proposal successfully', async () => {
      const intent = bridgeService.classifyMetaIntent('Mude o provedor para Claude 3.5 Sonnet');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(result.toolName).toBe('system_config');
      expect(toolRuntime.executeTool).toHaveBeenCalledWith('system_config', expect.anything());
    });

    it('executes the voice shortcut change through the system_config meta-tool', async () => {
      const intent = bridgeService.classifyMetaIntent('Mude o atalho da ditação para F9');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(toolRuntime.executeTool).toHaveBeenCalledWith('system_config', expect.objectContaining({
        action: 'configure',
        subsystemId: 'voice-dictation',
        change: expect.objectContaining({ action: 'set_hotkey', combo: 'F9' }),
      }));
    });

    it('executes selfmod preview successfully', async () => {
      const intent = bridgeService.classifyMetaIntent('Modifique o arquivo README.md para adicionar a documentação');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(result.toolName).toBe('selfmod');
      expect(toolRuntime.executeTool).toHaveBeenCalledWith('selfmod', expect.anything());
    });

    it('reports a detached tool runtime without crashing', async () => {
      const isolatedBridge = new ChatFirstMetaToolsBridgeService({});
      const intent = bridgeService.classifyMetaIntent('Lembre-se de algo');
      const result = await isolatedBridge.executeMetaAction(intent);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Agent tool runtime is not attached');
    });

    it('reports an unregistered tool from the runtime catalog', async () => {
      toolRuntime.hasTool.mockReturnValueOnce(false);
      const intent = bridgeService.classifyMetaIntent('Lembre-se de algo');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(false);
      expect(result.error).toContain('is not registered in the agent tool runtime');
      expect(toolRuntime.executeTool).not.toHaveBeenCalled();
    });

    it('captures tool execution exceptions, returns structured failure and records it', async () => {
      toolRuntime.executeTool.mockRejectedValueOnce(new Error('Database disk full'));
      const intent = bridgeService.classifyMetaIntent('Lembre-se de algo');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database disk full');
      expect(receiptLedger.list()[0]).toEqual(expect.objectContaining({ status: 'failed' }));
    });
  });
});
