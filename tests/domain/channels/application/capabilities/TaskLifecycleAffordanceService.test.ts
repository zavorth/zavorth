import {
  TaskLifecycleAffordanceService,
} from '../../../../../src/domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js';
import {
  ChannelCapabilityEvidenceStore,
} from '../../../../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import {
  SurfaceAffordancePortRegistry,
  type SurfaceReactionPort,
} from '../../../../../src/domain/surface/application/surface-affordance/SurfaceReactionPort.js';

describe('TaskLifecycleAffordanceService (Aditivo 3)', () => {
  let service: TaskLifecycleAffordanceService;
  let evidenceStore: ChannelCapabilityEvidenceStore;
  let reactionRegistry: SurfaceAffordancePortRegistry;
  let simulatedTime: Date;

  const reactionCalls: Array<{ channel: string; messageId: string | number; emoji: string; mode?: string }> = [];

  const mockTelegramReactionPort: SurfaceReactionPort = {
    channel: 'telegram',
    applyReaction: async (input) => {
      reactionCalls.push({
        channel: input.channel,
        messageId: input.messageId,
        emoji: input.emoji,
        mode: input.mode,
      });
      return {
        success: true,
        channel: input.channel,
        chatId: input.chatId,
        messageId: input.messageId,
        emoji: input.emoji,
        degraded: false,
      };
    },
    supports: () => true,
  };

  beforeEach(() => {
    reactionCalls.length = 0;
    simulatedTime = new Date('2026-06-01T12:00:00.000Z');
    evidenceStore = new ChannelCapabilityEvidenceStore({
      dbPath: ':memory:',
      now: () => simulatedTime,
    });
    reactionRegistry = new SurfaceAffordancePortRegistry();
    reactionRegistry.registerReactionPort(mockTelegramReactionPort);

    service = new TaskLifecycleAffordanceService({
      evidenceStore,
      reactionPortRegistry: reactionRegistry,
      transitionDebounceMs: 500,
      now: () => simulatedTime,
    });
  });

  afterEach(() => {
    evidenceStore.close();
  });

  describe('Single Task Anchor and Lifecycle Transitions', () => {
    it('transitions long task through in_progress -> done, swapping reactions on anchor', async () => {
      service.registerAnchor({
        taskId: 'task-build-101',
        channelId: 'telegram',
        chatId: 'chat-999',
        anchorMessageId: 'msg-777',
      });

      // 1. in_progress transition
      const progressRes = await service.transitionTaskState({
        taskId: 'task-build-101',
        newState: 'in_progress',
      });

      expect(progressRes.success).toBe(true);
      expect(progressRes.receipt.ladderStep).toBe('reaction');
      expect(progressRes.receipt.emoji).toBe('⏳');
      expect(progressRes.receipt.toState).toBe('in_progress');
      expect(reactionCalls.length).toBe(1);
      expect(reactionCalls[0]).toEqual({
        channel: 'telegram',
        messageId: 'msg-777',
        emoji: '⏳',
        mode: 'set',
      });

      // Advance time past debounce window
      simulatedTime = new Date('2026-06-01T12:00:02.000Z');

      // 2. done transition
      const doneRes = await service.transitionTaskState({
        taskId: 'task-build-101',
        newState: 'done',
      });

      expect(doneRes.success).toBe(true);
      expect(doneRes.receipt.ladderStep).toBe('reaction');
      expect(doneRes.receipt.emoji).toBe('✅');
      expect(doneRes.receipt.fromState).toBe('in_progress');
      expect(doneRes.receipt.toState).toBe('done');

      // Should have removed previous reaction and set new one
      expect(reactionCalls.length).toBe(3);
      expect(reactionCalls[1]).toEqual({
        channel: 'telegram',
        messageId: 'msg-777',
        emoji: '⏳',
        mode: 'remove',
      });
      expect(reactionCalls[2]).toEqual({
        channel: 'telegram',
        messageId: 'msg-777',
        emoji: '✅',
        mode: 'set',
      });
    });
  });

  describe('Fallback Ladder (Reaction -> Live Edit -> New Message)', () => {
    it('falls back to progress_live_edit when reactions are unavailable', async () => {
      // Mark discord reactions unavailable in evidence store, but progress_live_edit available
      evidenceStore.recordEvidence({
        channelId: 'discord',
        affordanceId: 'reactions',
        source: 'observed',
        available: false,
        reason: 'Bot lacks Add Reactions permission in channel',
      });
      evidenceStore.recordEvidence({
        channelId: 'discord',
        affordanceId: 'progress_live_edit',
        source: 'probed',
        available: true,
      });

      service.registerAnchor({
        taskId: 'task-live-edit-202',
        channelId: 'discord',
        chatId: 'd-chat-1',
        anchorMessageId: 'd-msg-1',
      });

      const editMock = jest.fn().mockResolvedValue(undefined);

      const res = await service.transitionTaskState({
        taskId: 'task-live-edit-202',
        newState: 'in_progress',
        messageEditHandler: editMock,
      });

      expect(res.success).toBe(true);
      expect(res.receipt.ladderStep).toBe('progress_live_edit');
      expect(res.receipt.capabilityEvidenceSource).toBe('probed');
      expect(editMock).toHaveBeenCalledWith('d-chat-1', 'd-msg-1', expect.stringContaining('⏳ in_progress'));
    });

    it('falls back to new_message when neither reactions nor live edit are available', async () => {
      evidenceStore.recordEvidence({
        channelId: 'whatsapp',
        affordanceId: 'reactions',
        source: 'observed',
        available: false,
      });
      evidenceStore.recordEvidence({
        channelId: 'whatsapp',
        affordanceId: 'progress_live_edit',
        source: 'observed',
        available: false,
      });

      service.registerAnchor({
        taskId: 'task-wa-303',
        channelId: 'whatsapp',
        chatId: 'wa-chat-9',
        anchorMessageId: 'wa-msg-9',
      });

      const msgMock = jest.fn().mockResolvedValue(undefined);

      const res = await service.transitionTaskState({
        taskId: 'task-wa-303',
        newState: 'attention',
        newMessageSender: msgMock,
      });

      expect(res.success).toBe(true);
      expect(res.receipt.ladderStep).toBe('new_message');
      expect(msgMock).toHaveBeenCalledWith('wa-chat-9', expect.stringContaining('⚠️ attention'));
    });
  });

  describe('Security and Debounce Invariants', () => {
    it('fail-closed: reactions cannot resolve highRisk tasks without explicit confirmation', async () => {
      service.registerAnchor({
        taskId: 'high-risk-task-999',
        channelId: 'telegram',
        chatId: 'chat-hr',
        anchorMessageId: 'msg-hr',
        highRisk: true,
        requiresConfirmation: true,
      });

      const res = await service.transitionTaskState({
        taskId: 'high-risk-task-999',
        newState: 'done',
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('explicit confirmation');
      expect(res.receipt.capabilityEvidenceSource).toBe('security_gate');
      expect(reactionCalls.length).toBe(0);
    });

    it('reports hasAnchor correctly', () => {
      expect(service.hasAnchor('non-existent')).toBe(false);
      service.registerAnchor({
        taskId: 'check-anchor-1',
        channelId: 'telegram',
        chatId: 'c1',
        anchorMessageId: 'm1',
      });
      expect(service.hasAnchor('check-anchor-1')).toBe(true);
    });

    it('coalesces rapid repeated transitions to the same state within debounce window', async () => {
      service.registerAnchor({
        taskId: 'debounce-task-404',
        channelId: 'telegram',
        chatId: 'chat-db',
        anchorMessageId: 'msg-db',
      });

      const first = await service.transitionTaskState({
        taskId: 'debounce-task-404',
        newState: 'in_progress',
      });
      expect(first.success).toBe(true);
      expect(first.receipt.coalesced).toBeUndefined();

      // Immediately trigger again
      const second = await service.transitionTaskState({
        taskId: 'debounce-task-404',
        newState: 'in_progress',
      });
      expect(second.success).toBe(true);
      expect(second.receipt.coalesced).toBe(true);
      expect(second.receipt.capabilityEvidenceSource).toBe('debounced');
    });
  });
});

