import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import { CouponService, type RedeemCouponResult } from '../../../../../application/actors/CouponService.js';
import { ActorRegistryService } from '../../../../../application/actors/ActorRegistryService.js';
import { ActorSqliteStore } from '../../../../../infrastructure/actors/ActorSqliteStore.js';
import { ActorAuditService } from '../../../../../application/actors/ActorAuditService.js';
import { getI18nService } from '../../../../../i18n/ZavorthI18nService.js';

export interface RedeemCommandDependencies {
  readonly couponService?: CouponService;
  readonly actorRegistry?: ActorRegistryService;
  readonly actorStore?: ActorSqliteStore;
  readonly actorAudit?: ActorAuditService;
}

export interface RedeemCommandArgs {
  readonly code?: string;
  readonly actorId?: string;
  readonly surface?: string;
  readonly [key: string]: unknown;
}

export function createRedeemCommandDescriptor(
  dependencies: RedeemCommandDependencies = {},
): UniversalCommandDescriptor<RedeemCommandArgs, RedeemCouponResult> {
  let lazyStore: ActorSqliteStore | undefined = dependencies.actorStore;
  let lazyRegistry: ActorRegistryService | undefined = dependencies.actorRegistry;
  let lazyCoupons: CouponService | undefined = dependencies.couponService;
  let lazyAudit: ActorAuditService | undefined = dependencies.actorAudit;

  const resolveCoupons = (): { coupons: CouponService; audit?: ActorAuditService } => {
    if (!lazyCoupons) {
      if (!lazyStore) {
        lazyStore = new ActorSqliteStore();
      }
      if (!lazyRegistry) {
        lazyRegistry = new ActorRegistryService(lazyStore);
      }
      lazyCoupons = new CouponService(lazyStore, lazyRegistry);
    }
    if (!lazyAudit && lazyStore) {
      lazyAudit = new ActorAuditService(lazyStore);
    }
    return { coupons: lazyCoupons, audit: lazyAudit };
  };

  return {
    id: 'access.redeem_coupon',
    name: 'Redeem Coupon',
    description: 'Redeems a capability coupon or claim code to activate bundles and upgrade permissions for an actor.',
    toolName: 'redeem_coupon',
    slashAliases: ['/redeem', '/claim', 'redeem', 'claim'],
    group: 'general',
    riskLevel: 'safe_mutation',
    requiresApproval: false,
    policyTags: ['access', 'capabilities', 'coupons'],
    parameters: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'The coupon or claim code string to redeem.',
        },
        actorId: {
          type: 'string',
          description: 'Optional actor identifier. If omitted, resolved from session/user context.',
        },
        surface: {
          type: 'string',
          description: 'Optional interaction surface (e.g. cli, telegram, discord). Defaults to execution context or "cli".',
        },
      },
      required: ['code'],
    },
    execute: async (
      args: RedeemCommandArgs,
      context?: CommandExecutionContext,
    ): Promise<CommandExecutionResult<RedeemCouponResult>> => {
      const i18n = getI18nService();
      const locale =
        typeof context?.locale === 'string' && context.locale.trim().length > 0
          ? context.locale.trim()
          : undefined;
      const code = typeof args.code === 'string' ? args.code.trim() : '';

      if (!code) {
        const missingMsg = i18n.t('commands.redeem.missing_code', {
          locale,
          fallback: 'Please provide a coupon code: /redeem <CODE>',
        });
        return {
          success: false,
          message: missingMsg,
          error: 'MISSING_COUPON_CODE',
          formattedOutput: `[Redeem] ${missingMsg}`,
        };
      }

      const actorId =
        (typeof args.actorId === 'string' && args.actorId.trim()) ||
        (context?.userId && String(context.userId).trim()) ||
        'default_user';

      const surface =
        (typeof args.surface === 'string' && args.surface.trim().toLowerCase()) ||
        (context?.channel && String(context.channel).trim().toLowerCase()) ||
        'cli';

      const { coupons, audit } = resolveCoupons();
      const result = coupons.redeemCoupon({
        code,
        actorId,
        surface,
      });

      if (!result.success) {
        const failedMsg = i18n.t('commands.redeem.failed', {
          locale,
          fallback: `Redemption failed: ${result.reason}`,
          vars: { reason: result.reason },
        });
        return {
          success: false,
          message: failedMsg,
          error: 'REDEMPTION_REJECTED',
          data: result,
          formattedOutput: `[Redeem] ${failedMsg}`,
        };
      }

      if (audit) {
        audit.recordEvent({
          eventType: 'coupon_redeemed',
          actorId,
          surface,
          details: { bundleId: result.bundle?.bundleId, label: result.bundle?.label },
        });
      }

      const bundleLabel = result.bundle?.label || 'Custom';
      const successMsg = i18n.t('commands.redeem.success', {
        locale,
        fallback: `Coupon "${bundleLabel}" redeemed successfully. Permissions updated.`,
        vars: { label: bundleLabel },
      });

      return {
        success: true,
        message: successMsg,
        data: result,
        formattedOutput: `[Redeem] ${successMsg}`,
        receipts: [
          `coupon_redeemed:${actorId}:${surface}:${Date.now()}`,
        ],
      };
    },
  };
}

export const defaultRedeemCommandDescriptor = createRedeemCommandDescriptor();
