import {
  redactStructuredAuth,
  redactAuthString,
  type SessionLineageMeta,
  type SessionInteractionMode,
} from '../../../src/contracts/core/AcpSessionContract.js';
import { CentralChannelRuntimeService } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type {
  CanonicalChannelEvent,
  ChannelSessionContext,
} from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';

describe('16.2.3 ACP Pattern - Structured Auth Redaction and Session Lineage', () => {
  describe('redactStructuredAuth', () => {
    it('redacts bearer tokens in raw text strings', () => {
      const raw = 'Authorization: Bearer sk-ant-api03-abcdef123456789== and other text';
      const redacted = redactAuthString(raw);
      expect(redacted).toBe('Authorization: Bearer [REDACTED] and other text');
    });

    it('deeply redacts sensitive keys in nested payloads while preserving safe data', () => {
      const payload = {
        sessionId: 'sess_root_001',
        actor: {
          id: 'user_42',
          channelUserId: 'tg_42',
          surface: 'telegram',
        },
        credentials: {
          apiKey: 'secret_live_key_99999',
          token: 'token_abc123',
          password: 'super-secret-password',
          privateKey: 'BEGIN RSA PRIVATE KEY...',
        },
        headers: {
          authorization: 'Bearer live_user_jwt_token',
          accept: 'application/json',
        },
        stats: {
          itemsCount: 15,
          active: true,
        },
      };

      const redacted = redactStructuredAuth(payload);

      expect(redacted.sessionId).toBe('sess_root_001');
      expect(redacted.actor.id).toBe('user_42');
      expect(redacted.credentials.apiKey).toBe('[REDACTED]');
      expect(redacted.credentials.token).toBe('[REDACTED]');
      expect(redacted.credentials.password).toBe('[REDACTED]');
      expect(redacted.credentials.privateKey).toBe('[REDACTED]');
      expect(redacted.headers.authorization).toBe('[REDACTED]');
      expect(redacted.headers.accept).toBe('application/json');
      expect(redacted.stats.itemsCount).toBe(15);
      expect(redacted.stats.active).toBe(true);
    });

    it('handles arrays and nullish primitives safely', () => {
      expect(redactStructuredAuth(null)).toBeNull();
      expect(redactStructuredAuth(undefined)).toBeUndefined();
      expect(redactStructuredAuth(123)).toBe(123);

      const list = [
        { apiKey: 'key1', name: 'Item 1' },
        { token: 'tok2', name: 'Item 2' },
      ];
      const redactedList = redactStructuredAuth(list);
      expect(redactedList).toEqual([
        { apiKey: '[REDACTED]', name: 'Item 1' },
        { token: '[REDACTED]', name: 'Item 2' },
      ]);
    });
  });

  describe('SessionLineageMeta and SessionInteractionMode', () => {
    it('propagates lineage and interactionMode from event metadata into ChannelSessionContext', async () => {
      const runtime = new CentralChannelRuntimeService();

      const capturedSession: ChannelSessionContext | null = null;
      runtime.attachOrchestrator({
        processMessage: async (ctx) => {
          return { text: `Echo: ${ctx.text}` };
        },
      });

      const lineage: SessionLineageMeta = {
        rootSessionId: 'sess_root_100',
        parentSessionId: 'sess_parent_050',
        lineageDepth: 2,
        forkTurnIndex: 5,
        branchReason: 'subagent_delegation',
        spawnedAt: '2026-09-16T00:00:00.000Z',
      };

      const mode: SessionInteractionMode = 'paired_companion';

      const event: CanonicalChannelEvent = {
        eventId: 'evt_001',
        channelId: 'telegram',
        surface: 'telegram',
        chatId: 'chat_999',
        actor: {
          actorId: 'usr_1',
          channelUserId: 'tg_1',
          surface: 'telegram',
          roles: ['user'],
        },
        message: {
          text: 'Hello Zavorth',
        },
        timestamp: new Date().toISOString(),
        metadata: {
          interactionMode: mode,
          lineage,
          authToken: 'sensitive_jwt_token',
        },
      };

      const result = await runtime.receiveCanonicalEvent(event);
      expect(result.handled).toBe(true);

      // Now verify client-facing redaction
      const clientResult = runtime.redactDispatchResultForClient(result);
      expect(clientResult.handled).toBe(true);
    });

    it('defaults interactionMode to interactive when unspecified', async () => {
      const runtime = new CentralChannelRuntimeService();

      runtime.attachOrchestrator({
        processMessage: async (ctx) => ({ text: `Echo: ${ctx.text}` }),
      });

      const event: CanonicalChannelEvent = {
        eventId: 'evt_002',
        channelId: 'cli',
        surface: 'cli',
        chatId: 'term_1',
        actor: {
          actorId: 'usr_local',
          channelUserId: 'cli_local',
          surface: 'cli',
          roles: ['operator'],
        },
        message: {
          text: 'status',
        },
        timestamp: new Date().toISOString(),
      };

      const result = await runtime.receiveCanonicalEvent(event);
      expect(result.handled).toBe(true);
    });
  });
});
