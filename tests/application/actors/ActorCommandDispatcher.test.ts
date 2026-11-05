import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { ActorAuditService } from '../../../src/application/actors/ActorAuditService.js';
import { ActorCommandDispatcher } from '../../../src/application/actors/ActorCommandDispatcher.js';
import { ActorRegistryService } from '../../../src/application/actors/ActorRegistryService.js';
import { CouponService } from '../../../src/application/actors/CouponService.js';
import type { ActorIdentity } from '../../../src/domain/governance/domain/actors/ActorIdentity.js';
import { ActorSqliteStore } from '../../../src/infrastructure/actors/ActorSqliteStore.js';

describe('ActorCommandDispatcher', () => {
  let store: ActorSqliteStore;
  let registry: ActorRegistryService;
  let coupons: CouponService;
  let audit: ActorAuditService;
  let dispatcher: ActorCommandDispatcher;

  let owner: ActorIdentity;
  let guest: ActorIdentity;

  beforeEach(() => {
    store = new ActorSqliteStore({ dbPath: ':memory:' });
    registry = new ActorRegistryService(store);
    coupons = new CouponService(store, registry);
    audit = new ActorAuditService(store);
    dispatcher = new ActorCommandDispatcher(registry, coupons, store, audit);

    owner = registry.registerOwner({
      surface: 'telegram',
      platformActorRef: 'owner_boss_1',
      displayName: 'Master Owner',
    });

    guest = registry.resolveOrCreateActor({
      surface: 'telegram',
      platformActorRef: 'guest_user_2',
      displayName: 'Guest Bob',
    });
  });

  afterEach(() => {
    store.close();
  });

  describe('Menu Command', () => {
    it('intercepts /menu and returns dynamic SurfaceResponse', async () => {
      const response = await dispatcher.dispatch({
        text: '/menu',
        actor: guest,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toContain('Casa Menu');
      expect(response?.intent).toBe('help');
    });

    it('intercepts natural language "o que posso fazer?"', async () => {
      const response = await dispatcher.dispatch({
        text: 'o que posso fazer?',
        actor: guest,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toContain('Casa Menu');
    });
  });

  describe('Coupon Redemption Command', () => {
    beforeEach(() => {
      store.upsertBundle({
        bundleId: 'bundle_vip',
        label: 'VIP Gold',
        capabilities: [
          { tool: 'access_secret_lab', grant: 'allow' },
          { tool: 'execute_sql', grant: 'allow' },
        ],
      });

      coupons.createCoupon({
        code: 'GOLD_VIP_2026',
        label: 'Gold VIP Pass',
        bundleId: 'bundle_vip',
        maxUses: 2,
      });
    });

    it('prompts usage if code is missing in /redeem', async () => {
      const response = await dispatcher.dispatch({
        text: '/redeem',
        actor: guest,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toBe('Coupon Redemption');
      expect(response?.summary).toContain('Missing coupon code');
    });

    it('successfully redeems valid coupon and updates actor permissions', async () => {
      const response = await dispatcher.dispatch({
        text: '/redeem GOLD_VIP_2026',
        actor: guest,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toBe('Coupon Successfully Redeemed!');
      expect(response?.tone).toBe('success');

      // Check bundle update in store
      const boundBundle = store.getActorBundle(guest.actorId);
      expect(boundBundle?.bundleId).toBe('bundle_vip');

      // Check audit log recorded event
      const auditEvents = audit.listEvents({ eventType: 'coupon_redeemed' });
      expect(auditEvents.length).toBeGreaterThan(0);
    });

    it('returns error card when redeeming invalid code', async () => {
      const response = await dispatcher.dispatch({
        text: '/redeem NON_EXISTENT_CODE',
        actor: guest,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toBe('Redemption Failed');
      expect(response?.tone).toBe('danger');
    });

    it('renders localized copy when the central binding supplies a locale', async () => {
      const localizedPrompt = await dispatcher.dispatch({
        text: '/redeem',
        actor: guest,
        surface: 'telegram',
        locale: 'pt',
      });

      expect(localizedPrompt).not.toBeNull();
      expect(localizedPrompt?.title).toBe('Resgate de Cupom');
      expect(localizedPrompt?.summary).toContain('Código do cupom ausente');

      const localizedFailure = await dispatcher.dispatch({
        text: '/redeem NON_EXISTENT_CODE',
        actor: guest,
        surface: 'telegram',
        locale: 'pt',
      });

      expect(localizedFailure).not.toBeNull();
      expect(localizedFailure?.title).toBe('Falha no Resgate');
      expect(localizedFailure?.summary).toContain('Falha no resgate');
    });
  });

  describe('Owner Administrative Commands', () => {
    it('executes /actors for owner', async () => {
      const response = await dispatcher.dispatch({
        text: '/actors',
        actor: owner,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toBe('Casa Residents Directory');
    });

    it('executes /coupons for owner', async () => {
      const response = await dispatcher.dispatch({
        text: '/coupons',
        actor: owner,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toBe('Coupon Management');
    });

    it('blocks actor via /block command and audits it', async () => {
      const response = await dispatcher.dispatch({
        text: '/block spammer_user Harassment in chat',
        actor: owner,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toBe('Actor Blocked');
      expect(store.isBlocked('spammer_user')).toBe(true);

      const auditEvents = audit.listEvents({ eventType: 'actor_blocked' });
      expect(auditEvents).toHaveLength(1);
      expect(auditEvents[0].details).toEqual({
        targetRef: 'spammer_user',
        reason: 'Harassment in chat',
      });
    });

    it('unblocks actor via /unblock command', async () => {
      store.addToBlocklist({
        platformActorRef: 'banned_guy',
        reason: 'Temporary ban',
        blockedAt: new Date().toISOString(),
      });

      const response = await dispatcher.dispatch({
        text: '/unblock banned_guy',
        actor: owner,
        surface: 'telegram',
      });

      expect(response).not.toBeNull();
      expect(response?.title).toBe('Actor Unblocked');
      expect(store.isBlocked('banned_guy')).toBe(false);
    });

    it('ignores owner commands when called by guest', async () => {
      const response = await dispatcher.dispatch({
        text: '/actors',
        actor: guest,
        surface: 'telegram',
      });

      // Guests cannot run owner commands; returns null to defer to standard conversation
      expect(response).toBeNull();
    });
  });

  describe('Pass-through for Standard Messages', () => {
    it('returns null for normal conversational queries', async () => {
      const response = await dispatcher.dispatch({
        text: 'Can you summarize this document for me?',
        actor: guest,
        surface: 'telegram',
      });

      expect(response).toBeNull();
    });
  });
});
