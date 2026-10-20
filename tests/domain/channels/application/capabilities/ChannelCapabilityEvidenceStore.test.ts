import {
  ChannelCapabilityEvidenceStore,
} from '../../../../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import { resolveSurfaceCapabilityPresentation } from '../../../../../src/domain/channels/application/capabilities/SurfaceCapabilityGate.js';
import { ZavorthChannelCapabilityAwarenessService } from '../../../../../src/domain/channels/application/capabilities/ZavorthChannelCapabilityAwarenessService.js';

describe('ChannelCapabilityEvidenceStore (Aditivo 1)', () => {
  let store: ChannelCapabilityEvidenceStore;
  let simulatedTime: Date;

  beforeEach(() => {
    ChannelCapabilityEvidenceStore.resetForTests();
    simulatedTime = new Date('2026-06-01T12:00:00.000Z');
    store = new ChannelCapabilityEvidenceStore({
      dbPath: ':memory:',
      now: () => simulatedTime,
    });
  });

  afterEach(() => {
    store.close();
    ChannelCapabilityEvidenceStore.resetForTests();
  });

  describe('Evidence Precedence and Resolution', () => {
    it('defaults to declared baseline when no evidence is recorded', () => {
      const telegramReactions = store.resolveAffordance('telegram', 'reactions');
      expect(telegramReactions.channelId).toBe('telegram');
      expect(telegramReactions.affordanceId).toBe('reactions');
      expect(telegramReactions.available).toBe(true);
      expect(telegramReactions.source).toBe('declared');
      expect(telegramReactions.driftDetected).toBe(false);

      const whatsappButtons = store.resolveAffordance('whatsapp', 'inline_buttons');
      expect(whatsappButtons.available).toBe(false);
      expect(whatsappButtons.source).toBe('declared');
    });

    it('prefers probed evidence over declared baseline', () => {
      store.recordEvidence({
        channelId: 'telegram',
        affordanceId: 'voice_reply',
        source: 'probed',
        available: false,
        reason: 'Bot scope missing voice send permission',
        confidence: 0.95,
      });

      const resolved = store.resolveAffordance('telegram', 'voice_reply');
      expect(resolved.source).toBe('probed');
      expect(resolved.available).toBe(false);
      expect(resolved.reason).toBe('Bot scope missing voice send permission');
      expect(resolved.driftDetected).toBe(true);
      expect(resolved.driftNote).toContain('Drift detected');
    });

    it('prefers observed evidence over probed and declared', () => {
      store.recordEvidence({
        channelId: 'discord',
        affordanceId: 'reactions',
        source: 'probed',
        available: true,
        confidence: 0.9,
      });

      store.recordEvidence({
        channelId: 'discord',
        affordanceId: 'reactions',
        source: 'observed',
        available: false,
        reason: 'REST 403 Missing Permissions: Add Reactions',
        confidence: 1.0,
      });

      const resolved = store.resolveAffordance('discord', 'reactions');
      expect(resolved.source).toBe('observed');
      expect(resolved.available).toBe(false);
      expect(resolved.reason).toContain('Missing Permissions');
      expect(resolved.driftDetected).toBe(true);
    });

    it('discards expired evidence and falls back to next precedence source', () => {
      // Record observed with 1 hour TTL
      store.recordEvidence({
        channelId: 'telegram',
        affordanceId: 'reactions',
        source: 'observed',
        available: false,
        reason: 'Temporary network degradation',
        ttlMs: 60 * 60 * 1000,
      });

      // Still valid at +30m
      simulatedTime = new Date('2026-06-01T12:30:00.000Z');
      expect(store.resolveAffordance('telegram', 'reactions').source).toBe('observed');

      // Expired at +2h -> falls back to declared
      simulatedTime = new Date('2026-06-01T14:00:00.000Z');
      const resolved = store.resolveAffordance('telegram', 'reactions');
      expect(resolved.source).toBe('declared');
      expect(resolved.available).toBe(true);
    });
  });

  describe('Drift Reporting and Probing', () => {
    it('lists drift when actual capability diverges from declared profile', () => {
      store.recordEvidence({
        channelId: 'whatsapp',
        affordanceId: 'inline_buttons',
        source: 'observed',
        available: true, // declared is false
        reason: 'Custom WhatsApp Cloud API interactive templates enabled',
      });

      const drifts = store.listDrift();
      expect(drifts.length).toBe(1);
      expect(drifts[0].channelId).toBe('whatsapp');
      expect(drifts[0].affordanceId).toBe('inline_buttons');
      expect(drifts[0].declared).toBe(false);
      expect(drifts[0].actual).toBe(true);
      expect(drifts[0].actualSource).toBe('observed');
    });

    it('returns declared evidence with an honest reason when no probe is registered', async () => {
      const probed = await store.probeChannelCapabilities('telegram');
      expect(probed.length).toBeGreaterThan(5);

      const reactions = probed.find((p) => p.affordanceId === 'reactions');
      expect(reactions).toBeDefined();
      expect(reactions?.source).toBe('declared');
      expect(reactions?.reason).toContain('no live probe registered');
    });

    it('records probed evidence from a registered live probe', async () => {
      store.registerCapabilityProbe('telegram', async () => [
        { affordanceId: 'slash_commands', available: true, reason: 'bot exposes 3 commands', confidence: 0.9 },
      ]);

      const probed = await store.probeChannelCapabilities('telegram', 'chat-1');
      const slash = probed.find((p) => p.affordanceId === 'slash_commands');
      expect(slash?.source).toBe('probed');
      expect(slash?.available).toBe(true);

      const reactions = probed.find((p) => p.affordanceId === 'reactions');
      expect(reactions?.source).toBe('declared');
    });

    it('writes nothing and falls back to declared when the probe fails or times out', async () => {
      store.registerCapabilityProbe('telegram', async () => {
        throw new Error('network down');
      });

      const probed = await store.probeChannelCapabilities('telegram');
      const slash = probed.find((p) => p.affordanceId === 'slash_commands');
      expect(slash?.source).toBe('declared');
      expect(slash?.reason).toContain('live probe failed');
    });
  });

  describe('Integration with SurfaceCapabilityGate & AwarenessService', () => {
    it('SurfaceCapabilityGate dynamically adapts presentation when evidence changes', () => {
      // Baseline Telegram has inline buttons
      const baseline = resolveSurfaceCapabilityPresentation({
        platform: 'telegram',
        evidenceStore: store,
      });
      expect(baseline.mode).toBe('interactive-cards');
      expect(baseline.supportsInlineButtons).toBe(true);

      // Degrade telegram inline buttons via observed evidence
      store.recordEvidence({
        channelId: 'telegram',
        affordanceId: 'inline_buttons',
        source: 'observed',
        available: false,
        reason: 'Client inline markup blocked',
      });
      store.recordEvidence({
        channelId: 'telegram',
        affordanceId: 'button_rows',
        source: 'observed',
        available: false,
        reason: 'Client inline markup blocked',
      });

      const degraded = resolveSurfaceCapabilityPresentation({
        platform: 'telegram',
        evidenceStore: store,
      });
      expect(degraded.mode).toBe('numbered-text');
      expect(degraded.supportsInlineButtons).toBe(false);
      expect(degraded.evidenceSource).toBe('observed');
    });

    it('ZavorthChannelCapabilityAwarenessService reflects evidence store integration', () => {
      const cleanStore = new ChannelCapabilityEvidenceStore({
        dbPath: ':memory:',
        now: () => simulatedTime,
      });

      const awarenessService = new ZavorthChannelCapabilityAwarenessService({
        now: () => simulatedTime,
        evidenceStore: cleanStore,
      });

      const snapshot = awarenessService.buildSnapshot();
      expect(snapshot.status).toBe('ready');
      const driftCheck = snapshot.checks.find((c) => c.id === 'capability-evidence-drift');
      expect(driftCheck).toBeDefined();
      expect(driftCheck?.status).toBe('pass');
      cleanStore.close();
    });

    it('resolves chat-scoped evidence with priority over channel-wide evidence', () => {
      // Channel-wide telegram reactions: enabled
      store.recordEvidence({
        channelId: 'telegram',
        chatId: '*',
        affordanceId: 'reactions',
        source: 'observed',
        available: true,
      });

      // Specific chat: group chat with reactions disabled
      store.recordEvidence({
        channelId: 'telegram',
        chatId: '-100123456789',
        affordanceId: 'reactions',
        source: 'observed',
        available: false,
        reason: 'REACTION_INVALID: chat does not allow reactions',
      });

      const generalChat = store.resolveAffordance('telegram', 'reactions', 'general-chat-id');
      expect(generalChat.available).toBe(true);

      const restrictedChat = store.resolveAffordance('telegram', 'reactions', '-100123456789');
      expect(restrictedChat.available).toBe(false);
      expect(restrictedChat.chatId).toBe('-100123456789');
      expect(restrictedChat.reason).toContain('REACTION_INVALID');
      expect(restrictedChat.nextTurnHint).toContain('reactions unavailable in this chat');
    });

    it('records API failure, issues degradation receipt, and sets short negative cache', () => {
      const receipt = store.recordFailure('telegram', 'reactions', {
        chatId: 'group-42',
        errorCode: 'REACTION_INVALID',
        reason: 'Chat admins disabled custom emoji reactions',
      });

      expect(receipt.version).toBe('channel-capability-degradation/v1');
      expect(receipt.receiptId).toMatch(/^ccdr-/);
      expect(receipt.channelId).toBe('telegram');
      expect(receipt.chatId).toBe('group-42');
      expect(receipt.affordanceId).toBe('reactions');
      expect(receipt.negativeCacheTtlMs).toBe(10 * 60 * 1000);
      expect(receipt.nextTurnHint).toContain('reactions unavailable in this chat');

      const resolved = store.resolveAffordance('telegram', 'reactions', 'group-42');
      expect(resolved.available).toBe(false);
      expect(resolved.confidence).toBe(0.2);

      const hints = store.getNextTurnHints('telegram', 'group-42');
      expect(hints.length).toBeGreaterThanOrEqual(1);
      expect(hints[0]).toContain('reactions unavailable in this chat');

      // After 11 minutes (exceeding negative cache TTL of 10m), expires back to declared default
      simulatedTime = new Date('2026-06-01T12:11:00.000Z');
      const expired = store.resolveAffordance('telegram', 'reactions', 'group-42');
      expect(expired.available).toBe(true);
      expect(expired.source).toBe('declared');
    });
  });
});
