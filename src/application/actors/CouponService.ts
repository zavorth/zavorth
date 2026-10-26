import crypto from 'node:crypto';
import type { CapabilityBundle } from '../../domain/governance/domain/actors/CapabilityBundle.js';
import type { CouponCode, CouponRedemption, CouponStatus } from '../../domain/governance/domain/actors/CouponCode.js';
import { CouponRedemptionPolicy } from '../../domain/governance/domain/actors/policies/CouponRedemptionPolicy.js';
import type { ActorSqliteStore } from '../../infrastructure/actors/ActorSqliteStore.js';
import type { ActorRegistryService } from './ActorRegistryService.js';

export interface CreateCouponInput {
  readonly code: string;
  readonly label: string;
  readonly bundleId: string;
  readonly snapshot?: boolean;
  readonly maxUses?: number;
  readonly expiresAt?: string;
  readonly restrictedToSurface?: string;
  readonly spendCeilingUsd?: number;
}

export interface RedeemCouponInput {
  readonly code: string;
  readonly actorId: string;
  readonly surface: string;
}

export interface RedeemCouponResult {
  readonly success: boolean;
  readonly reason: string;
  readonly bundle?: CapabilityBundle;
}

export class CouponService {
  public constructor(
    private readonly store: ActorSqliteStore,
    private readonly registry: ActorRegistryService,
  ) {}

  public static hashCouponCode(code: string): string {
    return crypto.createHash('sha256').update(code.trim()).digest('hex');
  }

  public createCoupon(input: CreateCouponInput): CouponCode {
    const codeHash = CouponService.hashCouponCode(input.code);
    const existing = this.store.getCouponByHash(codeHash);
    if (existing) {
      throw new Error(`A coupon with this code already exists (hash: ${codeHash.slice(0, 8)}...).`);
    }

    const bundle = this.store.getBundleById(input.bundleId);
    if (!bundle) {
      throw new Error(`Capability bundle "${input.bundleId}" does not exist.`);
    }

    const now = new Date().toISOString();
    const coupon: CouponCode = {
      codeHash,
      label: input.label.trim(),
      bundleId: input.bundleId,
      bundleSnapshot: input.snapshot ? bundle : undefined,
      maxUses: input.maxUses,
      usesCount: 0,
      expiresAt: input.expiresAt,
      restrictedToSurface: input.restrictedToSurface?.trim().toLowerCase(),
      status: 'active',
      redemptions: [],
      spendCeilingUsd: input.spendCeilingUsd,
      createdAt: now,
      updatedAt: now,
    };

    this.store.createCoupon(coupon);
    return coupon;
  }

  public redeemCoupon(input: RedeemCouponInput): RedeemCouponResult {
    const codeHash = CouponService.hashCouponCode(input.code);
    const coupon = this.store.getCouponByHash(codeHash);
    if (!coupon) {
      return {
        success: false,
        reason: 'Coupon code not recognized or invalid.',
      };
    }

    const actor = this.registry.getActorById(input.actorId);
    if (!actor) {
      return {
        success: false,
        reason: `Actor "${input.actorId}" does not exist in registry.`,
      };
    }

    const evaluation = CouponRedemptionPolicy.evaluate({
      coupon,
      actorId: input.actorId,
      surface: input.surface,
    });

    if (!evaluation.eligible) {
      return {
        success: false,
        reason: evaluation.reason,
      };
    }

    // Record redemption
    const redemption: CouponRedemption = {
      actorId: input.actorId,
      surface: input.surface.trim().toLowerCase(),
      redeemedAt: new Date().toISOString(),
    };
    this.store.recordCouponRedemption(codeHash, redemption);

    // Bind bundle to actor (snapshot or live reference)
    const isLive = !coupon.bundleSnapshot;
    this.store.bindActorToBundle(
      input.actorId,
      coupon.bundleId,
      isLive,
      coupon.bundleSnapshot?.capabilities,
    );

    const activeBundle = this.store.getActorBundle(input.actorId);
    return {
      success: true,
      reason: `Coupon "${coupon.label}" redeemed successfully.`,
      bundle: activeBundle || undefined,
    };
  }

  public updateCouponStatus(codeHash: string, status: CouponStatus): void {
    this.store.updateCouponStatus(codeHash, status);
  }

  public getCouponFiche(codeHash: string): CouponCode | null {
    return this.store.getCouponByHash(codeHash);
  }

  public listCoupons(): CouponCode[] {
    return this.store.listCoupons();
  }
}
