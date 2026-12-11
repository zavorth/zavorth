import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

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
  readonly fullText?: string;
  readonly fingerprint: string;
}

export interface AmbientSurfaceWindowResult {
  readonly surfaceKind: AmbientSurfaceKind;
  readonly title: string;
  readonly uri?: string;
  readonly totalChars: number;
  readonly offset: number;
  readonly length: number;
  readonly hasMore: boolean;
  readonly content: string;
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
const MAX_WINDOW_CHARS = 24_000;
const DEFAULT_WINDOW_CHARS = 8_000;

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
    rendererLogger.warn(`[AmbientPanelContext] Failed to capture ${sidePanelState.activeTab}:`, err);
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
    'Note: This reflects what the user currently has open in the side panel. Use workspace, browser, or windowed surface reader tools if deeper inspection is required.',
  );

  return lines.join('\n');
}

/**
 * Windowed on-demand reader for the currently active side-panel surface.
 * Allows agents to paginate through long pages, documents, or logs without
 * bloating the automatic pre-turn summary.
 */
export async function readActiveSurfaceWindow(options?: {
  readonly offset?: number;
  readonly limit?: number;
}): Promise<AmbientSurfaceWindowResult | null> {
  const snapshot = await captureActiveAmbientSnapshot();
  if (!snapshot) return null;

  const sourceText = snapshot.fullText ?? snapshot.excerpt;
  const totalChars = sourceText.length;
  const safeOffset = Math.max(0, Math.min(Math.floor(options?.offset ?? 0), totalChars));
  const safeLimit = Math.max(
    1,
    Math.min(Math.floor(options?.limit ?? DEFAULT_WINDOW_CHARS), MAX_WINDOW_CHARS),
  );
  const content = sourceText.slice(safeOffset, safeOffset + safeLimit);

  return {
    surfaceKind: snapshot.surfaceKind,
    title: snapshot.title,
    ...(snapshot.uri ? { uri: snapshot.uri } : {}),
    totalChars,
    offset: safeOffset,
    length: content.length,
    hasMore: safeOffset + content.length < totalChars,
    content,
  };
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
