/**
 * ModeState, ModeView, ModeCommand and ModeSwitchResult — the surface
 * contract DTOs (PLAN §14.2/§14.3).
 *
 * Surfaces render these and send these; they hold no mode logic of their
 * own. `ModeState.version` is the per-session optimistic-concurrency version
 * (§12.6) — not the mode's spec version.
 */
import type { EffectiveMode } from './EffectiveMode.js';
import type { ModeSpec } from './ModeSpec.js';

/** Compact catalog projection — exactly what a mode picker needs. */
export interface ModeView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly source: ModeSpec['source'];
  readonly version: number;
  readonly status: ModeSpec['status'];
  readonly ui: { readonly color: string; readonly icon: string } | undefined;
}

export function modeView(spec: ModeSpec): ModeView {
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    source: spec.source,
    version: spec.version,
    status: spec.status,
    ui: spec.ui ? { color: spec.ui.color, icon: spec.ui.icon } : undefined,
  };
}

/** What every surface shows about a pending switch (§12.4). */
export interface PendingSwitchView {
  readonly requestId: string;
  readonly target: string;
  readonly requestedBy: string;
  readonly reason: string | undefined;
  readonly approvalRequired: boolean;
  readonly approved: boolean;
  readonly expiresAt: string;
}

/** The session read-model. One truth, rendered by every surface. */
export interface ModeState {
  readonly sessionId: string;
  readonly currentMode: string | null;
  readonly currentVersion: number | undefined;
  readonly effective: EffectiveMode | null;
  readonly pendingSwitch: PendingSwitchView | null;
  /** Monotonic per-session state version — optimistic concurrency (§12.6). */
  readonly version: number;
}

/** A switch request from any surface (§14.3). */
export interface ModeCommand {
  readonly type: 'switch';
  readonly sessionId: string;
  readonly targetModeId: string;
  readonly reason: string | undefined;
  /** Optimistic concurrency: the ModeState.version the caller saw. */
  readonly expectedVersion: number;
  /** Deduplication — the same key never creates two requests (§12.6). */
  readonly idempotencyKey: string;
  readonly requestedBy: string;
  /** Automatic switches face stricter rules (§12.3). */
  readonly auto: boolean;
  readonly pinnedVersion: number | undefined;
}

export type ModeSwitchResultStatus = 'pending' | 'staged' | 'committed' | 'rejected' | 'cancelled';

export interface ModeSwitchResult {
  readonly status: ModeSwitchResultStatus;
  readonly requestId: string;
  readonly target: string;
  readonly approvalRequired: boolean;
  /** Present when the request parked instead of staging (§12.7 codes). */
  readonly code: 'APPROVAL_REQUIRED' | 'PENDING_AT_TURN_BOUNDARY' | undefined;
  readonly state: ModeState;
}

/** An approval decision on a pending switch (§14.2 approve). */
export interface ModeApprovalDecision {
  readonly approved: boolean;
  readonly actor: string;
}

export interface ModeSwitchErrorCodes {
  readonly approvalTimeout: 'APPROVAL_TIMEOUT';
  readonly transitionNotAllowed: 'TRANSITION_NOT_ALLOWED';
}

export const MODE_SWITCH_ERROR_CODES: ModeSwitchErrorCodes = {
  approvalTimeout: 'APPROVAL_TIMEOUT',
  transitionNotAllowed: 'TRANSITION_NOT_ALLOWED',
};
