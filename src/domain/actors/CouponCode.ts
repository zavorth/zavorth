import type { CapabilityBundle } from './CapabilityBundle.js';

export interface CouponRedemption {
  readonly actorId: string;
  readonly surface: string;
  readonly redeemedAt: string;
}

export type CouponStatus = 'active' | 'paused' | 'revoked';

export interface CouponActivationWindow {
  readonly startsAt: string;
  readonly endsAt: string;
}

export interface CouponCode {
  readonly codeHash: string;
  readonly label: string;
  readonly bundleId: string;
  readonly bundleSnapshot?: CapabilityBundle;
  readonly maxUses?: number;
  readonly usesCount: number;
  readonly expiresAt?: string;
  readonly restrictedToSurface?: string;
  readonly activationWindow?: CouponActivationWindow;
  readonly status: CouponStatus;
  readonly redemptions: readonly CouponRedemption[];
  readonly spendCeilingUsd?: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}
