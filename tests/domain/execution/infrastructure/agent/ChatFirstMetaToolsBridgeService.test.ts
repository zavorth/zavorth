import {
  ChatFirstMetaToolsBridgeService,
  CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
} from '../../../../../src/domain/execution/infrastructure/agent/ChatFirstMetaToolsBridgeService.js';
import type { SystemConfigTool } from '../../../../../src/domain/ecosystem/tools/SystemConfigTool.js';
import type { SelfmodTool } from '../../../../../src/domain/ecosystem/tools/SelfmodTool.js';
import type { RememberFactTool } from '../../../../../src/domain/ecosystem/tools/RememberFactTool.js';
import type { KnowledgeRecallTool } from '../../../../../src/domain/ecosystem/tools/KnowledgeRecallTool.js';
import type { ModeEscalationService } from '../../../../../src/application/services/ModeEscalationService.js';

describe('ChatFirstMetaToolsBridgeService', () => {
  let mockSystemConfigTool: jest.Mocked<SystemConfigTool>;
  let mockSelfmodTool: jest.Mocked<SelfmodTool>;
  let mockRememberFactTool: jest.Mocked<RememberFactTool>;
  let mockKnowledgeRecallTool: jest.Mocked<KnowledgeRecallTool>;
  let mockModeEscalationService: jest.Mocked<ModeEscalationService>;
  let bridgeService: ChatFirstMetaToolsBridgeService;

  beforeEach(() => {
    mockSystemConfigTool = {
      name: 'system_config',
      execute: jest.fn().mockResolvedValue(JSON.stringify({ status: 'ok', updated: true })),
    } as unknown as jest.Mocked<SystemConfigTool>;

    mockSelfmodTool = {
      name: 'selfmod',
      execute: jest.fn().mockResolvedValue(JSON.stringify({ previewId: 'prev-123', success: true })),
    } as unknown as jest.Mocked<SelfmodTool>;

    mockRememberFactTool = {
      name: 'remember_fact',
      execute: jest.fn().mockResolvedValue('Remembered: convention saved in memory.'),
    } as unknown as jest.Mocked<RememberFactTool>;

    mockKnowledgeRecallTool = {
      name: 'knowledge_recall',
      execute: jest.fn().mockResolvedValue('Found 2 facts: rate limit policy is active.'),
    } as unknown as jest.Mocked<KnowledgeRecallTool>;

    mockModeEscalationService = {
      evaluateEscalation: jest.fn().mockResolvedValue({
        status: 'pending',
        requiredMode: 'builder',
        reason: 'Safe escalation required',
      }),
    } as unknown as jest.Mocked<ModeEscalationService>;

    bridgeService = new ChatFirstMetaToolsBridgeService({
      systemConfigTool: mockSystemConfigTool,
      selfmodTool: mockSelfmodTool,
      rememberFactTool: mockRememberFactTool,
      knowledgeRecallTool: mockKnowledgeRecallTool,
      modeEscalationService: mockModeEscalationService,
      now: () => new Date('2026-10-27T12:00:00Z'),
    });
  });

  describe('Semantic Intent Classification', () => {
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
      expect(mockModeEscalationService.evaluateEscalation).not.toHaveBeenCalled();
    });

    it('enforces mode escalation when a mutation is requested in chat mode', async () => {
      const evaluation = await bridgeService.evaluateChatFirstTurn({
        text: 'Lembre-se que em testes usamos jest',
        currentMode: 'chat',
        sessionId: 'session-2',
        userId: 'user-admin',
      });

      expect(evaluation.executionPosture).toBe('mode-escalation-required');
      expect(evaluation.canExecuteDirectly).toBe(false);
      expect(evaluation.requiredMode).toBe('builder');
      expect(evaluation.escalationReason).toContain('requires builder mode');
      expect(mockModeEscalationService.evaluateEscalation).toHaveBeenCalledWith(expect.objectContaining({
        sessionId: 'session-2',
        requiredMode: 'builder',
      }));
    });

    it('allows mutation directly when already in builder mode', async () => {
      const evaluation = await bridgeService.evaluateChatFirstTurn({
        text: 'Lembre-se que em testes usamos jest',
        currentMode: 'builder',
        sessionId: 'session-3',
      });

      expect(evaluation.executionPosture).toBe('fast-path-immediate');
      expect(evaluation.canExecuteDirectly).toBe(true);
      expect(mockModeEscalationService.evaluateEscalation).not.toHaveBeenCalled();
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
    it('executes remember_fact successfully and returns atomic receipt', async () => {
      const intent = bridgeService.classifyMetaIntent('Lembre-se que o timeout padrão é 5000ms');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(result.toolName).toBe('remember_fact');
      expect(result.receiptId).toBeDefined();
      expect(mockRememberFactTool.execute).toHaveBeenCalledWith(expect.objectContaining({
        fact: expect.stringContaining('5000ms'),
      }));
    });

    it('executes knowledge_recall successfully', async () => {
      const intent = bridgeService.classifyMetaIntent('O que decidimos sobre timeout?');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(result.toolName).toBe('knowledge_recall');
      expect(mockKnowledgeRecallTool.execute).toHaveBeenCalled();
    });

    it('executes system_config proposal successfully', async () => {
      const intent = bridgeService.classifyMetaIntent('Mude o provedor para Claude 3.5 Sonnet');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(result.toolName).toBe('system_config');
      expect(mockSystemConfigTool.execute).toHaveBeenCalled();
    });

    it('executes selfmod preview successfully', async () => {
      const intent = bridgeService.classifyMetaIntent('Modifique o arquivo README.md para adicionar a documentação');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(true);
      expect(result.toolName).toBe('selfmod');
      expect(mockSelfmodTool.execute).toHaveBeenCalled();
    });

    it('gracefully handles missing tool dependencies without crashing', async () => {
      const isolatedBridge = new ChatFirstMetaToolsBridgeService({});
      const intent = bridgeService.classifyMetaIntent('Lembre-se de algo');
      const result = await isolatedBridge.executeMetaAction(intent);

      expect(result.success).toBe(false);
      expect(result.error).toContain('RememberFactTool dependency is not attached');
    });

    it('captures tool execution exceptions and returns structured failure', async () => {
      mockRememberFactTool.execute.mockRejectedValueOnce(new Error('Database disk full'));
      const intent = bridgeService.classifyMetaIntent('Lembre-se de algo');
      const result = await bridgeService.executeMetaAction(intent);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database disk full');
    });
  });
});
