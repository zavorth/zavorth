// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

async function loadStudio(): Promise<{
  layout: typeof import('../src/core/workspace/workspaceLayoutStorage');
  studio: typeof import('../src/store/studio');
}> {
  vi.resetModules();
  const layout = await import('../src/core/workspace/workspaceLayoutStorage');
  const studio = await import('../src/store/studio');
  return { layout, studio };
}

describe('Studio right-rail routing', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('opens Studio on its right-rail tab, even when the rail was closed', async () => {
    const { layout, studio } = await loadStudio();
    layout.openRightPaneTab('files');
    layout.closeRightPane();

    studio.openStudio();

    expect(layout.$workspaceLayout.get().rightPanelTab).toBe(studio.STUDIO_PANE_ID);
    expect(layout.$workspaceLayout.get().isRightPaneOpen).toBe(true);
  });

  it('closes the rail only while Studio is the surface being closed', async () => {
    const { layout, studio } = await loadStudio();
    layout.openRightPaneTab('terminal');

    studio.closeStudio();
    expect(layout.$workspaceLayout.get().isRightPaneOpen).toBe(true);

    layout.openRightPaneTab(studio.STUDIO_PANE_ID);
    studio.closeStudio();
    expect(layout.$workspaceLayout.get().isRightPaneOpen).toBe(false);
  });

  it('toggles Studio from another tab and closes it when it is already active', async () => {
    const { layout, studio } = await loadStudio();
    layout.openRightPaneTab('files');

    studio.toggleStudio();
    expect(layout.$workspaceLayout.get().rightPanelTab).toBe(studio.STUDIO_PANE_ID);
    expect(layout.$workspaceLayout.get().isRightPaneOpen).toBe(true);

    studio.toggleStudio();
    expect(layout.$workspaceLayout.get().isRightPaneOpen).toBe(false);
  });

  it('keeps a known viewport and decodes an unknown stored value to the phone', async () => {
    window.localStorage.setItem('zavorth.studio.viewport', 'smart-fridge');
    const unknown = await loadStudio();
    expect(unknown.studio.$studioViewport.get()).toBe('iphone-17-pro');

    window.localStorage.setItem('zavorth.studio.viewport', 'desktop');
    const known = await loadStudio();
    expect(known.studio.$studioViewport.get()).toBe('desktop');
  });

  it('starts on Preview and exposes the three tabs the pane renders', async () => {
    const { studio } = await loadStudio();
    expect(studio.$studioActiveTab.get()).toBe('preview');

    studio.$studioActiveTab.set('audit');
    expect(studio.$studioActiveTab.get()).toBe('audit');
    studio.$studioActiveTab.set('activity');
    expect(studio.$studioActiveTab.get()).toBe('activity');
  });
});
