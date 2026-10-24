/**
 * Reserved `mode.*` event names (NAMING §5 — frozen vocabulary).
 *
 * The names are closed by decision: a new event is a new ADR, never a
 * free-form string.
 */
export const MODE_EVENT_TYPES = [
  'mode.created',
  'mode.updated',
  'mode.deleted',
  'mode.activated',
  'mode.disabled',
  'mode.archived',
  'mode.switch.requested',
  'mode.switch.pending',
  'mode.switch.approved',
  'mode.switch.rejected',
  'mode.switch.cancelled',
  'mode.changed',
  'mode.effective_changed',
  'mode.rollback',
] as const;

export type ModeEventType = (typeof MODE_EVENT_TYPES)[number];

export function isModeEventType(raw: string): raw is ModeEventType {
  return (MODE_EVENT_TYPES as readonly string[]).includes(raw);
}
