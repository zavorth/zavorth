import { describe, expect, it } from '@jest/globals';
import {
  CANVAS_LIVE_DATA_CHANNEL,
  CanvasLiveDataUpdateSchema,
  createCanvasLiveBridgeScript,
} from '../../../../src/domain/surface/canvas/infrastructure/live/CanvasLiveDataBridge.js';

describe('CanvasLiveDataBridge', () => {
  it('declares a unique channel that does not clash with telemetry', () => {
    expect(CANVAS_LIVE_DATA_CHANNEL).toBe('zavorth.canvas.data');
    expect(CANVAS_LIVE_DATA_CHANNEL).not.toBe('zavorth.canvas.telemetry');
  });

  it('validates a well-formed update envelope', () => {
    const parsed = CanvasLiveDataUpdateSchema.parse({
      channel: CANVAS_LIVE_DATA_CHANNEL,
      type: 'update',
      target: 'live-price',
      payload: { value: 42.5 },
      timestamp: Date.now(),
    });
    expect(parsed.target).toBe('live-price');
    expect(parsed.payload).toEqual({ value: 42.5 });
  });

  it('rejects envelopes on the wrong channel', () => {
    expect(() =>
      CanvasLiveDataUpdateSchema.parse({
        channel: 'zavorth.canvas.telemetry',
        type: 'update',
        target: 'x',
        payload: null,
        timestamp: Date.now(),
      }),
    ).toThrow();
  });

  it('rejects envelopes without a target', () => {
    expect(() =>
      CanvasLiveDataUpdateSchema.parse({
        channel: CANVAS_LIVE_DATA_CHANNEL,
        type: 'update',
        target: '',
        payload: null,
        timestamp: Date.now(),
      }),
    ).toThrow();
  });

  it('produces an in-frame script that listens on the declared channel', () => {
    const script = createCanvasLiveBridgeScript();
    expect(script).toContain('zavorth.canvas.data');
    expect(script).toContain('addEventListener');
    expect(script).toContain('data-zv-id');
    expect(script).toContain('__zavorthLive');
    expect(script).toContain('<script>');
    expect(script).toContain('</script>');
  });
});
