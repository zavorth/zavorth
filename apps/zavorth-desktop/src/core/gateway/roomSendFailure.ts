import type { MessageKey } from '@zavorth/ui';
import { gatewayErrorCode } from '@zavorth/gateway-client-core';

/**
 * Why a room message did not reach the room — in the operator's language.
 *
 * The host's message may name rooms, sessions and internal paths. The screen
 * therefore never shows it: the surface shows a localized explanation and
 * keeps the technical text for the log.
 *
 * This module is pure: the same failure always produces the same explanation.
 */
export function roomSendFailureKey(error: unknown): MessageKey {
  const code = gatewayErrorCode(error);
  const text = error instanceof Error ? error.message : String(error ?? '');

  if (/timeout|timed out/i.test(text)) {
    // The host may still be working on the delivery: the call gave up, the
    // room did not.
    return 'room.error.timeout';
  }
  if (/not connected|disconnected|transport/i.test(text)) {
    return 'room.rules.error.offline';
  }

  switch (code) {
    case 'not_found':
      return 'room.error.notFound';
    case 'invalid_params':
      // The host refused the request. When the room uses the "lead" policy
      // without a leader, the host reports invalid_params and the surface
      // must say so explicitly instead of a generic refusal.
      if (/lead|leader/i.test(text)) {
        return 'room.error.needsLeader';
      }
      return 'room.error.rejected';
    default:
      return 'room.error.failed';
  }
}
