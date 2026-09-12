import type { CouponCode } from '../CouponCode.js';

export interface EvaluateCouponRedemptionInput {
  readonly coupon: CouponCode;
  readonly actorId: string;
  readonly surface: string;
  readonly currentTimeIso?: string;
}

export interface CouponRedemptionResult {
  readonly eligible: boolean;
  readonly reason: string;
}

export class CouponRedemptionPolicy {
  public static evaluate(input: EvaluateCouponRedemptionInput): CouponRedemptionResult {
    const timestampMs = Date.parse(input.currentTimeIso || new Date().toISOString());

    if (input.coupon.status !== 'active') {
      return {
        eligible: false,
        reason: `Coupon status is ${input.coupon.status}.`,
      };
    }

    if (
      typeof input.coupon.maxUses === 'number' &&
      input.coupon.usesCount >= input.coupon.maxUses
    ) {
      return {
        eligible: false,
        reason: 'Coupon maximum uses exceeded.',
      };
    }

    if (input.coupon.expiresAt) {
      const expiryMs = Date.parse(input.coupon.expiresAt);
      if (!Number.isNaN(expiryMs) && timestampMs > expiryMs) {
        return {
          eligible: false,
          reason: 'Coupon has expired.',
        };
      }
    }

    if (input.coupon.activationWindow) {
      const startMs = Date.parse(input.coupon.activationWindow.startsAt);
      const endMs = Date.parse(input.coupon.activationWindow.endsAt);
      if (!Number.isNaN(startMs) && timestampMs < startMs) {
        return {
          eligible: false,
          reason: 'Coupon activation window has not started yet.',
        };
      }
      if (!Number.isNaN(endMs) && timestampMs > endMs) {
        return {
          eligible: false,
          reason: 'Coupon activation window has closed.',
        };
      }
    }

    if (input.coupon.restrictedToSurface) {
      const targetSurface = String(input.surface || '').trim().toLowerCase();
      const requiredSurface = input.coupon.restrictedToSurface.trim().toLowerCase();
      if (targetSurface !== requiredSurface) {
        return {
          eligible: false,
          reason: `Coupon is restricted to surface "${input.coupon.restrictedToSurface}".`,
        };
      }
    }

    const alreadyRedeemed = input.coupon.redemptions.some(
      (r) => r.actorId === input.actorId,
    );
    if (alreadyRedeemed) {
      return {
        eligible: false,
        reason: 'Actor has already redeemed this coupon.',
      };
    }

    return {
      eligible: true,
      reason: 'Coupon is valid for redemption.',
    };
  }
}
