import { describe, expect, it, vi } from 'vitest';
import { ScreenCoordinates } from '../../../../src/domain/surface/companion/domain/value-objects/ScreenCoordinates.js';
import { ElectronCompanionWindowAdapter } from './ElectronCompanionWindowAdapter';
import type { CompanionWindowController } from './companion-window';

function createMockController() {
  return {
    showNearCursor: vi.fn(),
    showAtCoordinates: vi.fn(),
    hide: vi.fn(),
    toggle: vi.fn(),
    setSize: vi.fn(),
    getBounds: vi.fn(() => ({ x: 100, y: 100, width: 680, height: 84 })),
    isVisible: vi.fn(() => true),
    destroy: vi.fn(),
    getWindow: vi.fn(),
    sendEvent: vi.fn(),
  } as unknown as CompanionWindowController;
}

describe('ElectronCompanionWindowAdapter', () => {
  it('delegates showAtCoordinates to controller', async () => {
    const controller = createMockController();
    const adapter = new ElectronCompanionWindowAdapter(controller);
    const coords = ScreenCoordinates.create(450, 200);

    await adapter.showAtCoordinates(coords);

    expect(controller.showAtCoordinates).toHaveBeenCalledWith(450, 200);
  });

  it('delegates hide to controller', async () => {
    const controller = createMockController();
    const adapter = new ElectronCompanionWindowAdapter(controller);

    await adapter.hide();

    expect(controller.hide).toHaveBeenCalled();
  });

  it('delegates setSize to controller', async () => {
    const controller = createMockController();
    const adapter = new ElectronCompanionWindowAdapter(controller);

    await adapter.setSize({ width: 680, height: 520 });

    expect(controller.setSize).toHaveBeenCalledWith({ width: 680, height: 520 });
  });

  it('delegates isVisible to controller', () => {
    const controller = createMockController();
    const adapter = new ElectronCompanionWindowAdapter(controller);

    const visible = adapter.isVisible();

    expect(visible).toBe(true);
    expect(controller.isVisible).toHaveBeenCalled();
  });
});
