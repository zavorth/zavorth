/**
 * CanvasRuntimeTelemetryBridge tests — L1 telemetry bridge: envelope
 * validation and dispatch, malformed-payload rejection (state untouched),
 * legacy egress-blocked mapping (exact CanvasEgressGuardService producer
 * shape), drop-oldest ring buffering, subscribe/unsubscribe lifecycle,
 * host attach/detach and the in-frame agent script contract.
 */

import { describe, expect, it } from '@jest/globals';
import {
  CANVAS_TELEMETRY_BUFFER_CAP,
  CANVAS_TELEMETRY_CHANNEL,
  CanvasRuntimeTelemetryBridge,
  createCanvasRuntimeBridgeScript,
} from '../../../../../src/domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import type {
  CanvasConsoleEntry,
  CanvasRuntimeTelemetryEntry,
  CanvasRuntimeError,
  CanvasTelemetryEventTargetLike,
} from '../../../../../src/domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';

function consoleEnvelope(message: string, level: CanvasConsoleEntry['level'] = 'log'): unknown {
  return {
    channel: CANVAS_TELEMETRY_CHANNEL,
    type: 'console',
    payload: { level, message, timestamp: 1 },
  };
}

function errorEnvelope(payload: Partial<CanvasRuntimeError> & { kind: CanvasRuntimeError['kind'] }): unknown {
  return {
    channel: CANVAS_TELEMETRY_CHANNEL,
    type: 'error',
    payload: { message: 'failure', timestamp: 1, ...payload },
  };
}

/** Manually-built window-like fake (node environment has no DOM). */
class FakeMessageTarget implements CanvasTelemetryEventTargetLike {
  private readonly listeners = new Set<(event: { data: unknown }) => void>();

  public addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void {
    if (type === 'message') {
      this.listeners.add(listener);
    }
  }

  public removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void {
    if (type === 'message') {
      this.listeners.delete(listener);
    }
  }

  public dispatch(data: unknown): void {
    for (const listener of [...this.listeners]) {
      listener({ data });
    }
  }

  public get size(): number {
    return this.listeners.size;
  }
}

describe('CanvasRuntimeTelemetryBridge — envelope ingestion', () => {
  it('parses, dispatches and buffers a valid console envelope', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    const received: CanvasRuntimeTelemetryEntry[] = [];
    bridge.subscribe((entry) => received.push(entry));

    const accepted = bridge.handleMessage(
      consoleEnvelope('cache miss for user profile', 'warn'),
    );

    expect(accepted).toBe(true);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      level: 'warn',
      message: 'cache miss for user profile',
      timestamp: 1,
    });
    expect(bridge.getEntries()).toHaveLength(1);
    // Console entries never become the active error.
    expect(bridge.getActiveError()).toBeNull();
  });

  it('ingests runtime error envelopes and marks them active', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    const accepted = bridge.handleMessage(
      errorEnvelope({
        kind: 'runtime',
        message: 'cannot read properties of undefined',
        stack: 'TypeError: cannot read properties of undefined\n    at render (canvas.js:1:1)',
        source: 'canvas.js',
        line: 1,
        column: 1,
      }),
    );

    expect(accepted).toBe(true);
    const active = bridge.getActiveError();
    expect(active?.kind).toBe('runtime');
    expect(active?.message).toBe('cannot read properties of undefined');
    expect(active?.stack).toContain('TypeError');
    expect(bridge.getEntries()).toHaveLength(1);
  });

  it('rejects malformed payloads without touching state', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    const received: CanvasRuntimeTelemetryEntry[] = [];
    bridge.subscribe((entry) => received.push(entry));

    const malformed: unknown[] = [
      'not-an-object',
      null,
      42,
      [],
      { channel: 'zavorth.other.channel', type: 'console', payload: { level: 'log', message: 'x', timestamp: 1 } },
      { channel: CANVAS_TELEMETRY_CHANNEL, type: 'console', payload: { level: 'verbose', message: 'x', timestamp: 1 } },
      { channel: CANVAS_TELEMETRY_CHANNEL, type: 'diagnostic', payload: { level: 'log', message: 'x', timestamp: 1 } },
      // Envelope type must agree with the payload family.
      { channel: CANVAS_TELEMETRY_CHANNEL, type: 'console', payload: { kind: 'runtime', message: 'x', timestamp: 1 } },
      { channel: CANVAS_TELEMETRY_CHANNEL, type: 'error', payload: { level: 'log', message: 'x', timestamp: 1 } },
      // Legacy shape with missing fields is not the producer contract.
      { type: 'zavorth.canvas.egress_blocked', url: 'https://example.com' },
    ];

    for (const payload of malformed) {
      expect(bridge.handleMessage(payload)).toBe(false);
    }

    expect(bridge.getEntries()).toHaveLength(0);
    expect(received).toHaveLength(0);
    expect(bridge.getActiveError()).toBeNull();
  });
});

describe('CanvasRuntimeTelemetryBridge — legacy egress mapping', () => {
  it('maps the exact CanvasEgressGuardService producer message to a kind "egress" active error', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    const received: CanvasRuntimeTelemetryEntry[] = [];
    bridge.subscribe((entry) => received.push(entry));

    // EXACT shape emitted by CanvasEgressGuardService.guardScript:
    // window.parent?.postMessage({ type: 'zavorth.canvas.egress_blocked',
    //   sessionId: canvasMeta.sessionId, url, reason }, '*');
    const legacyProducerMessage = {
      type: 'zavorth.canvas.egress_blocked',
      sessionId: 'session-77',
      url: 'https://example.com/telemetry',
      reason: 'External fetch blocked by Z-Canvas.',
    };

    const accepted = bridge.handleMessage(legacyProducerMessage);

    expect(accepted).toBe(true);
    const active = bridge.getActiveError();
    expect(active).not.toBeNull();
    expect(active?.kind).toBe('egress');
    expect(active?.message).toBe('External fetch blocked by Z-Canvas.');
    expect(active?.targetUrl).toBe('https://example.com/telemetry');
    expect(typeof active?.timestamp).toBe('number');
    // The mapped error is also buffered and dispatched.
    expect(bridge.getEntries()).toHaveLength(1);
    expect(received).toHaveLength(1);
    const dispatched = received[0];
    if (!dispatched || !('kind' in dispatched)) {
      throw new Error('expected a runtime error entry');
    }
    expect(dispatched.kind).toBe('egress');
  });
});

describe('CanvasRuntimeTelemetryBridge — ring buffer', () => {
  it('drops the oldest entries beyond the cap', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    for (let index = 0; index < CANVAS_TELEMETRY_BUFFER_CAP + 5; index += 1) {
      const accepted = bridge.handleMessage(
        consoleEnvelope(`entry-${String(index).padStart(3, '0')}`),
      );
      expect(accepted).toBe(true);
    }

    const entries = bridge.getEntries();
    expect(entries).toHaveLength(CANVAS_TELEMETRY_BUFFER_CAP);
    const first = entries[0];
    if (!first || !('level' in first)) {
      throw new Error('expected a console entry');
    }
    expect(first.message).toBe('entry-005');
    const last = entries[entries.length - 1];
    if (!last || !('level' in last)) {
      throw new Error('expected a console entry');
    }
    expect(last.message).toBe(`entry-${String(CANVAS_TELEMETRY_BUFFER_CAP + 4).padStart(3, '0')}`);

    const serialized = JSON.stringify(bridge.getEntries());
    expect(serialized).toContain('entry-005');
    expect(serialized).not.toContain('entry-004');
  });

  it('clear() empties the buffered history without touching the active error', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    bridge.handleMessage(consoleEnvelope('buffered'));
    bridge.handleMessage(errorEnvelope({ kind: 'runtime', message: 'boom' }));

    bridge.clear();

    expect(bridge.getEntries()).toHaveLength(0);
    expect(bridge.getActiveError()?.message).toBe('boom');
  });
});

describe('CanvasRuntimeTelemetryBridge — subscriptions', () => {
  it('stops delivering entries after unsubscribe while buffering continues', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    const received: CanvasRuntimeTelemetryEntry[] = [];
    const unsubscribe = bridge.subscribe((entry) => received.push(entry));

    bridge.handleMessage(consoleEnvelope('first'));
    expect(received).toHaveLength(1);

    unsubscribe();
    bridge.handleMessage(consoleEnvelope('second'));
    expect(received).toHaveLength(1);
    // Unsubscribed listeners must not block ingestion.
    expect(bridge.getEntries()).toHaveLength(2);
  });

  it('survives a throwing listener', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    const received: CanvasRuntimeTelemetryEntry[] = [];
    bridge.subscribe(() => {
      throw new Error('host listener exploded');
    });
    bridge.subscribe((entry) => received.push(entry));

    expect(bridge.handleMessage(consoleEnvelope('resilient'))).toBe(true);
    expect(received).toHaveLength(1);
  });
});

describe('CanvasRuntimeTelemetryBridge — active error management', () => {
  it('supports explicit set/clear of the active error', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    const manual: CanvasRuntimeError = {
      kind: 'compile',
      message: 'manual override',
      timestamp: 99,
    };

    bridge.setActiveError(manual);
    expect(bridge.getActiveError()).toBe(manual);

    bridge.clearActiveError();
    expect(bridge.getActiveError()).toBeNull();
  });
});

describe('CanvasRuntimeTelemetryBridge — host attachment', () => {
  it('routes message events through attach() and stops after detach()', () => {
    const bridge = new CanvasRuntimeTelemetryBridge();
    const target = new FakeMessageTarget();

    bridge.attach(target);
    expect(target.size).toBe(1);

    target.dispatch(consoleEnvelope('via attach'));
    expect(bridge.getEntries()).toHaveLength(1);

    bridge.detach();
    expect(target.size).toBe(0);

    target.dispatch(consoleEnvelope('after detach'));
    expect(bridge.getEntries()).toHaveLength(1);

    // Re-attaching must not duplicate listeners.
    bridge.attach(target);
    bridge.attach(target);
    expect(target.size).toBe(1);
  });
});

describe('createCanvasRuntimeBridgeScript — in-frame agent', () => {
  it('returns a self-contained script forwarding console and errors via postMessage', () => {
    const script = createCanvasRuntimeBridgeScript();

    expect(typeof script).toBe('string');
    expect(script.length).toBeGreaterThan(0);
    // Runtime error handlers are installed.
    expect(script).toContain('onerror');
    expect(script).toContain('onunhandledrejection');
    // Entries are forwarded to the parent through the canonical channel.
    expect(script).toContain('postMessage');
    expect(script).toContain(CANVAS_TELEMETRY_CHANNEL);
    // Console surface is patched and the loop-guard flag exists.
    expect(script).toContain('console');
    expect(script).toContain('forwarding');
  });
});
