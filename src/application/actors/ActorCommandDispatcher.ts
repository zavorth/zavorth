import type { ActorIdentity } from '../../domain/actors/ActorIdentity.js';
import {
  DEFAULT_PUBLIC_GUEST_BUNDLE,
  OWNER_CAPABILITY_BUNDLE,
  type CapabilityBundle,
} from '../../domain/actors/CapabilityBundle.js';
import type { SurfaceResponse } from '../../domain/surface/application/surface-response/SurfaceResponseContract.js';
import { SURFACE_RESPONSE_CONTRACT_VERSION } from '../../domain/surface/application/surface-response/SurfaceResponseContract.js';
import type { ActorSqliteStore } from '../../infrastructure/actors/ActorSqliteStore.js';
import { ActorMenuRenderer } from '../../presentation/actors/ActorMenuRenderer.js';
import { OwnerActorAdminRenderer } from '../../presentation/actors/OwnerActorAdminRenderer.js';
import type { ActorAuditService } from './ActorAuditService.js';
import type { ActorRegistryService } from './ActorRegistryService.js';
import type { CouponService } from './CouponService.js';

import type { CanonicalActorIdentity } from '../../runtime/channel-core/CentralChannelRuntimeContract.js';

export interface DispatchActorCommandInput {
  readonly text: string;
  readonly actor: ActorIdentity | CanonicalActorIdentity;
  readonly surface: string;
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

    const actor: ActorIdentity =
      'platformActorRef' in input.actor
        ? input.actor
        : this.registry.getActorById(input.actor.actorId) || {
            actorId: input.actor.actorId,
            surface: input.surface,
            platformActorRef: input.actor.channelUserId,
            displayName: input.actor.channelUserId,
            kind: input.actor.roles.includes('owner') ? 'owner' : 'guest',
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

    // 2. Coupon Redemption Command (/redeem <code>, /claim <code>)
    if (firstToken === '/redeem' || firstToken === 'redeem' || firstToken === '/claim' || firstToken === 'claim') {
      const code = tokens[1];
      if (!code) {
        return {
          version: SURFACE_RESPONSE_CONTRACT_VERSION,
          id: `resp_redeem_err_${Date.now()}`,
          intent: 'help',
          title: 'Coupon Redemption',
          summary: 'Missing coupon code.',
          tone: 'warning',
          blocks: [
            {
              kind: 'text',
              title: 'Usage Instructions',
              text: 'Please provide the coupon code: `/redeem <CODE>`',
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
        return {
          version: SURFACE_RESPONSE_CONTRACT_VERSION,
          id: `resp_redeem_fail_${Date.now()}`,
          intent: 'receipt',
          title: 'Redemption Failed',
          summary: result.reason,
          tone: 'danger',
          blocks: [
            {
              kind: 'text',
              title: 'Error',
              text: result.reason,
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
          details: { codeHash: result.bundle?.bundleId },
        });
      }

      const updatedBundle = result.bundle || this.resolveActorEffectiveBundle(actor);
      return {
        version: SURFACE_RESPONSE_CONTRACT_VERSION,
        id: `resp_redeem_ok_${Date.now()}`,
        intent: 'receipt',
        title: 'Coupon Successfully Redeemed!',
        summary: `Activated bundle "${updatedBundle.label}".`,
        tone: 'success',
        blocks: [
          {
            kind: 'text',
            title: 'Permissions Granted',
            text: `You have successfully claimed the "${updatedBundle.label}" bundle. Your permissions have been updated immediately.`,
            tone: 'success',
          },
        ],
        actions: [
          {
            id: 'act_view_unlocked_menu',
            label: 'View New Menu',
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
    if (actor.kind === 'owner') {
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
    if (actor.kind === 'owner') {
      return OWNER_CAPABILITY_BUNDLE;
    }
    return this.registry.getActorBundle(actor.actorId) || DEFAULT_PUBLIC_GUEST_BUNDLE;
  }
}
