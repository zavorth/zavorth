import type { ActorIdentity } from '../../domain/governance/domain/actors/ActorIdentity.js';
import {
  DEFAULT_PUBLIC_GUEST_BUNDLE,
  OWNER_CAPABILITY_BUNDLE,
  type CapabilityBundle,
} from '../../domain/governance/domain/actors/CapabilityBundle.js';
import type { SurfaceResponse } from '../../contracts/surface/SurfaceResponseContract.js';
import { SURFACE_RESPONSE_CONTRACT_VERSION } from '../../contracts/surface/SurfaceResponseContract.js';
import type { ActorSqliteStore } from '../../infrastructure/actors/ActorSqliteStore.js';
import { ActorMenuRenderer } from '../../presentation/actors/ActorMenuRenderer.js';
import { OwnerActorAdminRenderer } from '../../presentation/actors/OwnerActorAdminRenderer.js';
import type { ActorAuditService } from './ActorAuditService.js';
import type { ActorRegistryService } from './ActorRegistryService.js';
import type { CouponService } from './CouponService.js';
import { globalCommandRegistry, initializeBuiltinCommands } from '../../domain/execution/infrastructure/commands/index.js';
import { getI18nService } from '../../i18n/ZavorthI18nService.js';
import type { TranslationOptions } from '../../i18n/types.js';

import type { CanonicalActorIdentity } from '../../domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import { isOwnerRole } from '../../domain/governance/domain/actors/OwnerAuthority.js';

export interface DispatchActorCommandInput {
  readonly text: string;
  readonly actor: ActorIdentity | CanonicalActorIdentity;
  readonly surface: string;
  /** Effective user locale resolved by the central surface-locale binding. */
  readonly locale?: string | null;
}

export class ActorCommandDispatcher {
  public constructor(
    private readonly registry: ActorRegistryService,
    private readonly coupons: CouponService,
    private readonly store: ActorSqliteStore,
    private readonly audit?: ActorAuditService,
  ) {}

  public async dispatch(input: DispatchActorCommandInput): Promise<SurfaceResponse | null> {
    const raw = String(input.text || '').trim();
    if (!raw) {
      return null;
    }

    const i18n = getI18nService();
    const locale =
      typeof input.locale === 'string' && input.locale.trim().length > 0
        ? input.locale.trim()
        : undefined;
    const t = (key: string, extra: TranslationOptions = {}): string =>
      i18n.t(key, { locale, ...extra });

    const actor: ActorIdentity =
      'platformActorRef' in input.actor
        ? input.actor
        : this.registry.getActorById(input.actor.actorId) || {
            actorId: input.actor.actorId,
            surface: input.surface,
            platformActorRef: input.actor.channelUserId,
            displayName: input.actor.channelUserId,
            kind: input.actor.roles.includes('owner') ? 'user' : 'guest',
            role: input.actor.roles.includes('owner') ? 'owner' : 'member',
            permissions: input.actor.roles.includes('owner')
              ? ['execute_tool', 'manage_system', 'manage_actors', 'manage_surfaces']
              : [],
            status: 'active',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

    const lower = raw.toLowerCase();
    const tokens = raw.split(' ').map((t) => t.trim()).filter((t) => t.length > 0);
    const firstToken = (tokens[0] || '').toLowerCase();

    // 1. Dynamic Menu Command (/menu, menu, /help)
    if (
      firstToken === '/menu' ||
      firstToken === 'menu' ||
      firstToken === '/help' ||
      firstToken === 'help' ||
      lower === 'o que posso fazer?' ||
      lower === 'what can i do?'
    ) {
      const bundle = this.resolveActorEffectiveBundle(actor);
      return ActorMenuRenderer.renderActorMenu(actor, bundle);
    }

    // 2. Coupon Redemption Command (/redeem <code>, /claim <code>) via UniversalCommandRegistry
    if (firstToken === '/redeem' || firstToken === 'redeem' || firstToken === '/claim' || firstToken === 'claim') {
      await initializeBuiltinCommands();
      const code = tokens[1];
      if (!code) {
        return {
          version: SURFACE_RESPONSE_CONTRACT_VERSION,
          id: `resp_redeem_err_${Date.now()}`,
          intent: 'help',
          title: t('commands.redeem.title', { fallback: 'Coupon Redemption' }),
          summary: t('commands.redeem.missing_summary', { fallback: 'Missing coupon code.' }),
          tone: 'warning',
          blocks: [
            {
              kind: 'text',
              title: t('commands.redeem.usage_title', { fallback: 'Usage Instructions' }),
              text: t('commands.redeem.missing_code', {
                fallback: 'Please provide the coupon code: `/redeem <CODE>`',
              }),
              tone: 'info',
            },
          ],
        };
      }

      const result = this.coupons.redeemCoupon({
        code,
        actorId: actor.actorId,
        surface: input.surface,
      });

      if (!result.success) {
        const failedMsg = t('commands.redeem.failed', {
          fallback: `Redemption failed: ${result.reason}`,
          vars: { reason: result.reason },
        });
        return {
          version: SURFACE_RESPONSE_CONTRACT_VERSION,
          id: `resp_redeem_fail_${Date.now()}`,
          intent: 'receipt',
          title: t('commands.redeem.failed_title', { fallback: 'Redemption Failed' }),
          summary: failedMsg,
          tone: 'danger',
          blocks: [
            {
              kind: 'text',
              title: t('common.error', { fallback: 'Error' }),
              text: failedMsg,
              tone: 'danger',
            },
          ],
        };
      }

      if (this.audit) {
        this.audit.recordEvent({
          eventType: 'coupon_redeemed',
          actorId: actor.actorId,
          surface: input.surface,
          details: { bundleId: result.bundle?.bundleId, label: result.bundle?.label },
        });
      }

      const bundleLabel = result.bundle?.label || result.bundle?.bundleId || 'Privilege Pass';
      const successMsg = t('commands.redeem.success', {
        fallback: `Coupon "${bundleLabel}" redeemed successfully. Permissions updated.`,
        vars: { bundle: bundleLabel },
      });

      const updatedBundle = this.resolveActorEffectiveBundle(actor);
      return {
        version: SURFACE_RESPONSE_CONTRACT_VERSION,
        id: `resp_redeem_ok_${Date.now()}`,
        intent: 'receipt',
        title: t('commands.redeem.success_title', { fallback: 'Coupon Successfully Redeemed!' }),
        summary: successMsg,
        tone: 'success',
        blocks: [
          {
            kind: 'text',
            title: t('commands.redeem.permissions_granted', { fallback: 'Permissions Granted' }),
            text: successMsg,
            tone: 'success',
          },
        ],
        actions: [
          {
            id: 'act_view_unlocked_menu',
            label: t('commands.redeem.view_menu', { fallback: 'View New Menu' }),
            kind: 'command',
            command: '/menu',
            style: 'primary',
          },
        ],
      };
    }

    // ==========================================
    // 3. Owner Administrative Commands
    // ==========================================
    if (isOwnerRole(actor.role, 'actor')) {
      if (firstToken === '/actors' || firstToken === 'actors') {
        const actors = this.registry.listActors();
        return OwnerActorAdminRenderer.renderActorList(actors);
      }

      if (firstToken === '/coupons' || firstToken === 'coupons') {
        const couponList = this.coupons.listCoupons();
        return OwnerActorAdminRenderer.renderCouponList(couponList);
      }

      if (firstToken === '/fiche' || firstToken === '/coupon') {
        const hash = tokens[1];
        if (!hash) {
          return {
            version: SURFACE_RESPONSE_CONTRACT_VERSION,
            id: `resp_fiche_err_${Date.now()}`,
            intent: 'help',
            title: 'Coupon Fiche',
            summary: 'Missing coupon hash.',
            tone: 'warning',
            blocks: [{ kind: 'text', text: 'Usage: `/fiche <CODE_HASH>`' }],
          };
        }
        const fiche = this.coupons.getCouponFiche(hash);
        if (!fiche) {
          return {
            version: SURFACE_RESPONSE_CONTRACT_VERSION,
            id: `resp_fiche_not_found_${Date.now()}`,
            intent: 'status',
            title: 'Coupon Not Found',
            summary: `No coupon matches hash "${hash}".`,
            tone: 'warning',
            blocks: [{ kind: 'text', text: `Could not locate coupon with hash prefix "${hash}".` }],
          };
        }
        return OwnerActorAdminRenderer.renderCouponFiche(fiche);
      }

      if (firstToken === '/blocklist' || firstToken === 'blocklist') {
        const entries = this.store.listBlocklist();
        return OwnerActorAdminRenderer.renderBlocklist(entries);
      }

      if (firstToken === '/block' && tokens[1]) {
        const targetRef = tokens[1];
        const reason = tokens.slice(2).join(' ') || 'Blocked by owner command.';
        this.store.addToBlocklist({
          platformActorRef: targetRef,
          reason,
          blockedAt: new Date().toISOString(),
        });
        if (this.audit) {
          this.audit.recordEvent({
            eventType: 'actor_blocked',
            actorId: actor.actorId,
            surface: input.surface,
            details: { targetRef, reason },
          });
        }
        return {
          version: SURFACE_RESPONSE_CONTRACT_VERSION,
          id: `resp_block_${Date.now()}`,
          intent: 'status',
          title: 'Actor Blocked',
          summary: `Reference "${targetRef}" was added to the global blocklist.`,
          tone: 'danger',
          blocks: [{ kind: 'text', text: `Successfully blocked "${targetRef}". Reason: ${reason}` }],
        };
      }

      if (firstToken === '/unblock' && tokens[1]) {
        const targetRef = tokens[1];
        this.store.removeFromBlocklist(targetRef);
        if (this.audit) {
          this.audit.recordEvent({
            eventType: 'actor_unblocked',
            actorId: actor.actorId,
            surface: input.surface,
            details: { targetRef },
          });
        }
        return {
          version: SURFACE_RESPONSE_CONTRACT_VERSION,
          id: `resp_unblock_${Date.now()}`,
          intent: 'status',
          title: 'Actor Unblocked',
          summary: `Reference "${targetRef}" was removed from the blocklist.`,
          tone: 'success',
          blocks: [{ kind: 'text', text: `Successfully unblocked "${targetRef}".` }],
        };
      }
    }

    // Not an intercepted command -> proceed to normal agent dispatch
    return null;
  }

  private resolveActorEffectiveBundle(actor: ActorIdentity): CapabilityBundle {
    if (isOwnerRole(actor.role, 'actor')) {
      return OWNER_CAPABILITY_BUNDLE;
    }
    return this.registry.getActorBundle(actor.actorId) || DEFAULT_PUBLIC_GUEST_BUNDLE;
  }
}
