import type { ActorIdentity } from '../../domain/governance/domain/actors/ActorIdentity.js';
import type { CouponCode } from '../../domain/governance/domain/actors/CouponCode.js';
import type { BlockedActorEntry } from '../../domain/governance/domain/actors/policies/BlocklistPolicy.js';
import type {
  SurfaceBlock,
  SurfaceResponse,
  SurfaceTable,
} from '../../contracts/surface/SurfaceResponseContract.js';
import { SURFACE_RESPONSE_CONTRACT_VERSION } from '../../contracts/surface/SurfaceResponseContract.js';

export class OwnerActorAdminRenderer {
  public static renderActorList(actors: readonly ActorIdentity[]): SurfaceResponse {
    const table: SurfaceTable = {
      title: 'Registered Residents & Guests',
      columns: [
        { key: 'actorId', label: 'Actor ID' },
        { key: 'displayName', label: 'Name' },
        { key: 'surface', label: 'Surface' },
        { key: 'kind', label: 'Kind' },
        { key: 'role', label: 'Role' },
        { key: 'status', label: 'Status' },
      ],
      rows: actors.map((a) => ({
        actorId: a.actorId,
        displayName: a.displayName,
        surface: a.surface,
        kind: a.kind,
        role: a.role,
        status: a.status,
      })),
      emptyText: 'No actors currently registered in this instance.',
    };

    const blocks: SurfaceBlock[] = [
      {
        kind: 'table',
        table,
        tone: 'neutral',
      },
    ];

    return {
      version: SURFACE_RESPONSE_CONTRACT_VERSION,
      id: `resp_actors_${Date.now()}`,
      intent: 'status',
      title: 'Casa Residents Directory',
      summary: `Total registered actors: ${actors.length}`,
      tone: 'info',
      blocks,
      actions: [
        {
          id: 'act_refresh_actors',
          label: 'Refresh List',
          kind: 'command',
          command: '/actors',
          style: 'primary',
        },
      ],
    };
  }

  public static renderCouponList(coupons: readonly CouponCode[]): SurfaceResponse {
    const table: SurfaceTable = {
      title: 'Permission Coupons',
      columns: [
        { key: 'label', label: 'Label' },
        { key: 'bundleId', label: 'Bundle' },
        { key: 'usage', label: 'Uses' },
        { key: 'status', label: 'Status' },
        { key: 'codeHash', label: 'Hash Prefix' },
      ],
      rows: coupons.map((c) => ({
        label: c.label,
        bundleId: c.bundleId,
        usage: `${c.usesCount}/${c.maxUses ?? 'unlimited'}`,
        status: c.status,
        codeHash: c.codeHash.slice(0, 10),
      })),
      emptyText: 'No active coupons created.',
    };

    const blocks: SurfaceBlock[] = [
      {
        kind: 'table',
        table,
        tone: 'neutral',
      },
    ];

    return {
      version: SURFACE_RESPONSE_CONTRACT_VERSION,
      id: `resp_coupons_${Date.now()}`,
      intent: 'status',
      title: 'Coupon Management',
      summary: `Active coupon codes: ${coupons.filter((c) => c.status === 'active').length}`,
      tone: 'info',
      blocks,
      actions: [
        {
          id: 'act_refresh_coupons',
          label: 'Refresh Coupons',
          kind: 'command',
          command: '/coupons',
          style: 'primary',
        },
      ],
    };
  }

  public static renderCouponFiche(coupon: CouponCode): SurfaceResponse {
    const blocks: SurfaceBlock[] = [
      {
        kind: 'text',
        title: 'Coupon Overview',
        text: `Label: ${coupon.label}\nBundle: ${coupon.bundleId}\nStatus: ${coupon.status}\nUses: ${coupon.usesCount} of ${coupon.maxUses ?? 'unlimited'}\nExpires: ${coupon.expiresAt ?? 'Never'}\nRestricted Surface: ${coupon.restrictedToSurface ?? 'Any'}`,
        tone: 'info',
      },
    ];

    const redemptionItems = coupon.redemptions.map(
      (r) => `[${r.redeemedAt.slice(0, 19)}] Actor: ${r.actorId} via ${r.surface}`,
    );

    if (redemptionItems.length > 0) {
      blocks.push({
        kind: 'list',
        title: 'Redemption History',
        items: redemptionItems,
        tone: 'neutral',
      });
    }

    return {
      version: SURFACE_RESPONSE_CONTRACT_VERSION,
      id: `resp_fiche_${coupon.codeHash.slice(0, 8)}_${Date.now()}`,
      intent: 'receipt',
      title: `Coupon Fiche: ${coupon.label}`,
      summary: `Hash: ${coupon.codeHash.slice(0, 16)}...`,
      tone: coupon.status === 'active' ? 'success' : 'warning',
      blocks,
    };
  }

  public static renderBlocklist(entries: readonly BlockedActorEntry[]): SurfaceResponse {
    const table: SurfaceTable = {
      title: 'Global & Surface Blocklist',
      columns: [
        { key: 'platformActorRef', label: 'Target Reference' },
        { key: 'surface', label: 'Surface' },
        { key: 'reason', label: 'Reason' },
        { key: 'blockedAt', label: 'Blocked At' },
      ],
      rows: entries.map((e) => ({
        platformActorRef: e.platformActorRef,
        surface: e.surface ?? 'GLOBAL',
        reason: e.reason,
        blockedAt: e.blockedAt.slice(0, 19),
      })),
      emptyText: 'No actors currently blocked.',
    };

    const blocks: SurfaceBlock[] = [
      {
        kind: 'table',
        table,
        tone: 'neutral',
      },
    ];

    return {
      version: SURFACE_RESPONSE_CONTRACT_VERSION,
      id: `resp_blocklist_${Date.now()}`,
      intent: 'status',
      title: 'House Blocklist',
      summary: `Total blocked entries: ${entries.length}`,
      tone: entries.length > 0 ? 'warning' : 'neutral',
      blocks,
    };
  }
}
