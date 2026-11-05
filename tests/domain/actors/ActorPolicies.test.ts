import { describe, expect, it } from '@jest/globals';
import type { ActorIdentity } from '../../../src/domain/governance/domain/actors/ActorIdentity.js';
import type { CapabilityBundle } from '../../../src/domain/governance/domain/actors/CapabilityBundle.js';
import type { CouponCode } from '../../../src/domain/governance/domain/actors/CouponCode.js';
import { AccessDecisionPolicy } from '../../../src/domain/governance/domain/actors/policies/AccessDecisionPolicy.js';
import { BlocklistPolicy } from '../../../src/domain/governance/domain/actors/policies/BlocklistPolicy.js';
import { CouponRedemptionPolicy } from '../../../src/domain/governance/domain/actors/policies/CouponRedemptionPolicy.js';
import { PromptCachePreservationPolicy } from '../../../src/domain/governance/domain/actors/policies/PromptCachePreservationPolicy.js';
import { TriggerEvaluationPolicy } from '../../../src/domain/governance/domain/actors/policies/TriggerEvaluationPolicy.js';

describe('Actor Domain Policies', () => {
  const baseOwner: ActorIdentity = {
    actorId: 'act_owner_1',
    surface: 'telegram',
    platformActorRef: '123456789',
    displayName: 'Owner Alpha',
    kind: 'user',
    role: 'owner',
    permissions: ['execute_tool', 'manage_system', 'manage_actors', 'manage_surfaces'],
    status: 'active',
    createdAt: '2026-09-12T00:00:00.000Z',
    updatedAt: '2026-09-12T00:00:00.000Z',
  };

  const baseGuest: ActorIdentity = {
    actorId: 'act_guest_1',
    surface: 'discord',
    platformActorRef: 'discord_user_99',
    displayName: 'Guest Beta',
    kind: 'guest',
    role: 'member',
    status: 'active',
    createdAt: '2026-09-12T00:00:00.000Z',
    updatedAt: '2026-09-12T00:00:00.000Z',
  };

  const sampleBundle: CapabilityBundle = {
    bundleId: 'bundle_reader',
    label: 'Reader Bundle',
    capabilities: [
      { tool: 'read_file', grant: 'allow' },
      { tool: 'write_file', grant: 'deny' },
      { tool: 'deploy_app', grant: 'ask-owner' },
    ],
  };

  describe('BlocklistPolicy', () => {
    it('blocks an actor with an active blocklist entry', () => {
      const result = BlocklistPolicy.isBlocked('discord_user_99', [
        {
          platformActorRef: 'discord_user_99',
          reason: 'Spamming channels',
          blockedAt: '2026-09-01T00:00:00.000Z',
        },
      ]);
      expect(result.blocked).toBe(true);
      expect(result.reason).toBe('Spamming channels');
    });

    it('allows an actor whose blocklist entry has expired', () => {
      const result = BlocklistPolicy.isBlocked(
        'discord_user_99',
        [
          {
            platformActorRef: 'discord_user_99',
            reason: 'Temporary timeout',
            blockedAt: '2026-09-01T00:00:00.000Z',
            expiresAt: '2026-09-10T00:00:00.000Z',
          },
        ],
        '2026-09-12T00:00:00.000Z',
      );
      expect(result.blocked).toBe(false);
    });
  });

  describe('AccessDecisionPolicy', () => {
    it('always allows owners unrestricted access', () => {
      const decision = AccessDecisionPolicy.evaluate({
        actor: baseOwner,
        bundle: null,
        action: 'dangerous_nuke_action',
      });
      expect(decision.decision).toBe('allow');
    });

    it('denies access if actor is marked blocked or on blocklist', () => {
      const decision = AccessDecisionPolicy.evaluate({
        actor: { ...baseGuest, status: 'blocked' },
        bundle: sampleBundle,
        action: 'read_file',
      });
      expect(decision.decision).toBe('deny');
    });

    it('grants allowed tools in the capability bundle', () => {
      const decision = AccessDecisionPolicy.evaluate({
        actor: baseGuest,
        bundle: sampleBundle,
        action: 'read_file',
      });
      expect(decision.decision).toBe('allow');
    });

    it('denies denied tools in the capability bundle', () => {
      const decision = AccessDecisionPolicy.evaluate({
        actor: baseGuest,
        bundle: sampleBundle,
        action: 'write_file',
      });
      expect(decision.decision).toBe('deny');
    });

    it('returns ask-owner for unlisted tools outside the bundle', () => {
      const decision = AccessDecisionPolicy.evaluate({
        actor: baseGuest,
        bundle: sampleBundle,
        action: 'unknown_shell_exec',
      });
      expect(decision.decision).toBe('ask-owner');
    });
  });

  describe('CouponRedemptionPolicy', () => {
    const activeCoupon: CouponCode = {
      codeHash: 'hash_abc123',
      label: 'Summer Promo',
      bundleId: 'bundle_reader',
      maxUses: 5,
      usesCount: 2,
      status: 'active',
      redemptions: [],
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    };

    it('allows valid coupon redemption', () => {
      const result = CouponRedemptionPolicy.evaluate({
        coupon: activeCoupon,
        actorId: 'act_guest_1',
        surface: 'telegram',
      });
      expect(result.eligible).toBe(true);
    });

    it('denies redemption when max uses are exhausted', () => {
      const result = CouponRedemptionPolicy.evaluate({
        coupon: { ...activeCoupon, usesCount: 5, maxUses: 5 },
        actorId: 'act_guest_1',
        surface: 'telegram',
      });
      expect(result.eligible).toBe(false);
      expect(result.reason).toContain('exceeded');
    });

    it('denies redemption when coupon is paused or revoked', () => {
      const result = CouponRedemptionPolicy.evaluate({
        coupon: { ...activeCoupon, status: 'paused' },
        actorId: 'act_guest_1',
        surface: 'telegram',
      });
      expect(result.eligible).toBe(false);
      expect(result.reason).toContain('paused');
    });
  });

  describe('TriggerEvaluationPolicy', () => {
    it('matches prefix triggers and cleanly strips the trigger string', () => {
      const result = TriggerEvaluationPolicy.evaluate({
        text: '!s generate a report',
        policy: {
          mode: 'custom',
          triggers: ['!s', '@zavorth'],
          position: 'prefix',
          caseSensitive: false,
          stripTrigger: true,
          applyEveryMessage: true,
        },
      });
      expect(result.shouldTrigger).toBe(true);
      expect(result.matchedTrigger).toBe('!s');
      expect(result.processedText).toBe('generate a report');
    });

    it('enforces anti-loop guards for self or bots', () => {
      const result = TriggerEvaluationPolicy.evaluate({
        text: '!s hello bot',
        policy: {
          mode: 'custom',
          triggers: ['!s'],
          position: 'prefix',
          caseSensitive: false,
          stripTrigger: true,
          applyEveryMessage: true,
        },
        isSelf: true,
      });
      expect(result.shouldTrigger).toBe(false);
      expect(result.reason).toContain('Anti-loop');
    });
  });

  describe('PromptCachePreservationPolicy', () => {
    it('defers update during an active dialogue turn', () => {
      const decision = PromptCachePreservationPolicy.evaluateUpdateTiming(true, false);
      expect(decision.deferred).toBe(true);
      expect(decision.effectiveAt).toBe('next_turn');
    });

    it('applies immediately when forceImmediate is set', () => {
      const decision = PromptCachePreservationPolicy.evaluateUpdateTiming(true, true);
      expect(decision.deferred).toBe(false);
      expect(decision.effectiveAt).toBe('immediate');
    });

    it('preserves existing item order when merging new items', () => {
      const existing = [{ id: 'a' }, { id: 'b' }];
      const incoming = [{ id: 'b' }, { id: 'c' }, { id: 'a' }];
      const merged = PromptCachePreservationPolicy.preserveItemOrder(
        existing,
        incoming,
        (item) => item.id,
      );
      expect(merged.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    });
  });
});
