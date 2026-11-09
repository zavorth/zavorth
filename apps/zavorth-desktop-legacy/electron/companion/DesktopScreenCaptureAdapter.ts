import { desktopCapturer, screen as electronScreen } from 'electron';
import type {
  ICompanionScreenCapturePort,
  ScreenCaptureResult,
} from './companion-ports.js';

export interface NativeImageLike {
  toPNG(): Buffer;
  toDataURL(): string;
  getSize(): { width: number; height: number };
  resize(options: { width?: number; height?: number; quality?: 'good' | 'better' | 'best' }): NativeImageLike;
  isEmpty(): boolean;
}

export interface DesktopCapturerSourceLike {
  readonly id: string;
  readonly name: string;
  readonly thumbnail: NativeImageLike;
  readonly display_id: string;
}

export interface DesktopCapturerLike {
  getSources(options: {
    types: Array<'screen' | 'window'>;
    thumbnailSize?: { width: number; height: number };
    fetchWindowIcons?: boolean;
  }): Promise<DesktopCapturerSourceLike[]>;
}

export interface DisplayInfoLike {
  readonly id: number | string;
  readonly bounds: { x: number; y: number; width: number; height: number };
  readonly workArea: { x: number; y: number; width: number; height: number };
}

export interface ScreenCaptureDeviceLike {
  getCursorScreenPoint(): { x: number; y: number };
  getDisplayNearestPoint(point: { x: number; y: number }): DisplayInfoLike;
}

export interface DesktopScreenCaptureAdapterDeps {
  readonly capturer?: DesktopCapturerLike;
  readonly screen?: ScreenCaptureDeviceLike;
  readonly thumbnailWidth?: number;
  readonly log?: (message: string) => void;
}

const DEFAULT_THUMBNAIL_WIDTH = 320;

/**
 * Captures display content into memory using Electron desktopCapturer.
 */
export class DesktopScreenCaptureAdapter implements ICompanionScreenCapturePort {
  private readonly capturer: DesktopCapturerLike;
  private readonly screenDevice: ScreenCaptureDeviceLike;
  private readonly thumbnailWidth: number;
  private readonly log?: (message: string) => void;

  constructor(deps: DesktopScreenCaptureAdapterDeps = {}) {
    this.capturer = deps.capturer ?? desktopCapturer;
    this.screenDevice = deps.screen ?? electronScreen;
    this.thumbnailWidth = deps.thumbnailWidth ?? DEFAULT_THUMBNAIL_WIDTH;
    this.log = deps.log;
  }

  public async captureActiveDisplay(): Promise<ScreenCaptureResult> {
    const display = this.resolveActiveDisplay();
    const source = await this.queryDisplaySource(display);

    if (!source || source.thumbnail.isEmpty()) {
      throw new Error(`Failed to capture display source for display id: ${display.id}`);
    }

    const pngBuffer = source.thumbnail.toPNG();
    const thumbnailDataUrl = this.generateThumbnail(source.thumbnail);

    return {
      buffer: pngBuffer,
      thumbnailDataUrl,
      byteSize: pngBuffer.length,
      width: display.bounds.width,
      height: display.bounds.height,
    };
  }

  private resolveActiveDisplay(): DisplayInfoLike {
    const cursor = this.screenDevice.getCursorScreenPoint();
    return this.screenDevice.getDisplayNearestPoint(cursor);
  }

  private computeCaptureDimensions(bounds: { width: number; height: number }): { width: number; height: number } {
    const MAX_DIMENSION = 2560;
    if (bounds.width <= MAX_DIMENSION && bounds.height <= MAX_DIMENSION) {
      return { width: bounds.width, height: bounds.height };
    }
    const ratio = bounds.width / bounds.height;
    if (bounds.width > bounds.height) {
      return { width: MAX_DIMENSION, height: Math.max(1, Math.round(MAX_DIMENSION / ratio)) };
    }
    return { width: Math.max(1, Math.round(MAX_DIMENSION * ratio)), height: MAX_DIMENSION };
  }

  private async queryDisplaySource(display: DisplayInfoLike): Promise<DesktopCapturerSourceLike | undefined> {
    try {
      const captureDim = this.computeCaptureDimensions(display.bounds);
      const sources = await this.capturer.getSources({
        types: ['screen'],
        thumbnailSize: captureDim,
      });

      if (sources.length === 0) {
        this.log?.('No screen sources returned by desktopCapturer (possible Wayland portal restriction or display sleeping)');
        return undefined;
      }

      const matched = sources.find((s) => s.display_id === String(display.id));
      return matched ?? sources[0];
    } catch (err) {
      this.log?.(`Desktop capturer query failed: ${err instanceof Error ? err.message : String(err)}`);
      return undefined;
    }
  }

  private generateThumbnail(fullImage: NativeImageLike): string {
    const resized = fullImage.resize({
      width: this.thumbnailWidth,
      quality: 'better',
    });
    return resized.toDataURL();
  }
}
