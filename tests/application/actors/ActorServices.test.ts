import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { ActorAccessService } from '../../../src/application/actors/ActorAccessService.js';
import { ActorRegistryService } from '../../../src/application/actors/ActorRegistryService.js';
import { CouponService } from '../../../src/application/actors/CouponService.js';
import { TriggerPolicyService } from '../../../src/application/actors/TriggerPolicyService.js';
import { ActorSqliteStore } from '../../../src/infrastructure/actors/ActorSqliteStore.js';

describe('Actor Application Services', () => {
  let store: ActorSqliteStore;
  let registry: ActorRegistryService;
  let access: ActorAccessService;
  let triggers: TriggerPolicyService;
  let coupons: CouponService;

  beforeEach(() => {
    store = new ActorSqliteStore({ dbPath: ':memory:' });
    registry = new ActorRegistryService(store);
    access = new ActorAccessService(registry, store);
    triggers = new TriggerPolicyService();
    coupons = new CouponService(store, registry);
  });

  afterEach(() => {
    store.close();
  });

  describe('ActorRegistryService', () => {
    it('resolves or creates a guest actor on first contact', () => {
      const actor = registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: '11223344',
        displayName: 'Guest Alice',
      });

      expect(actor.actorId).toMatch(/^act_/);
      // Least privilege: an unknown platform actor starts as a guest bound to
      // the public bundle; only an explicit defaultKind promotes them.
      expect(actor.kind).toBe('guest');
      expect(actor.role).toBe('member');
      expect(actor.status).toBe('active');

      const resolvedAgain = registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: '11223344',
      });
      expect(resolvedAgain.actorId).toBe(actor.actorId);
    });

    it('honors an explicit defaultKind when the caller knows the identity', () => {
      const actor = registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: '55667788',
        displayName: 'Known Vitor',
        defaultKind: 'user',
      });

      expect(actor.kind).toBe('user');
      expect(actor.role).toBe('member');
    });

    it('registers owner with unrestricted bundle', () => {
      const owner = registry.registerOwner({
        surface: 'whatsapp',
        platformActorRef: '5511999999999',
        displayName: 'Master Owner',
      });

      expect(owner.kind).toBe('user');
      expect(owner.role).toBe('owner');

      const bundle = registry.getActorBundle(owner.actorId);
      expect(bundle?.bundleId).toBe('bundle_owner_unrestricted');
    });
  });

  describe('ActorAccessService', () => {
    it('denies access if actor is not registered (fail-closed)', () => {
      const decision = access.evaluateAccess({
        surface: 'discord',
        platformActorRef: 'unknown_stranger',
        action: 'read_file',
      });

      expect(decision.decision).toBe('deny');
      expect(decision.reason).toContain('fail-closed');
    });

    it('allows owner for any arbitrary action', () => {
      registry.registerOwner({
        surface: 'telegram',
        platformActorRef: 'owner_ref_1',
      });

      const decision = access.evaluateAccess({
        surface: 'telegram',
        platformActorRef: 'owner_ref_1',
        action: 'high_risk_admin_wipe',
      });

      expect(decision.decision).toBe('allow');
    });

    it('denies blocked actors even if they have grants', () => {
      registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: 'spammer_1',
      });

      store.addToBlocklist({
        platformActorRef: 'spammer_1',
        reason: 'Spam violation',
        blockedAt: new Date().toISOString(),
      });

      const decision = access.evaluateAccess({
        surface: 'telegram',
        platformActorRef: 'spammer_1',
        action: 'read_file',
      });

      expect(decision.decision).toBe('deny');
      expect(decision.reason).toContain('blocked');
    });

    it('allows default guest capabilities and asks owner for unlisted ones', () => {
      registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: 'guest_bob',
      });

      const allowedDecision = access.evaluateAccess({
        surface: 'telegram',
        platformActorRef: 'guest_bob',
        action: 'read_file',
      });
      expect(allowedDecision.decision).toBe('allow');

      const askDecision = access.evaluateAccess({
        surface: 'telegram',
        platformActorRef: 'guest_bob',
        action: 'bash_exec_command',
      });
      expect(askDecision.decision).toBe('ask-owner');
    });
  });

  describe('ActorAccessService.isOwnerOnSurface', () => {
    it('confirms the registered owner on their surface', () => {
      registry.registerOwner({
        surface: 'telegram',
        platformActorRef: 'owner_ref_1',
      });

      expect(access.isOwnerOnSurface({ surface: 'telegram', platformActorRef: 'owner_ref_1' })).toBe(true);
    });

    it('fails closed for unknown actors (never an owner)', () => {
      expect(access.isOwnerOnSurface({ surface: 'telegram', platformActorRef: 'ghost' })).toBe(false);
    });

    it('rejects guests even with generous bundles', () => {
      registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: 'guest_bob',
      });

      expect(access.isOwnerOnSurface({ surface: 'telegram', platformActorRef: 'guest_bob' })).toBe(false);
    });

    it('rejects a blocked owner (blocked beats ownership)', () => {
      registry.registerOwner({
        surface: 'telegram',
        platformActorRef: 'owner_blocked_1',
      });
      store.addToBlocklist({
        platformActorRef: 'owner_blocked_1',
        reason: 'Quarantined while investigating compromise',
        blockedAt: new Date().toISOString(),
      });

      expect(access.isOwnerOnSurface({ surface: 'telegram', platformActorRef: 'owner_blocked_1' })).toBe(false);
    });

    it('is surface-scoped: the same platform ref is not owner on another surface', () => {
      registry.registerOwner({
        surface: 'telegram',
        platformActorRef: 'shared_ref_9',
      });

      expect(access.isOwnerOnSurface({ surface: 'telegram', platformActorRef: 'shared_ref_9' })).toBe(true);
      expect(access.isOwnerOnSurface({ surface: 'discord', platformActorRef: 'shared_ref_9' })).toBe(false);
      expect(access.isOwnerOnSurface({ surface: 'web', platformActorRef: 'shared_ref_9' })).toBe(false);
    });

    it('normalizes surface casing and whitespace before resolving', () => {
      registry.registerOwner({
        surface: 'telegram',
        platformActorRef: 'owner_ref_2',
      });

      expect(access.isOwnerOnSurface({ surface: '  Telegram ', platformActorRef: 'owner_ref_2' })).toBe(true);
    });
  });

  describe('TriggerPolicyService', () => {
    it('prefers chat-specific trigger override over defaults', () => {
      triggers.setChatTriggerPolicy('telegram', 'chat_supergroup_99', {
        mode: 'custom',
        triggers: ['!help', '!ask'],
        position: 'prefix',
        caseSensitive: false,
        stripTrigger: true,
        applyEveryMessage: true,
      });

      const chatEval = triggers.evaluateMessage({
        surface: 'telegram',
        chatId: 'chat_supergroup_99',
        text: '!help explain quantum physics',
      });
      expect(chatEval.shouldTrigger).toBe(true);
      expect(chatEval.matchedTrigger).toBe('!help');
      expect(chatEval.processedText).toBe('explain quantum physics');

      const otherChatEval = triggers.evaluateMessage({
        surface: 'telegram',
        chatId: 'chat_other',
        text: '!help explain quantum physics',
      });
      // Default trigger policy expects @zavorth, !z, etc.
      expect(otherChatEval.shouldTrigger).toBe(false);
    });
  });

  describe('CouponService', () => {
    it('creates and redeems coupon, binding bundle to actor', () => {
      const guest = registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: 'guest_carol',
      });

      // Create a custom bundle in store
      store.upsertBundle({
        bundleId: 'bundle_vip_coder',
        label: 'VIP Coder',
        capabilities: [
          { tool: 'write_code', grant: 'allow' },
          { tool: 'run_tests', grant: 'allow' },
        ],
      });

      const coupon = coupons.createCoupon({
        code: 'SUMMER_VIP_2026',
        label: 'Summer VIP Promo',
        bundleId: 'bundle_vip_coder',
        maxUses: 10,
      });

      expect(coupon.codeHash).toBeDefined();

      const redemption = coupons.redeemCoupon({
        code: 'SUMMER_VIP_2026',
        actorId: guest.actorId,
        surface: 'telegram',
      });

      expect(redemption.success).toBe(true);
      expect(redemption.bundle?.bundleId).toBe('bundle_vip_coder');

      // Now carol can execute write_code
      const accessDecision = access.evaluateAccess({
        surface: 'telegram',
        platformActorRef: 'guest_carol',
        action: 'write_code',
      });
      expect(accessDecision.decision).toBe('allow');
    });
  });
});
