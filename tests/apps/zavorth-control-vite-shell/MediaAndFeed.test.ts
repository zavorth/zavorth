import {
  clampScale,
  createZoomController,
  DEFAULT_ZOOM_BOUNDS,
  transformToCss,
  zoomTransformAt,
} from '../../../apps/zavorth-control-vite-shell/src/components/media/zoom-controller.port.js';
import { sanitizeDiagramSvg } from '../../../apps/zavorth-control-vite-shell/src/components/markdown/diagram-renderer.port.js';
import {
  computeTranscriptWindow,
  shouldTrimFeed,
} from '../../../apps/zavorth-control-vite-shell/src/components/chat/transcript-virtualizer.js';

describe('zoom math', () => {
  it('clamps scale to bounds', () => {
    expect(clampScale(99, DEFAULT_ZOOM_BOUNDS)).toBe(4);
    expect(clampScale(0.2, DEFAULT_ZOOM_BOUNDS)).toBe(1);
    expect(clampScale(Number.NaN, DEFAULT_ZOOM_BOUNDS)).toBe(1);
  });

  it('zooms anchored at the cursor point', () => {
    const next = zoomTransformAt({ scale: 1, translateX: 0, translateY: 0 }, 2, 100, 50);
    expect(next.scale).toBe(2);
    expect(next.translateX).toBe(-100);
    expect(next.translateY).toBe(-50);
  });

  it('controls state with notifications', () => {
    const controller = createZoomController();
    const seen: Array<number> = [];
    controller.subscribe((transform) => seen.push(transform.scale));
    controller.zoomAt(2, 0, 0);
    controller.panBy(10, 5);
    expect(controller.read()).toMatchObject({ scale: 2, translateX: 10, translateY: 5 });
    controller.reset();
    expect(controller.read().scale).toBe(1);
    expect(seen).toEqual([2, 2, 1]);
    expect(transformToCss(controller.read())).toContain('scale(1)');
  });
});

describe('sanitizeDiagramSvg', () => {
  it('strips scripts, handlers and javascript targets while keeping shapes', () => {
    const dirty = '<svg><script>alert(1)</script><g onclick="evil()" onload=\'x\'><rect width="5"/></g><a href="javascript:alert(1)">t</a></svg>';
    const clean = sanitizeDiagramSvg(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('onload');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('<rect');
  });
});

describe('transcript windowing', () => {
  it('computes visible windows with overscan', () => {
    const window = computeTranscriptWindow(480, 400, 48, 100, { overscan: 5 });
    expect(window.startIndex).toBe(5);
    expect(window.endIndex).toBeLessThanOrEqual(100);
    expect(window.total).toBe(100);
  });

  it('handles empty feeds', () => {
    expect(computeTranscriptWindow(0, 400, 48, 0)).toEqual({ startIndex: 0, endIndex: 0, total: 0 });
  });

  it('reports trimmable excess only', () => {
    expect(shouldTrimFeed(900, 800)).toBe(100);
    expect(shouldTrimFeed(100, 800)).toBe(0);
    expect(shouldTrimFeed(100, 0)).toBe(0);
  });
});
