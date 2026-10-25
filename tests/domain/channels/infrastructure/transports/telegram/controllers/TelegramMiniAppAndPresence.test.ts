import { EphemeralWebAccessTokenService } from '../../../../../../../src/security/EphemeralWebAccessTokenService';
import { OperatorPresenceService } from '../../../../../../../src/services/presence/OperatorPresenceService';
import { TelegramOpsRuntimeCommandService } from '../../../../../../../src/domain/channels/infrastructure/transports/telegram/controllers/TelegramOpsRuntimeCommandService';
import type { Context } from 'grammy';

describe('Telegram Mini App & Operator Presence (F11.6)', () => {
  describe('EphemeralWebAccessTokenService', () => {
    let service: EphemeralWebAccessTokenService;

    beforeEach(() => {
      service = new EphemeralWebAccessTokenService();
    });

    it('creates an ephemeral token with custom TTL and scope', () => {
      const record = service.createToken({
        userId: 'op-42',
        surface: 'telegram',
        ttlSeconds: 60,
        scope: 'dashboard_mini_app',
      });

      expect(record.token).toHaveLength(48);
      expect(record.userId).toBe('op-42');
      expect(record.surface).toBe('telegram');
      expect(record.scope).toBe('dashboard_mini_app');
      expect(record.used).toBe(false);
      expect(record.expiresAt).toBeGreaterThan(Date.now());
    });

    it('validates a valid token and rejects missing or non-existent token', () => {
      const record = service.createToken({
        userId: 'op-42',
        surface: 'telegram',
      });

      const validResult = service.validateToken(record.token);
      expect(validResult.valid).toBe(true);
      expect(validResult.userId).toBe('op-42');

      const invalidResult = service.validateToken('non-existent-token');
      expect(invalidResult.valid).toBe(false);
      expect(invalidResult.error).toBe('Token not found');

      const emptyResult = service.validateToken('');
      expect(emptyResult.valid).toBe(false);
    });

    it('consumes a token making it single-use', () => {
      const record = service.createToken({
        userId: 'op-99',
        surface: 'telegram',
      });

      const firstConsume = service.consumeToken(record.token);
      expect(firstConsume.valid).toBe(true);

      const secondConsume = service.consumeToken(record.token);
      expect(secondConsume.valid).toBe(false);
    });

    it('prunes expired tokens correctly', () => {
      const record = service.createToken({
        userId: 'op-expired',
        surface: 'telegram',
        ttlSeconds: -1, // Expired immediately
      });

      const result = service.validateToken(record.token);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Token expired');
    });
  });

  describe('OperatorPresenceService', () => {
    let service: OperatorPresenceService;

    beforeEach(() => {
      service = new OperatorPresenceService(500); // 500ms inactivity threshold for test
    });

    it('records operator presence and typing indicators', () => {
      service.recordOperatorPresence({
        id: 'op-1',
        name: 'Alice Operator',
        surface: 'telegram',
        sessionId: 'session-100',
        isTyping: true,
      });

      const snapshot = service.getSnapshot('session-100');
      expect(snapshot.activeOperatorCount).toBe(1);
      expect(snapshot.operators[0].name).toBe('Alice Operator');
      expect(snapshot.operators[0].surface).toBe('telegram');
      expect(snapshot.typingOperatorIds).toContain('op-1');

      service.setTyping('op-1', false);
      const snapshotAfterTyping = service.getSnapshot('session-100');
      expect(snapshotAfterTyping.typingOperatorIds).toHaveLength(0);
    });

    it('manages turn handoffs between agent, human operator, and shared', () => {
      const defaultHandoff = service.getTurnHandoff('session-200');
      expect(defaultHandoff.activeController).toBe('shared');

      service.setTurnHandoff('session-200', {
        controller: 'human_operator',
        operatorId: 'op-human',
        reason: 'Investigating high risk deployment',
      });

      const activeHandoff = service.getTurnHandoff('session-200');
      expect(activeHandoff.activeController).toBe('human_operator');
      expect(activeHandoff.operatorId).toBe('op-human');
      expect(activeHandoff.reason).toBe('Investigating high risk deployment');

      service.setTurnHandoff('session-200', {
        controller: 'agent',
        reason: 'Handing back control after manual fix',
      });

      const agentHandoff = service.getTurnHandoff('session-200');
      expect(agentHandoff.activeController).toBe('agent');
    });

    it('prunes inactive operators after threshold', async () => {
      service.recordOperatorPresence({
        id: 'op-short',
        name: 'Transient Operator',
        surface: 'web',
      });

      expect(service.getSnapshot().activeOperatorCount).toBe(1);

      await new Promise((resolve) => setTimeout(resolve, 600));

      const pruned = service.pruneInactive();
      expect(pruned).toBe(1);
      expect(service.getSnapshot().activeOperatorCount).toBe(0);
    });
  });

  describe('TelegramOpsRuntimeCommandService.handleZavorthControl', () => {
    it('creates an ephemeral token, records presence, and sends web_app button for HTTPS URLs', async () => {
      const mockZavorthControlService = {
        start: jest.fn().mockResolvedValue(undefined),
        getUrl: jest.fn().mockReturnValue('http://127.0.0.1:4000'),
        getPublicBaseUrl: jest.fn().mockReturnValue('https://zavorth.example.com'),
      };

      const mockSidecarStatus = {
        readSummary: jest.fn().mockReturnValue({
          AIGateway: { running: false, ready: false },
          ZavorthTerminal: { running: false, ready: false },
        }),
      };

      const service = new TelegramOpsRuntimeCommandService({
        zavorthControlService: mockZavorthControlService as unknown as any,
        remoteModeManager: {} as any,
        wslControl: {} as any,
        supervisedRuntimeService: {} as any,
        autoRepairService: {} as any,
      });

      // Inject sidecarStatus
      (service as any).sidecarStatus = mockSidecarStatus;

      const replyMock = jest.fn().mockResolvedValue(undefined);
      const mockCtx = {
        from: { id: 123456, first_name: 'Gabriel', last_name: 'Froes' },
        chat: { id: 987654 },
        reply: replyMock,
      } as unknown as Context;

      await service.handleZavorthControl(mockCtx);

      expect(mockZavorthControlService.start).toHaveBeenCalled();
      expect(replyMock).toHaveBeenCalledTimes(1);

      const [replyText, replyOpts] = replyMock.mock.calls[0];
      expect(replyText).toContain('Zavorth Dashboard Online');
      expect(replyOpts).toBeDefined();
      expect(replyOpts.reply_markup).toBeDefined();

      const inlineKeyboard = replyOpts.reply_markup.inline_keyboard;
      expect(inlineKeyboard).toBeDefined();
      expect(inlineKeyboard[0][0].text).toBe('📱 Open Dashboard (Mini App)');
      expect(inlineKeyboard[0][0].web_app).toBeDefined();
      expect(inlineKeyboard[0][0].web_app.url).toContain('https://zavorth.example.com/zavorthControl?auth_token=');

      // Verify token in EphemeralWebAccessTokenService
      const token = new URL(inlineKeyboard[0][0].web_app.url).searchParams.get('auth_token');
      expect(token).toBeDefined();
      const validation = EphemeralWebAccessTokenService.getInstance().validateToken(token!);
      expect(validation.valid).toBe(true);
      expect(validation.userId).toBe('123456');

      // Verify presence in OperatorPresenceService
      const presence = OperatorPresenceService.getInstance().getSnapshot('987654');
      expect(presence.activeOperatorCount).toBeGreaterThan(0);
      expect(presence.operators.some((o) => o.id === '123456')).toBe(true);
    });

    it('falls back to standard browser URL button when public URL is not HTTPS', async () => {
      const mockZavorthControlService = {
        start: jest.fn().mockResolvedValue(undefined),
        getUrl: jest.fn().mockReturnValue('http://127.0.0.1:4000'),
        getPublicBaseUrl: jest.fn().mockReturnValue(null),
      };

      const mockSidecarStatus = {
        readSummary: jest.fn().mockReturnValue({
          AIGateway: { running: false, ready: false },
          ZavorthTerminal: { running: false, ready: false },
        }),
      };

      const service = new TelegramOpsRuntimeCommandService({
        zavorthControlService: mockZavorthControlService as unknown as any,
        remoteModeManager: {} as any,
        wslControl: {} as any,
        supervisedRuntimeService: {} as any,
        autoRepairService: {} as any,
      });

      (service as any).sidecarStatus = mockSidecarStatus;

      const replyMock = jest.fn().mockResolvedValue(undefined);
      const mockCtx = {
        from: { id: 789 },
        reply: replyMock,
      } as unknown as Context;

      await service.handleZavorthControl(mockCtx);

      const [, replyOpts] = replyMock.mock.calls[0];
      const inlineKeyboard = replyOpts.reply_markup.inline_keyboard;
      expect(inlineKeyboard[0][0].text).toBe('🌐 Open Dashboard (Web)');
      expect(inlineKeyboard[0][0].url).toContain('http://127.0.0.1:4000/zavorthControl?auth_token=');
    });
  });
});
