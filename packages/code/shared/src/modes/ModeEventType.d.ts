/**
 * Reserved `mode.*` event names (NAMING §5 — frozen vocabulary).
 *
 * The names are closed by decision: a new event is a new ADR, never a
 * free-form string.
 */
export declare const MODE_EVENT_TYPES: readonly ["mode.created", "mode.updated", "mode.deleted", "mode.activated", "mode.disabled", "mode.archived", "mode.switch.requested", "mode.switch.pending", "mode.switch.approved", "mode.switch.rejected", "mode.switch.cancelled", "mode.changed", "mode.effective_changed", "mode.rollback"];
export type ModeEventType = (typeof MODE_EVENT_TYPES)[number];
export declare function isModeEventType(raw: string): raw is ModeEventType;
//# sourceMappingURL=ModeEventType.d.ts.map