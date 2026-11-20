import type { MessageKey } from '@zavorth/ui';
import type { GroupRoutingPolicy } from '@zavorth/gateway-client-core';

/**
 * The label the operator reads for a room's routing policy.
 *
 * The wire value (`everyone`, `lead`, `auto`) is vocabulary of the host, not
 * of the product: the operator reads what the room does, in words.
 */
export function roomPolicyLabel(policy: GroupRoutingPolicy): MessageKey {
  switch (policy) {
    case 'lead':
      return 'room.policy.lead';
    case 'auto':
      return 'room.policy.auto';
    case 'everyone':
      return 'room.policy.everyone';
  }
}
