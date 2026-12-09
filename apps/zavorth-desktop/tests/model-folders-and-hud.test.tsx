import { describe, expect, it, vi } from 'vitest';
import {
  addFolderToList,
  addModelToFolderList,
  groupConnectedModelsByProvider,
  removeModelFromFolderList,
} from '../src/presentation/zones/settings/panels/ModelFoldersSection';
import { drainNextQueuedPrompt } from '../src/core/composer/backgroundQueueDrain';
import {
  hudClickThroughStore,
  toggleHudClickThrough,
} from '../src/core/surfaces/FloatingSurfaceBus';

describe('Wave 8 — Model Folders, Background Queue Drain & HUD Click-Through', () => {
  it('creates model folders, adds models without duplicates, and removes models cleanly', () => {
    let folders = addFolderToList([], 'Coding');
    folders = addFolderToList(folders, 'coding'); // case-insensitive dedup
    expect(folders).toHaveLength(1);

    const folderId = folders[0]!.id;
    folders = addModelToFolderList(folders, folderId, 'deepseek-chat');
    folders = addModelToFolderList(folders, folderId, 'deepseek-chat');
    expect(folders[0]?.modelIds).toEqual(['deepseek-chat']);

    folders = removeModelFromFolderList(folders, folderId, 'deepseek-chat');
    expect(folders[0]?.modelIds).toEqual([]);
  });

  it('drains queued prompts sequentially when active session is idle', async () => {
    const dequeue = vi.fn();
    const dispatch = vi.fn();

    const skippedBusy = await drainNextQueuedPrompt({
      activeSessionId: 's1',
      isBusy: true,
      queue: [{ id: 'q1', sessionId: 's1', text: 'Next task' }],
      dequeue,
      dispatch,
    });
    expect(skippedBusy).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();

    const drained = await drainNextQueuedPrompt({
      activeSessionId: 's1',
      isBusy: false,
      queue: [
        { id: 'q0', sessionId: 'other', text: 'Other session' },
        { id: 'q1', sessionId: 's1', text: 'Run tests' },
      ],
      dequeue,
      dispatch,
    });
    expect(drained?.id).toBe('q1');
    expect(dequeue).toHaveBeenCalledWith('q1');
    expect(dispatch).toHaveBeenCalledWith({ id: 'q1', sessionId: 's1', text: 'Run tests' });
  });

  it('toggles HUD click-through state cleanly', () => {
    hudClickThroughStore.set(false);
    expect(toggleHudClickThrough()).toBe(true);
    expect(hudClickThroughStore.get()).toBe(true);
    expect(toggleHudClickThrough()).toBe(false);
  });

  it('groups connected provider models cleanly for visual folder selection', () => {
    const groups = groupConnectedModelsByProvider(
      [
        { id: 'auto', name: 'Auto', provider: 'System', providerId: 'system' },
        { id: 'm1', name: 'Model One', provider: 'Alpha', providerId: 'alpha' },
        { id: 'm2', name: 'Model Two', provider: 'Beta', providerId: 'beta' },
      ],
      new Set(['alpha']),
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]?.providerId).toBe('alpha');
    expect(groups[0]?.models.map((m) => m.id)).toEqual(['m1']);
  });
});
