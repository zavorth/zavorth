/**
 * Where a composer message goes.
 *
 * A room owns its routing: when one is open, the message goes to the room and
 * the host decides who answers. A plain session keeps the legacy path, where
 * the client can still hand a mentioned agent the message in its own session.
 */

export type ComposerSendTarget =
  | { readonly kind: 'room'; readonly groupId: string }
  | { readonly kind: 'session'; readonly sessionId: string };

export interface ComposerSendPlan {
  readonly target: ComposerSendTarget;
  /** Only a plain session lets the client fan a mention out on its own. */
  readonly deliverMentionsLocally: boolean;
}

export function planComposerSend(input: {
  readonly groupId: string | null;
  readonly sessionId: string;
}): ComposerSendPlan {
  const groupId = (input.groupId ?? '').trim();
  if (groupId) {
    return { target: { kind: 'room', groupId }, deliverMentionsLocally: false };
  }

  return {
    target: { kind: 'session', sessionId: (input.sessionId ?? '').trim() },
    deliverMentionsLocally: true,
  };
}
