export interface ScreenCaptureResult {
  readonly buffer: Buffer;
  readonly thumbnailDataUrl?: string;
  readonly byteSize: number;
  readonly width: number;
  readonly height: number;
}

export interface ICompanionScreenCapturePort {
  captureActiveDisplay(): Promise<ScreenCaptureResult>;
}

export interface ScreenBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Dimension {
  readonly width: number;
  readonly height: number;
}

export class ScreenCoordinates {
  public readonly x: number;
  public readonly y: number;

  constructor(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(`Screen coordinates must be finite numbers. Received x=${x}, y=${y}`);
    }
    this.x = Math.round(x);
    this.y = Math.round(y);
    Object.freeze(this);
  }

  public static create(x: number, y: number): ScreenCoordinates {
    return new ScreenCoordinates(x, y);
  }

  public equals(other: ScreenCoordinates): boolean {
    return this.x === other.x && this.y === other.y;
  }

  public offset(deltaX: number, deltaY: number): ScreenCoordinates {
    return new ScreenCoordinates(this.x + deltaX, this.y + deltaY);
  }

  public clampWithinBounds(surfaceSize: Dimension, containerBounds: ScreenBounds): ScreenCoordinates {
    const maxX = containerBounds.x + containerBounds.width - surfaceSize.width;
    const maxY = containerBounds.y + containerBounds.height - surfaceSize.height;

    const clampedX = Math.max(containerBounds.x, Math.min(this.x, maxX));
    const clampedY = Math.max(containerBounds.y, Math.min(this.y, maxY));

    return new ScreenCoordinates(clampedX, clampedY);
  }
}

export interface ICompanionWindowPort {
  showAtCoordinates(coordinates: ScreenCoordinates): Promise<void>;
  hide(): Promise<void>;
  setSize(dimension: Dimension): Promise<void>;
  isVisible(): boolean;
}
