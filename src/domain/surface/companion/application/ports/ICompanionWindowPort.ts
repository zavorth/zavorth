import { ScreenCoordinates, Dimension } from '../../domain/value-objects/ScreenCoordinates.js';

export interface ICompanionWindowPort {
  showAtCoordinates(coordinates: ScreenCoordinates): Promise<void>;
  hide(): Promise<void>;
  setSize(dimension: Dimension): Promise<void>;
  isVisible(): boolean;
}
