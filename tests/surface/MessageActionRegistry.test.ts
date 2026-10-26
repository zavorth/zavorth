import {
  MessageActionRegistry,
} from '../../src/domain/surface/application/surface-response/MessageActionRegistry.js';
import type { MessageActionRegistration } from '../../src/domain/surface/application/surface-response/MessageActionContract.js';
import {
  ChannelCapabilityEvidenceStore,
} from '../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import {
  buildSuggestedPermissionReactions,
  registerPermissionReactionActions,
} from '../../src/domain/surface/application/surface-projection/interaction/SurfaceReactions.js';

describe('MessageActionRegistry & Shared Message Actions (Aditivo 2)', () => {
  let registry: MessageActionRegistry;
  let evidenceStore: ChannelCapabilityEvidenceStore;

  beforeEach(() => {
    MessageActionRegistry.resetForTests();
    ChannelCapabilityEvidenceStore.resetForTests();
    registry = MessageActionRegistry.getInstance();
    evidenceStore = new ChannelCapabilityEvidenceStore({ dbPath: ':memory:' });
  });

  afterEach(() => {
    evidenceStore.close();
    MessageActionRegistry.resetForTests();
    ChannelCapabilityEvidenceStore.resetForTests();
  });

  describe('Action Registration and Lookup', () => {
    it('registers and retrieves actions by actionId, controlId, and targetMessageId', () => {
      const action: MessageActionRegistration = {
        actionId: 'btn-run-deploy',
        name: 'approve',
        controlId: 'ctrl-deploy-pipeline',
        targetMessageId: 'msg-101',
        kind: 'button',
        requires: ['inline_buttons'],
        payload: { pipeline: 'production' },
        idempotencyKey: 'deploy:msg-101',
        label: 'Deploy to Prod',
      };

      registry.registerAction(action);

      expect(registry.getAction('btn-run-deploy')).toEqual(expect.objectContaining({
        actionId: 'btn-run-deploy',
        name: 'approve',
      }));
      expect(registry.getActionsByControlId('ctrl-deploy-pipeline').length).toBe(1);
      expect(registry.getActionsByTargetMessage('msg-101').length).toBe(1);
      expect(registry.getActionsByTargetMessage('other-msg')).toEqual([]);
    });

    it('rejects action registration with invalid action name outside closed set', () => {
      expect(() => {
        registry.registerAction({
          actionId: 'bad-action',
          name: 'unregistered_custom_magic' as never,
          controlId: 'ctrl-x',
          kind: 'command',
          requires: [],
          payload: {},
          idempotencyKey: 'bad:1',
        });
      }).toThrow(/Invalid message action name/);
    });

    it('inherits default requirements and targetMode from closed-set definition when not supplied', () => {
      registry.registerAction({
        actionId: 'quick-react',
        name: 'react',
        controlId: 'ctrl-react',
        kind: 'reaction',
        requires: [],
        payload: {},
        idempotencyKey: 'react:1',
      });

      const registered = registry.getAction('quick-react');
      expect(registered).toBeDefined();
      expect(registered?.requires).toEqual(['reactions']);
      expect(registered?.targetMode).toBe('none');
    });
  });

  describe('Requirement Evaluation via Evidence Store', () => {
    it('evaluates action as executable when channel satisfies all required affordances', () => {
      const action: MessageActionRegistration = {
        actionId: 'btn-test',
        controlId: 'ctrl-1',
        kind: 'button',
        requires: ['inline_buttons'],
        payload: {},
        idempotencyKey: 'test-1',
      };

      // Telegram declared inline_buttons is true
      const evaluation = registry.evaluateAction('telegram', action, evidenceStore);
      expect(evaluation.decision).toBe('executable');
      expect(evaluation.missingAffordances.length).toBe(0);
      expect(evaluation.capabilityEvidenceSource).toBe('declared');
    });

    it('evaluates action as degraded when required affordances are missing or observed degraded', () => {
      const action: MessageActionRegistration = {
        actionId: 'btn-test',
        controlId: 'ctrl-1',
        kind: 'button',
        requires: ['inline_buttons'],
        payload: {},
        idempotencyKey: 'test-2',
      };

      // WhatsApp does not support inline_buttons
      const evaluation = registry.evaluateAction('whatsapp', action, evidenceStore);
      expect(evaluation.decision).toBe('degraded');
      expect(evaluation.missingAffordances).toEqual(['inline_buttons']);
      expect(evaluation.reason).toContain('not available');

      // Now record observed degradation for Telegram
      evidenceStore.recordEvidence({
        channelId: 'telegram',
        affordanceId: 'inline_buttons',
        source: 'observed',
        available: false,
        reason: 'Bot client restricted by admin',
      });

      const telegramDegraded = registry.evaluateAction('telegram', action, evidenceStore);
      expect(telegramDegraded.decision).toBe('degraded');
      expect(telegramDegraded.reason).toContain('Bot client restricted by admin');
    });
  });

  describe('Budget Enforcement and Deduplication', () => {
    it('enforces action limit budgets based on surface profiles', () => {
      const actions: MessageActionRegistration[] = Array.from({ length: 25 }, (_, i) => ({
        actionId: `action-${i}`,
        controlId: 'ctrl-budget',
        kind: 'button',
        requires: ['inline_buttons'],
        payload: {},
        idempotencyKey: `key-${i}`,
      }));

      // Telegram max buttons is 20
      const budget = registry.validateActionBudget('telegram', actions);
      expect(budget.withinBudget).toBe(false);
      expect(budget.totalActions).toBe(25);
      expect(budget.maxAllowed).toBe(20);
      expect(budget.droppedActions.length).toBe(5);
    });

    it('deduplicates action execution atomically by (chatId, messageId, actorId, actionId, kind)', () => {
      const first = registry.recordExecution('chat-1', 'msg-1', 'user-42', 'approve-btn', 'button');
      expect(first).toBe(true);

      const second = registry.recordExecution('chat-1', 'msg-1', 'user-42', 'approve-btn', 'button');
      expect(second).toBe(false);

      expect(registry.isExecutionRecorded('chat-1', 'msg-1', 'user-42', 'approve-btn', 'button')).toBe(true);
      // Different actor should succeed
      expect(registry.recordExecution('chat-1', 'msg-1', 'user-99', 'approve-btn', 'button')).toBe(true);
    });
  });

  describe('Canonical Emoji Matching & F5e Approval Migration', () => {
    it('finds reaction actions by exact canonical emoji and aliases without heuristics', () => {
      registerPermissionReactionActions('msg-root');

      const byCanonical = registry.findActionByEmoji('msg-root', '✅');
      expect(byCanonical).toBeDefined();
      expect(byCanonical?.payload).toEqual({ choice: 'once' });

      const byAlias = registry.findActionByEmoji('msg-root', 'white_check_mark');
      expect(byAlias).toBeDefined();
      expect(byAlias?.payload).toEqual({ choice: 'once' });

      const byShortcode = registry.findActionByEmoji('msg-root', '+1');
      expect(byShortcode).toBeDefined();
      expect(byShortcode?.payload).toEqual({ choice: 'once' });

      const unmapped = registry.findActionByEmoji('msg-root', '🎉');
      expect(unmapped).toBeUndefined();
    });

    it('buildSuggestedPermissionReactions registers actions and returns suggested reactions cleanly', () => {
      const suggested = buildSuggestedPermissionReactions(undefined, 'target-456');

      expect(suggested.length).toBe(4);
      expect(suggested.map((s) => s.choice)).toEqual(['once', 'deny', 'session', 'always']);

      const registered = registry.getActionsByTargetMessage('target-456');
      expect(registered.length).toBe(4);
      expect(registered.every((r) => r.kind === 'reaction')).toBe(true);
      expect(registered.every((r) => r.requires.includes('reactions'))).toBe(true);
    });
  });

  describe('TTL Eviction, Capacity Bounding & Stats', () => {
    it('prunes expired actions and executions based on TTL', () => {
      const now = Date.now();
      const expiredTime = new Date(now - 30 * 60 * 60 * 1000).toISOString(); // 30h ago (TTL is 24h)
      const freshTime = new Date(now - 1 * 60 * 60 * 1000).toISOString(); // 1h ago

      registry.registerAction({
        actionId: 'expired-action',
        controlId: 'ctrl-old',
        kind: 'button',
        requires: ['inline_buttons'],
        payload: {},
        idempotencyKey: 'old-key',
        registeredAt: expiredTime,
      });

      registry.registerAction({
        actionId: 'fresh-action',
        controlId: 'ctrl-new',
        kind: 'button',
        requires: ['inline_buttons'],
        payload: {},
        idempotencyKey: 'new-key',
        registeredAt: freshTime,
      });

      // Record executions: one fresh, one artificially simulated as old
      registry.recordExecution('chat-1', 'msg-fresh', 'user-1', 'act-1', 'button');
      (registry as unknown as { executions: Map<string, number> }).executions.set(
        'chat-1:msg-old:user-1:act-old:button',
        now - 30 * 60 * 60 * 1000,
      );

      const statsBefore = registry.getStats();
      expect(statsBefore.registeredActionsCount).toBe(2);
      expect(statsBefore.recordedExecutionsCount).toBe(2);

      const pruned = registry.pruneExpired(24 * 60 * 60 * 1000, now);
      expect(pruned.actions).toBe(1);
      expect(pruned.executions).toBe(1);

      const statsAfter = registry.getStats();
      expect(statsAfter.registeredActionsCount).toBe(1);
      expect(statsAfter.recordedExecutionsCount).toBe(1);
      expect(registry.getAction('expired-action')).toBeUndefined();
      expect(registry.getAction('fresh-action')).toBeDefined();
    });
  });
});

