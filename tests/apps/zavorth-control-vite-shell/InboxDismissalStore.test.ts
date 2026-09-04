import { createMemoryStoragePort } from '../../../apps/zavorth-control-vite-shell/src/shell/ports.js';
import { InboxDismissalStore } from '../../../apps/zavorth-control-vite-shell/src/components/inbox/inbox-dismissals.js';

describe('InboxDismissalStore', () => {
  it('dismisses and persists across instances', () => {
    const storage = createMemoryStoragePort();
    const first = new InboxDismissalStore(storage);
    first.load();
    first.dismiss('approval:1', 1000);
    expect(first.isDismissed('approval:1')).toBe(true);

    const second = new InboxDismissalStore(storage);
    second.load();
    expect(second.isDismissed('approval:1')).toBe(true);
  });

  it('reconciles stale dismissals', () => {
    const storage = createMemoryStoragePort();
    const store = new InboxDismissalStore(storage);
    store.dismiss('approval:gone', 1000);
    store.reconcile(new Set(['approval:live']));
    expect(store.isDismissed('approval:gone')).toBe(false);
    expect(store.isDismissed('approval:live')).toBe(false);
  });

  it('ignores corrupt payloads', () => {
    const storage = createMemoryStoragePort();
    storage.save('zv.notification-inbox.dismissals.v1', '{broken');
    const store = new InboxDismissalStore(storage);
    expect(() => store.load()).not.toThrow();
    expect(store.snapshot()).toEqual([]);
  });
});
