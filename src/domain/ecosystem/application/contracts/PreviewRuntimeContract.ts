import { CONTRACTS } from '../../../../contracts/registry.js';
import type { CanvasFileSnapshot, CanvasSessionSnapshot } from '../../../../contracts/runtime/ExecutionEngineContract.js';

/**
 * Preview runtime contract for canvas sessions (Z-Canvas plan, section 4.2).
 *
 * Every canvas session is served by exactly one preview runtime adapter.
 * Selection is always policy-driven: the most local, least privileged
 * adapter that satisfies the session wins. Escalating from 'static-html'
 * to 'sandbox-process' or 'web-container' is an explicit, auditable policy
 * decision gated by the execution engine policy — never a silent fallback.
 */
export const ZAVORTH_PREVIEW_RUNTIME_CONTRACT_VERSION = CONTRACTS.ZAVORTH_PREVIEW_RUNTIME;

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

/** Project markers that require a live dev-server process to be previewed. */
export const SANDBOX_PROJECT_MARKERS = [
  'package.json',
  'vite.config.',
  'next.config.',
  'manage.py',
  'requirements.txt',
  'go.mod',
  'Cargo.toml',
  'pyproject.toml',
] as const;

function findProjectMarker(files: readonly CanvasFileSnapshot[]): string | null {
  for (const file of files) {
    const base = file.path.replace(/\\/g, '/').toLowerCase().split('/').pop() ?? '';
    for (const marker of SANDBOX_PROJECT_MARKERS) {
      if (base === marker || base.startsWith(marker)) {
        return base;
      }
    }
  }
  return null;
}

/**
 * Resolves the preview runtime tier for a canvas session.
 *
 * Policy: the static preview serves design sessions (attempt + variant
 * routing with SSE hot patches). Sessions whose artifacts carry project
 * markers — installable dependencies or a live dev-server process —
 * escalate to the sandbox-process tier. Escalation is emitted by the
 * session service as a traced, auditable decision; unknown tiers fail
 * loud instead of silently degrading to a weaker runtime.
 */
export function resolvePreviewRuntime(session: CanvasSessionSnapshot): PreviewRuntimeSelection {
  const marker = findProjectMarker(session.files);
  if (marker) {
    return {
      kind: 'sandbox-process',
      reason: `project-marker-detected(${marker})`,
    };
  }
  return {
    kind: 'static-html',
    reason: `static-preview-satisfies-session(engine=${session.engineId})`,
  };
}
