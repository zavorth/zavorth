import { atom } from 'nanostores';
import { persistentAtom } from '@/lib/persisted';
import {
  $workspaceLayout,
  closeRightPane,
  openRightPaneTab,
} from '@/core/workspace/workspaceLayoutStorage';

export const STUDIO_PANE_ID = 'studio';

const STUDIO_VIEWPORT_KEY = 'zavorth.studio.viewport';

export type StudioViewportDevice = 'iphone-17-pro' | 'ipad-air' | 'desktop';
export type StudioTab = 'preview' | 'editor' | 'activity' | 'audit';

/**
 * The preview viewport the operator last chose.
 *
 * It belongs to this window's presentation, so it is persisted here and
 * decoded back to a known device; an unfamiliar stored value falls back to the
 * phone viewport instead of producing a broken frame.
 */
export const $studioViewport = persistentAtom<StudioViewportDevice>(
  STUDIO_VIEWPORT_KEY,
  'iphone-17-pro',
  {
    decode: (raw) => (raw === 'ipad-air' || raw === 'desktop' ? raw : 'iphone-17-pro'),
    encode: (value) => value,
  },
);

export const $studioActiveTab = atom<StudioTab>('preview');

/** Studio is a tab of the right rail; opening it is a re-home, not a new overlay. */
export function openStudio(): void {
  openRightPaneTab(STUDIO_PANE_ID);
}

export function closeStudio(): void {
  if ($workspaceLayout.get().rightPanelTab === STUDIO_PANE_ID) {
    closeRightPane();
  }
}

export function toggleStudio(): void {
  const layout = $workspaceLayout.get();
  if (layout.isRightPaneOpen && layout.rightPanelTab === STUDIO_PANE_ID) {
    closeRightPane();
    return;
  }
  openRightPaneTab(STUDIO_PANE_ID);
}
