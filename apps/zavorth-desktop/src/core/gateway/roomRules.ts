import type { GroupRoutingPolicy } from '@zavorth/gateway-client-core';

/**
 * The rules of a room: who answers and who leads.
 *
 * The host owns both. The surface only decides what the operator asked for
 * and whether that request can be sent at all — the room itself is never
 * re-routed in the client.
 *
 * This module is pure: the same rules and the same request always produce
 * the same decision.
 */

/** The policies a room can have, in the order the operator reads them. */
export const ROOM_ROUTING_POLICIES: readonly GroupRoutingPolicy[] = ['everyone', 'lead', 'auto'];

/** The rules a room has right now. */
export interface RoomRuleState {
  readonly routing: GroupRoutingPolicy;
  /** The member that leads the room; null when the room has no lead. */
  readonly leaderSessionId: string | null;
}

/** What the operator asked for. */
export type RoomRuleIntent =
  | { readonly type: 'policy'; readonly policy: GroupRoutingPolicy }
  | { readonly type: 'leader'; readonly leaderSessionId: string | null };

/** The change the host should receive; only what changed is sent. */
export interface RoomRulePatch {
  readonly routing?: GroupRoutingPolicy;
  readonly leaderSessionId?: string | null;
}

/** What the surface does with the operator's request. */
export type RoomRuleChange =
  | { readonly kind: 'update'; readonly patch: RoomRulePatch }
  /** The room cannot answer only its lead while it has no lead. */
  | { readonly kind: 'needsLeader' };

/**
 * Decides what the room's rules become when the operator asks for something.
 *
 * A room that answers only its lead cannot exist without a lead: the host
 * refuses to route such a room, so the surface refuses the change first and
 * says why instead of sending a request that is bound to fail.
 */
export function roomRuleChange(state: RoomRuleState, intent: RoomRuleIntent): RoomRuleChange {
  if (intent.type === 'policy') {
    if (intent.policy === 'lead' && !state.leaderSessionId) {
      return { kind: 'needsLeader' };
    }
    return { kind: 'update', patch: { routing: intent.policy } };
  }

  const leaderSessionId = intent.leaderSessionId;
  if (state.routing === 'lead' && !leaderSessionId) {
    return { kind: 'needsLeader' };
  }
  return { kind: 'update', patch: { leaderSessionId } };
}

/**
 * True when the room's rules can be carried out.
 *
 * A room whose policy is `lead` and that has no lead is a room the host
 * refuses to route: the surface says so before the operator sends anything.
 */
export function roomRulesAreCoherent(state: RoomRuleState): boolean {
  return state.routing !== 'lead' || Boolean(state.leaderSessionId);
}
