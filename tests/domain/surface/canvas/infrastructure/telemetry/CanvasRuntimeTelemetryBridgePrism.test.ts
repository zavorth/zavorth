import { describe, expect, it } from '@jest/globals';
import {
  CanvasRuntimeTelemetryBridge,
  CANVAS_TELEMETRY_CHANNEL,
} from '../../../../../../src/domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import { GenerativeUIReliabilityService } from '../../../../../../src/domain/surface/application/services/GenerativeUIReliabilityService.js';

describe('CanvasRuntimeTelemetryBridge + GenerativeUIReliabilityService', () => {
  it('wires reliability service into telemetry bridge', () => {
    const reliability = new GenerativeUIReliabilityService();
    const bridge = new CanvasRuntimeTelemetryBridge(reliability);

    expect(bridge.getReliabilityService()).toBe(reliability);
  });

  it('records compile errors into reliability service when error envelope is ingested', () => {
    const reliability = new GenerativeUIReliabilityService();
    const bridge = new CanvasRuntimeTelemetryBridge(reliability);

    const envelope = {
      channel: CANVAS_TELEMETRY_CHANNEL,
      type: 'error',
      payload: {
        kind: 'compile',
        message: 'Unexpected token < at line 14',
        timestamp: Date.now(),
      },
    };

    const handled = bridge.handleMessage(envelope);
    expect(handled).toBe(true);

    const summary = reliability.getHealthSummary();
    expect(summary.failedRenders).toBe(1);
    expect(summary.failuresByType.ast_syntax).toBe(1);
  });

  it('records egress-blocked events into reliability service as csp_violation', () => {
    const reliability = new GenerativeUIReliabilityService();
    const bridge = new CanvasRuntimeTelemetryBridge(reliability);

    const legacyEgress = {
      type: 'zavorth.canvas.egress_blocked',
      sessionId: 'sess_99',
      url: 'https://malicious-tracker.com',
      reason: 'Egress blocked by CSP',
    };

    const handled = bridge.handleMessage(legacyEgress);
    expect(handled).toBe(true);

    const summary = reliability.getHealthSummary();
    expect(summary.failedRenders).toBe(1);
    expect(summary.failuresByType.csp_violation).toBe(1);
  });

  it('allows explicit recording of Prism errors via recordPrismError', () => {
    const reliability = new GenerativeUIReliabilityService();
    const bridge = new CanvasRuntimeTelemetryBridge(reliability);

    let receivedError: any = null;
    bridge.subscribe((entry) => {
      receivedError = entry;
    });

    bridge.recordPrismError('w_test_1', 'render_error', 'Failed to initialize WebGL context');

    expect(receivedError).not.toBeNull();
    expect(receivedError.message).toBe('Failed to initialize WebGL context');

    const summary = reliability.getHealthSummary();
    expect(summary.failedRenders).toBe(1);
    expect(summary.failuresByType.render_error).toBe(1);
  });
});
