import type {
  Dimension,
  ScreenCoordinates,
} from '../../../../src/domain/surface/companion/domain/value-objects/ScreenCoordinates.js';
import type { ICompanionWindowPort } from '../../../../src/domain/surface/companion/application/ports/ICompanionWindowPort.js';
import type { CompanionWindowController } from './companion-window.js';

/**
 * Electron adapter for the companion window port (DDD Infrastructure layer).
 */
export class ElectronCompanionWindowAdapter implements ICompanionWindowPort {
  constructor(private readonly controller: CompanionWindowController) {}

  public async showAtCoordinates(coordinates: ScreenCoordinates): Promise<void> {
    this.controller.showAtCoordinates(coordinates.x, coordinates.y);
  }

  public async hide(): Promise<void> {
    this.controller.hide();
  }

  public async setSize(dimension: Dimension): Promise<void> {
    this.controller.setSize({
      width: dimension.width,
      height: dimension.height,
    });
  }

  public isVisible(): boolean {
    return this.controller.isVisible();
  }
}
