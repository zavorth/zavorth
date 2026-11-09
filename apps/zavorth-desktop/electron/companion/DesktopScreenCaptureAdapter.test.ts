import { describe, expect, it, vi } from 'vitest';
import {
  DesktopScreenCaptureAdapter,
  type DesktopCapturerLike,
  type DesktopCapturerSourceLike,
  type NativeImageLike,
  type ScreenCaptureDeviceLike,
} from './DesktopScreenCaptureAdapter';

function createMockNativeImage(options: { empty?: boolean; size?: { width: number; height: number } } = {}): NativeImageLike {
  const dummyBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const dummyDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const size = options.size ?? { width: 1920, height: 1080 };

  const image: NativeImageLike = {
    toPNG: vi.fn(() => dummyBuffer),
    toDataURL: vi.fn(() => dummyDataUrl),
    getSize: vi.fn(() => size),
    resize: vi.fn(() => image),
    isEmpty: vi.fn(() => options.empty ?? false),
  };

  return image;
}

function createMockCapturer(sources: DesktopCapturerSourceLike[]): DesktopCapturerLike {
  return {
    getSources: vi.fn().mockResolvedValue(sources),
  };
}

function createMockScreenDevice(displayId = 1): ScreenCaptureDeviceLike {
  return {
    getCursorScreenPoint: vi.fn(() => ({ x: 500, y: 300 })),
    getDisplayNearestPoint: vi.fn(() => ({
      id: displayId,
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    })),
  };
}

describe('DesktopScreenCaptureAdapter', () => {
  it('captures the active display into an in-memory PNG buffer and thumbnail data URL', async () => {
    const mockImage = createMockNativeImage();
    const source: DesktopCapturerSourceLike = {
      id: 'screen:1:0',
      name: 'Primary Screen',
      thumbnail: mockImage,
      display_id: '1',
    };
    const capturer = createMockCapturer([source]);
    const screen = createMockScreenDevice(1);

    const adapter = new DesktopScreenCaptureAdapter({
      capturer,
      screen,
      thumbnailWidth: 320,
    });

    const result = await adapter.captureActiveDisplay();

    expect(result.width).toBe(1920);
    expect(result.height).toBe(1080);
    expect(result.buffer.length).toBe(8);
    expect(result.byteSize).toBe(8);
    expect(result.thumbnailDataUrl).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(mockImage.resize).toHaveBeenCalledWith({ width: 320, quality: 'better' });
  });

  it('selects source matching the display id when multiple monitors are present', async () => {
    const imageDisplay1 = createMockNativeImage();
    const imageDisplay2 = createMockNativeImage({ size: { width: 2560, height: 1440 } });

    const sources: DesktopCapturerSourceLike[] = [
      { id: 'screen:1:0', name: 'Display 1', thumbnail: imageDisplay1, display_id: '1' },
      { id: 'screen:2:0', name: 'Display 2', thumbnail: imageDisplay2, display_id: '2' },
    ];
    const capturer = createMockCapturer(sources);
    const screen = createMockScreenDevice(2); // Active cursor on display 2

    const adapter = new DesktopScreenCaptureAdapter({ capturer, screen });
    await adapter.captureActiveDisplay();

    expect(imageDisplay2.toPNG).toHaveBeenCalled();
    expect(imageDisplay1.toPNG).not.toHaveBeenCalled();
  });

  it('falls back to the first available source if display id does not match any source', async () => {
    const fallbackImage = createMockNativeImage();
    const sources: DesktopCapturerSourceLike[] = [
      { id: 'screen:99:0', name: 'Fallback Screen', thumbnail: fallbackImage, display_id: '99' },
    ];
    const capturer = createMockCapturer(sources);
    const screen = createMockScreenDevice(42); // Cursor on display 42

    const adapter = new DesktopScreenCaptureAdapter({ capturer, screen });
    const result = await adapter.captureActiveDisplay();

    expect(fallbackImage.toPNG).toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  it('throws descriptive error if capturer returns zero sources', async () => {
    const capturer = createMockCapturer([]);
    const screen = createMockScreenDevice(1);
    const log = vi.fn();

    const adapter = new DesktopScreenCaptureAdapter({ capturer, screen, log });

    await expect(adapter.captureActiveDisplay()).rejects.toThrow(
      'Failed to capture display source for display id: 1'
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('No screen sources returned by desktopCapturer')
    );
  });

  it('downscales 4K and ultra-wide displays to protect memory and IPC throughput', async () => {
    const mockImage = createMockNativeImage({ size: { width: 3840, height: 2160 } });
    const source: DesktopCapturerSourceLike = {
      id: 'screen:1:0',
      name: '4K Display',
      thumbnail: mockImage,
      display_id: '1',
    };
    const capturer: DesktopCapturerLike = {
      getSources: vi.fn().mockResolvedValue([source]),
    };
    const screen: ScreenCaptureDeviceLike = {
      getCursorScreenPoint: vi.fn(() => ({ x: 100, y: 100 })),
      getDisplayNearestPoint: vi.fn(() => ({
        id: 1,
        bounds: { x: 0, y: 0, width: 3840, height: 2160 },
        workArea: { x: 0, y: 0, width: 3840, height: 2100 },
      })),
    };

    const adapter = new DesktopScreenCaptureAdapter({ capturer, screen });
    await adapter.captureActiveDisplay();

    expect(capturer.getSources).toHaveBeenCalledWith({
      types: ['screen'],
      thumbnailSize: { width: 2560, height: 1440 },
    });
  });

  it('throws descriptive error if captured thumbnail is empty', async () => {
    const emptyImage = createMockNativeImage({ empty: true });
    const sources: DesktopCapturerSourceLike[] = [
      { id: 'screen:1:0', name: 'Empty Display', thumbnail: emptyImage, display_id: '1' },
    ];
    const capturer = createMockCapturer(sources);
    const screen = createMockScreenDevice(1);

    const adapter = new DesktopScreenCaptureAdapter({ capturer, screen });

    await expect(adapter.captureActiveDisplay()).rejects.toThrow(
      'Failed to capture display source for display id: 1'
    );
  });
});
