import { atom } from 'nanostores';
import { Codecs, persistentAtom } from '@/lib/persisted';
import { openFileInStudio } from '@/core/studio/StudioStore';
import { openInStudio } from '@/core/studio/StudioGateway';
import type { CodexStudioArtifactItem } from '@/store/codex';

export const STUDIO_PANE_ID = 'studio';

const STUDIO_OPEN_KEY = 'zavorth.studio.open';
const STUDIO_VIEWPORT_KEY = 'zavorth.studio.viewport';
const STUDIO_DESIGN_MODE_KEY = 'zavorth.studio.design_mode';

export type StudioViewportDevice = 'iphone-17-pro' | 'ipad-air' | 'desktop';
export type StudioDesignMode = 'draft' | 'review' | 'publish';
export type StudioTab = 'preview' | 'activity' | 'variants' | 'inspector' | 'review';

export const $studioOpen = persistentAtom(STUDIO_OPEN_KEY, false, Codecs.bool);

export const $studioViewport = persistentAtom<StudioViewportDevice>(
  STUDIO_VIEWPORT_KEY,
  'iphone-17-pro',
  {
    decode: (raw) => (raw === 'ipad-air' || raw === 'desktop' ? raw : 'iphone-17-pro'),
    encode: (value) => value,
  },
);

export const $studioDesignMode = persistentAtom<StudioDesignMode>(
  STUDIO_DESIGN_MODE_KEY,
  'draft',
  {
    decode: (raw) => (raw === 'review' || raw === 'publish' ? raw : 'draft'),
    encode: (value) => value,
  },
);

export const $studioActiveTab = atom<StudioTab>('preview');
export const $studioActiveSessionId = atom<string | null>(null);
export const $studioActiveAttemptId = atom<string | null>(null);
export const $studioScale = atom<number>(100);
export const $studioLoadedDocument = atom<CodexStudioArtifactItem | null>(null);

export function openStudio(
  sessionId?: string | null,
  artifact?: CodexStudioArtifactItem | null,
): void {
  if (sessionId) {
    $studioActiveSessionId.set(sessionId);
  }
  if (artifact) {
    $studioLoadedDocument.set(artifact);
    const ext =
      artifact.format === 'mermaid'
        ? 'mmd'
        : artifact.format === 'json'
          ? 'json'
          : 'md';
    const fileName = `${artifact.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-')}.${ext}`;
    openFileInStudio(
      `codex/${artifact.codexId}/${fileName}`,
      artifact.content,
      artifact.format === 'mermaid' ? 'markdown' : artifact.format,
    );
    openInStudio({
      filePath: `codex/${artifact.codexId}/${fileName}`,
      action: 'read',
    });
  }
  $studioOpen.set(true);
}

export function closeStudio(): void {
  $studioOpen.set(false);
}

export function toggleStudio(sessionId?: string | null): void {
  if (sessionId) {
    $studioActiveSessionId.set(sessionId);
  }
  $studioOpen.set(!$studioOpen.get());
}
