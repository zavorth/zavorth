import { atom } from 'nanostores';

export type AmbientSurfaceKind =
  | 'browser'
  | 'studio'
  | 'files'
  | 'changes'
  | 'terminal'
  | 'sources'
  | 'widget';

export interface AmbientSurfaceSnapshot {
  readonly surfaceKind: AmbientSurfaceKind;
  readonly title: string;
  readonly uri?: string;
  readonly excerpt: string;
  readonly fingerprint: string;
}

export interface AmbientSurfaceIndicator {
  readonly surfaceKind: AmbientSurfaceKind;
  readonly title: string;
  readonly uri?: string;
}

export type IAmbientSurfaceProvider = () =>
  | Promise<AmbientSurfaceSnapshot | null>
  | AmbientSurfaceSnapshot
  | null;

const MAX_EXCERPT_CHARS = 1200;

const surfaceProviders = new Map<AmbientSurfaceKind, IAmbientSurfaceProvider>();
const lastFingerprintBySession = new Map<string, string>();

let sidePanelState: {
  isOpen: boolean;
  activeTab: AmbientSurfaceKind | null;
} = {
  isOpen: false,
  activeTab: null,
};

export const $ambientSurfaceIndicator = atom<AmbientSurfaceIndicator | null>(null);

export function normalizeAmbientExcerpt(raw: string): string {
  const collapsed = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (collapsed.length <= MAX_EXCERPT_CHARS) return collapsed;
  return `${collapsed.slice(0, MAX_EXCERPT_CHARS - 1)}…`;
}

export function buildAmbientFingerprint(params: {
  readonly surfaceKind: AmbientSurfaceKind;
  readonly title: string;
  readonly uri?: string;
  readonly excerpt: string;
}): string {
  const head = params.excerpt.slice(0, 240);
  return `${params.surfaceKind}|${params.title}|${params.uri ?? ''}|${params.excerpt.length}|${head}`;
}

export function registerAmbientSurfaceProvider(
  surfaceKind: AmbientSurfaceKind,
  provider: IAmbientSurfaceProvider,
): () => void {
  surfaceProviders.set(surfaceKind, provider);
  return () => {
    if (surfaceProviders.get(surfaceKind) === provider) {
      surfaceProviders.delete(surfaceKind);
    }
  };
}

export function updateAmbientSurfaceIndicator(indicator: AmbientSurfaceIndicator | null): void {
  $ambientSurfaceIndicator.set(indicator);
}

export function setActiveSidePanelState(state: {
  readonly isOpen: boolean;
  readonly activeTab: AmbientSurfaceKind | null;
}): void {
  sidePanelState = {
    isOpen: state.isOpen,
    activeTab: state.activeTab,
  };
  if (!state.isOpen || !state.activeTab) {
    $ambientSurfaceIndicator.set(null);
  }
}

export function getActiveSidePanelState(): {
  readonly isOpen: boolean;
  readonly activeTab: AmbientSurfaceKind | null;
} {
  return sidePanelState;
}

export async function captureActiveAmbientSnapshot(): Promise<AmbientSurfaceSnapshot | null> {
  if (!sidePanelState.isOpen || !sidePanelState.activeTab) {
    return null;
  }
  const provider = surfaceProviders.get(sidePanelState.activeTab);
  if (!provider) {
    return null;
  }
  try {
    const snapshot = await provider();
    if (!snapshot || !snapshot.title.trim()) {
      return null;
    }
    const boundedExcerpt = normalizeAmbientExcerpt(snapshot.excerpt);
    const fingerprint =
      snapshot.fingerprint ||
      buildAmbientFingerprint({
        surfaceKind: snapshot.surfaceKind,
        title: snapshot.title,
        uri: snapshot.uri,
        excerpt: boundedExcerpt,
      });
    return {
      ...snapshot,
      excerpt: boundedExcerpt,
      fingerprint,
    };
  } catch (err) {
    console.warn(`[AmbientPanelContext] Failed to capture ${sidePanelState.activeTab}:`, err);
    return null;
  }
}

/**
 * Diff-only pre-turn context injection (KV-cache safe):
 * Only returns a compact context block when the active side-panel surface is open
 * and its snapshot fingerprint changed since the previous turn in this session.
 */
export async function buildAmbientContextPreambleIfChanged(
  sessionId: string,
): Promise<string | null> {
  const snapshot = await captureActiveAmbientSnapshot();
  if (!snapshot) return null;

  const previousFingerprint = lastFingerprintBySession.get(sessionId);
  if (previousFingerprint === snapshot.fingerprint) {
    return null;
  }

  lastFingerprintBySession.set(sessionId, snapshot.fingerprint);

  const lines: string[] = [
    `[Active Side-Panel Context (${snapshot.surfaceKind})]`,
    `Title: ${snapshot.title}`,
  ];
  if (snapshot.uri) {
    lines.push(`Location: ${snapshot.uri}`);
  }
  if (snapshot.excerpt) {
    lines.push(`Visible excerpt: ${snapshot.excerpt}`);
  }
  lines.push(
    'Note: This reflects what the user currently has open in the side panel. Use workspace or browser tools if deeper inspection is required.',
  );

  return lines.join('\n');
}

export function resetAmbientContextState(sessionId?: string): void {
  if (sessionId) {
    lastFingerprintBySession.delete(sessionId);
    return;
  }
  lastFingerprintBySession.clear();
  surfaceProviders.clear();
  sidePanelState = { isOpen: false, activeTab: null };
  $ambientSurfaceIndicator.set(null);
}
