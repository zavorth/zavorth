import { createMemoryStoragePort } from '../../../apps/zavorth-control-vite-shell/src/shell/ports.js';
import { DockLayoutController } from '../../../apps/zavorth-control-vite-shell/src/components/dock/dock-layout-controller.js';
import { DockLayoutStore } from '../../../apps/zavorth-control-vite-shell/src/components/dock/dock-layout-store.js';

function setup() {
  const calls: Array<{ bottom: number; right: number } | 'clear'> = [];
  const store = new DockLayoutStore(
    createMemoryStoragePort(),
    { innerWidth: () => 1600, innerHeight: () => 900 },
  );
  const controller = new DockLayoutController(store, {
    setBottomPx: (px: number): void => { calls.push({ bottom: px, right: -1 }); },
    setRightPx: (px: number): void => {
      const last = calls[calls.length - 1];
      if (last && last !== 'clear') last.right = px;
      else calls.push({ bottom: -1, right: px });
    },
    clear: (): void => { calls.push('clear'); },
  });
  return { store, controller, calls };
}

describe('DockLayoutStore', () => {
  it('persists open, placement and clamped size', () => {
    const { store } = setup();
    store.setPlacement('telemetry', 'right');
    store.setSizePx('telemetry', 99999);
    const panel = store.read().panels['telemetry'];
    expect(panel.placement).toBe('right');
    expect(panel.sizePx).toBeLessThanOrEqual(Math.floor(1600 * 0.8));
  });

  it('reloads persisted state in a new instance', () => {
    const storage = createMemoryStoragePort();
    const viewport = { innerWidth: () => 1600, innerHeight: () => 900 };
    new DockLayoutStore(storage, viewport).setOpen('terminal', true);
    const reloaded = new DockLayoutStore(storage, viewport).load();
    expect(reloaded.panels['terminal'].open).toBe(true);
  });

  it('ignores corrupt payloads', () => {
    const storage = createMemoryStoragePort();
    storage.save('zv.dock-layout.v1', '{broken');
    const store = new DockLayoutStore(storage, { innerWidth: () => 800, innerHeight: () => 600 });
    expect(() => store.load()).not.toThrow();
  });
});

describe('DockLayoutController', () => {
  it('reserves the largest open edge panel', () => {
    const { store, controller, calls } = setup();
    store.setPlacement('telemetry', 'right');
    store.setSizePx('telemetry', 300);
    store.setOpen('telemetry', true);
    controller.syncReservation();
    expect(calls[calls.length - 1]).toEqual({ bottom: 0, right: 300 });
  });

  it('suppresses and restores around takeovers', () => {
    const { store, controller, calls } = setup();
    store.setPlacement('telemetry', 'right');
    store.setSizePx('telemetry', 300);
    store.setOpen('telemetry', true);
    controller.beginTakeover();
    expect(calls).toContain('clear');
    const restored = controller.endTakeover();
    expect(restored.suppressed).toBe(false);
    expect(restored.panels['telemetry'].open).toBe(true);
    expect(calls[calls.length - 1]).toEqual({ bottom: 0, right: 300 });
  });
});
