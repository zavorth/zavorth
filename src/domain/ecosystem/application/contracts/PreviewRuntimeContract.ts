import type { CanvasSessionSnapshot } from '../../../../contracts/runtime/ExecutionEngineContract.js';

/**
 * Preview runtime contract for canvas sessions (Z-Canvas plan, section 4.2).
 *
 * Every canvas session is served by exactly one preview runtime adapter.
 * Selection is always policy-driven: the most local, least privileged
 * adapter that satisfies the session wins. Escalating from 'static-html'
 * to 'sandbox-process' or 'web-container' is an explicit, auditable policy
 * decision gated by the execution engine policy — never a silent fallback.
 */
export const ZAVORTH_PREVIEW_RUNTIME_CONTRACT_VERSION = '2026-10-17.z-preview-1' as const;

export type PreviewRuntimeKind =
  | 'static-html'
  | 'web-container'
  | 'sandbox-process';

export type PreviewRuntimeHandle = {
  readonly kind: PreviewRuntimeKind;
  /** Live preview URL for the session's active attempt; null while no attempt is addressable. */
  readonly url: string | null;
  /** SSE stream URL carrying live canvas patches for this session. */
  readonly eventsUrl: string | null;
  /** Releases the resources owned by this handle. */
  readonly stop: () => Promise<void>;
};

export type PreviewRuntimeStartInput = {
  readonly session: CanvasSessionSnapshot;
};

export type PreviewRuntimeAdapter = {
  readonly kind: PreviewRuntimeKind;
  start(input: PreviewRuntimeStartInput): Promise<PreviewRuntimeHandle>;
};

export type PreviewRuntimeSelection = {
  readonly kind: PreviewRuntimeKind;
  readonly reason: string;
};

/**
 * Resolves the preview runtime tier for a canvas session.
 *
 * Current policy: the static preview server satisfies every session — it
 * already serves attempt and variant routing with SSE hot patches. The
 * sandbox escalation gate (sessions whose artifacts require installable
 * dependencies or a live dev-server process) arrives with the Phase 2
 * adapter; until then 'static-html' is the only tier this policy selects,
 * and every escalation will be a traced, explicit decision.
 */
export function resolvePreviewRuntime(session: CanvasSessionSnapshot): PreviewRuntimeSelection {
  return {
    kind: 'static-html',
    reason: `static-preview-satisfies-session(engine=${session.engineId})`,
  };
}
