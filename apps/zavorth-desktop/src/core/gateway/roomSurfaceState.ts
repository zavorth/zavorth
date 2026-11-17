import type { MessageKey } from '@zavorth/ui';
import type { ConnectionState } from '@zavorth/gateway-client-core';

/**
 * What the room's surface can honestly say about itself.
 *
 * "No messages yet" is a claim about the room. Before the gateway answers,
 * the client cannot make that claim: the room may be empty, gone, unreachable
 * or simply not loaded yet. Those are four different facts for the operator,
 * and the surface has to name the one it is looking at instead of collapsing
 * them into a friendly empty state.
 */
export type RoomSurfaceState =
  /** The room already has a turn; the transcript is the answer. */
  | 'conversation'
  /** The gateway is connecting, reconnecting, or the room list is on its way. */
  | 'loading'
  /** The gateway is not connected. */
  | 'offline'
  /** The gateway answered, but its room list could not be read. */
  | 'unavailable'
  /** The gateway answered and this room is not in its list. */
  | 'notFound'
  /** The gateway answered, the room exists, and it has no turn yet. */
  | 'empty';

export interface RoomSurfaceInput {
  /** The transport state of the gateway connection. */
  readonly connection: ConnectionState;
  /** The room list is being fetched right now. */
  readonly groupsLoading: boolean;
  /** The room list was read at least once. */
  readonly groupsLoaded: boolean;
  /** The room list could not be read. */
  readonly groupsFailed: boolean;
  /** The gateway's room list contains this room. */
  readonly roomKnown: boolean;
  /** The room already has a turn in the transcript. */
  readonly hasTurns: boolean;
  /** The room's own transcript is being read right now. */
  readonly historyLoading: boolean;
  /** The room's own transcript could not be read. */
  readonly historyFailed: boolean;
}

/**
 * Decides what the room's surface shows.
 *
 * The order matters and it is the whole point: real content wins, then the
 * transport, then the room list, then the room's own transcript, and only at
 * the very end - when the gateway answered, the room is really there and its
 * transcript was read - is the room empty.
 */
export function roomSurfaceState(input: RoomSurfaceInput): RoomSurfaceState {
  if (input.hasTurns) return 'conversation';
  if (input.connection === 'connecting' || input.connection === 'reconnecting') return 'loading';
  if (input.connection === 'disconnected' || input.connection === 'failed') return 'offline';
  if (input.groupsLoading) return 'loading';
  if (input.groupsFailed) return 'unavailable';
  if (!input.groupsLoaded) return 'loading';
  if (!input.roomKnown) return 'notFound';
  if (input.historyLoading) return 'loading';
  if (input.historyFailed) return 'unavailable';
  return 'empty';
}

/**
 * The headline of the state, in the operator's language.
 *
 * A state that has no headline is a state that has nothing to say: the
 * conversation is not missing, so it gets no banner.
 */
export function roomSurfaceTitleKey(state: RoomSurfaceState): MessageKey | null {
  switch (state) {
    case 'conversation':
      return null;
    case 'loading':
      return 'common.loading';
    case 'offline':
      return 'room.error.offline';
    case 'unavailable':
      return 'room.error.unavailable';
    case 'notFound':
      return 'room.error.notFound';
    case 'empty':
      return 'room.empty.title';
  }
}

/**
 * The sentence under the headline, when there is one to add.
 *
 * Only the confirmed-empty room has an explanation: the other states name
 * themselves, and a second sentence would only blur which one it is.
 */
export function roomSurfaceHintKey(state: RoomSurfaceState): MessageKey | null {
  return state === 'empty' ? 'room.empty.hint' : null;
}
