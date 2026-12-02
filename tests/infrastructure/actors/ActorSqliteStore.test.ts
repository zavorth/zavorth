import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import type { ActorIdentity } from '../../../src/domain/governance/domain/actors/ActorIdentity.js';
import type { CapabilityBundle } from '../../../src/domain/governance/domain/actors/CapabilityBundle.js';
import type { CouponCode } from '../../../src/domain/governance/domain/actors/CouponCode.js';
import { ActorSqliteStore } from '../../../src/infrastructure/actors/ActorSqliteStore.js';

describe('ActorSqliteStore', () => {
  let store: ActorSqliteStore;

  beforeEach(() => {
    store = new ActorSqliteStore({ dbPath: ':memory:' });
  });

  afterEach(() => {
    store.close();
  });

  describe('Actor CRUD', () => {
    const testActor: ActorIdentity = {
      actorId: 'act_usr_42',
      surface: 'telegram',
      platformActorRef: 'tg_123456',
      displayName: 'Telegram Resident',
      kind: 'guest',
      role: 'member',
      permissions: [],
      status: 'active',
      createdAt: '2026-09-12T10:00:00.000Z',
      updatedAt: '2026-09-12T10:00:00.000Z',
      metadata: { role: 'tester' },
    };

    it('upserts and retrieves actor by id and platform ref', () => {
      store.upsertActor(testActor);

      const byId = store.getActorById('act_usr_42');
      expect(byId).not.toBeNull();
      expect(byId?.displayName).toBe('Telegram Resident');
      expect(byId?.metadata).toEqual({ role: 'tester' });

      const byRef = store.getActorByPlatformRef('telegram', 'tg_123456');
      expect(byRef).not.toBeNull();
      expect(byRef?.actorId).toBe('act_usr_42');
    });

    it('updates actor status and lists actors', () => {
      store.upsertActor(testActor);
      store.updateActorStatus('act_usr_42', 'paused');

      const updated = store.getActorById('act_usr_42');
      expect(updated?.status).toBe('paused');

      const all = store.listActors();
      expect(all.length).toBe(1);
    });

    it('deletes an actor', () => {
      store.upsertActor(testActor);
      const deleted = store.deleteActor('act_usr_42');
      expect(deleted).toBe(true);
      expect(store.getActorById('act_usr_42')).toBeNull();
    });
  });

  describe('Capability Bundles & Bindings', () => {
    const customBundle: CapabilityBundle = {
      bundleId: 'bundle_custom_analyst',
      label: 'Analyst Bundle',
      capabilities: [
        { tool: 'run_sql', grant: 'allow' },
        { tool: 'export_data', grant: 'allow' },
      ],
      spendCeilingPerDayUsd: 5.0,
      requireApprovalAboveRisk: 'medium',
    };

    it('persists bundles and binds actor to bundle', () => {
      store.upsertBundle(customBundle);

      const retrieved = store.getBundleById('bundle_custom_analyst');
      expect(retrieved).not.toBeNull();
      expect(retrieved?.label).toBe('Analyst Bundle');
      expect(retrieved?.capabilities).toHaveLength(2);

      const actor: ActorIdentity = {
        actorId: 'act_analyst_1',
        surface: 'discord',
        platformActorRef: 'discord_99',
        displayName: 'Data Analyst',
        kind: 'guest',
        role: 'member',
        permissions: [],
        status: 'active',
        createdAt: '2026-09-12T10:00:00.000Z',
        updatedAt: '2026-09-12T10:00:00.000Z',
      };
      store.upsertActor(actor);
      store.bindActorToBundle('act_analyst_1', 'bundle_custom_analyst');

      const actorBundle = store.getActorBundle('act_analyst_1');
      expect(actorBundle).not.toBeNull();
      expect(actorBundle?.bundleId).toBe('bundle_custom_analyst');
    });
  });

  describe('Coupon Code Operations', () => {
    it('creates, retrieves, and records redemption of coupon codes', () => {
      const coupon: CouponCode = {
        codeHash: 'hash_test_promo',
        label: 'VIP Access 2026',
        bundleId: 'bundle_guest_public_default',
        maxUses: 10,
        usesCount: 0,
        status: 'active',
        redemptions: [],
        createdAt: '2026-09-12T00:00:00.000Z',
        updatedAt: '2026-09-12T00:00:00.000Z',
      };

      store.createCoupon(coupon);

      const retrieved = store.getCouponByHash('hash_test_promo');
      expect(retrieved).not.toBeNull();
      expect(retrieved?.label).toBe('VIP Access 2026');
      expect(retrieved?.usesCount).toBe(0);

      store.recordCouponRedemption('hash_test_promo', {
        actorId: 'act_usr_1',
        surface: 'telegram',
        redeemedAt: '2026-09-12T12:00:00.000Z',
      });

      const afterRedemption = store.getCouponByHash('hash_test_promo');
      expect(afterRedemption?.usesCount).toBe(1);
      expect(afterRedemption?.redemptions).toHaveLength(1);
      expect(afterRedemption?.redemptions[0].actorId).toBe('act_usr_1');
    });
  });

  describe('Blocklist Operations', () => {
    it('adds to blocklist and checks blocked status correctly', () => {
      expect(store.isBlocked('bad_actor_99')).toBe(false);

      store.addToBlocklist({
        platformActorRef: 'bad_actor_99',
        reason: 'Harassment',
        blockedAt: '2026-09-12T00:00:00.000Z',
      });

      expect(store.isBlocked('bad_actor_99')).toBe(true);
      expect(store.isBlocked('BAD_ACTOR_99')).toBe(true);

      store.removeFromBlocklist('bad_actor_99');
      expect(store.isBlocked('bad_actor_99')).toBe(false);
    });
  });
});
