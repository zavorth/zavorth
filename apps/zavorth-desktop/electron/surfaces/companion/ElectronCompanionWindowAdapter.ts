import type {
  Dimension,
  ICompanionWindowPort,
  ScreenCoordinates,
} from './companion-ports.js';
import type { CompanionWindowController } from './companion-window.js';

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
