import type { ActorIdentity } from '../../domain/governance/domain/actors/ActorIdentity.js';
import type { CapabilityBundle } from '../../domain/governance/domain/actors/CapabilityBundle.js';
import type {
  SurfaceBlock,
  SurfaceResponse,
  SurfaceResponseAction,
} from '../../contracts/surface/SurfaceResponseContract.js';
import { SURFACE_RESPONSE_CONTRACT_VERSION } from '../../contracts/surface/SurfaceResponseContract.js';
import { isOwnerRole } from '../../domain/governance/domain/actors/OwnerAuthority.js';

export class ActorMenuRenderer {
  /**
   * Dynamically renders the guest or resident menu from their active CapabilityBundle.
   * Invariant: What the actor sees is strictly what the actor is permitted to do.
   */
  public static renderActorMenu(actor: ActorIdentity, bundle: CapabilityBundle): SurfaceResponse {
    const isOwner = isOwnerRole(actor.role, 'actor');
    const title = isOwner ? 'Casa Owner Dashboard' : `Casa Menu: ${bundle.label}`;
    const summary = `Resident: ${actor.displayName} (${actor.kind}) | Surface: ${actor.surface}`;

    const blocks: SurfaceBlock[] = [];

    // Description text
    if (isOwner) {
      blocks.push({
        kind: 'text',
        title: 'Master Permissions',
        text: 'You have unrestricted access to all capabilities, tools, and house governance.',
        tone: 'success',
      });
    } else {
      blocks.push({
        kind: 'text',
        title: 'Your Granted Capabilities',
        text: 'Here is what you are permitted to do in this instance based on your active bundle:',
        tone: 'info',
      });
    }

    // List of capability grants
    const capabilityItems: string[] = [];
    for (const grant of bundle.capabilities) {
      if (grant.grant === 'allow') {
        capabilityItems.push(`[Allowed] ${grant.tool}`);
      } else if (grant.grant === 'ask-owner') {
        capabilityItems.push(`[Requires Approval] ${grant.tool}`);
      } else {
        capabilityItems.push(`[Denied] ${grant.tool}`);
      }
    }

    if (capabilityItems.length > 0) {
      blocks.push({
        kind: 'list',
        title: 'Tools & Capabilities',
        items: capabilityItems,
        tone: 'neutral',
      });
    }

    // Spend limits and risk policies
    if (bundle.spendCeilingPerDayUsd !== undefined) {
      blocks.push({
        kind: 'text',
        title: 'Daily Spend Limit',
        text: `Configured daily ceiling: $${bundle.spendCeilingPerDayUsd.toFixed(2)} USD`,
        tone: 'info',
      });
    }

    if (bundle.requireApprovalAboveRisk) {
      blocks.push({
        kind: 'text',
        title: 'Risk Policy',
        text: `Actions above risk level "${bundle.requireApprovalAboveRisk}" require explicit owner confirmation.`,
        tone: 'warning',
      });
    }

    // Quick action buttons for allowed tools or common navigation
    const actions: SurfaceResponseAction[] = [];

    // Add common navigation actions
    actions.push({
      id: 'action_refresh_menu',
      label: 'Refresh Menu',
      kind: 'command',
      command: '/menu',
      style: 'primary',
    });

    if (!isOwner) {
      actions.push({
        id: 'action_redeem_coupon',
        label: 'Redeem Code',
        kind: 'command',
        command: '/redeem',
        style: 'secondary',
      });
    } else {
      actions.push({
        id: 'action_list_actors',
        label: 'View Residents',
        kind: 'command',
        command: '/actors',
        style: 'secondary',
      });
      actions.push({
        id: 'action_list_coupons',
        label: 'View Coupons',
        kind: 'command',
        command: '/coupons',
        style: 'secondary',
      });
    }

    return {
      version: SURFACE_RESPONSE_CONTRACT_VERSION,
      id: `resp_menu_${actor.actorId}_${Date.now()}`,
      intent: 'help',
      title,
      summary,
      tone: isOwner ? 'success' : 'neutral',
      blocks,
      actions,
    };
  }
}
