import { TelemetryRecorder } from '../../../../src/domain/ecosystem/selection/TelemetryRecorder.js';

describe('TelemetryRecorder (SelectionPlane P0)', () => {
  it('deterministic plane never explores, even with extreme epsilon', () => {
    const recorder = new TelemetryRecorder({ plane: 'deterministic', epsilon: 1, seed: 1 });
    const ids = ['a', 'b', 'c'];
    for (let i = 0; i < 50; i += 1) {
      expect(recorder.shouldExplore(ids)).toBeNull();
    }
  });

  it('adaptive plane with the same seed reproduces the same exploration sequence', () => {
    const first = new TelemetryRecorder({ plane: 'adaptive', epsilon: 1, seed: 123 });
    const second = new TelemetryRecorder({ plane: 'adaptive', epsilon: 1, seed: 123 });
    const ids = ['a', 'b', 'c', 'd'];
    const firstPicks: (string | null)[] = [];
    const secondPicks: (string | null)[] = [];
    for (let i = 0; i < 20; i += 1) {
      firstPicks.push(first.shouldExplore(ids));
      secondPicks.push(second.shouldExplore(ids));
    }
    expect(firstPicks).toEqual(secondPicks);
    expect(firstPicks.every((pick) => pick !== null && ids.includes(pick))).toBe(true);
  });

  it('adaptive plane with epsilon 0 never explores', () => {
    const recorder = new TelemetryRecorder({ plane: 'adaptive', epsilon: 0, seed: 7 });
    expect(recorder.shouldExplore(['a', 'b'])).toBeNull();
  });

  it('returns null on empty candidate lists', () => {
    const recorder = new TelemetryRecorder({ plane: 'adaptive', epsilon: 1, seed: 7 });
    expect(recorder.shouldExplore([])).toBeNull();
  });

  it('aggregates samples per candidate', () => {
    const recorder = new TelemetryRecorder({ plane: 'adaptive' });
    recorder.record({ capabilityId: 'a', success: true, latencyMs: 10 });
    recorder.record({ capabilityId: 'a', success: true, latencyMs: 20 });
    recorder.record({ capabilityId: 'a', success: false, latencyMs: 30 });
    const telemetry = recorder.getTelemetry('a');
    expect(telemetry.attempts).toBe(3);
    expect(telemetry.successes).toBe(2);
    expect(telemetry.failures).toBe(1);
    expect(telemetry.successRate).toBeCloseTo(2 / 3, 5);
    expect(telemetry.averageLatencyMs).toBe(20);
  });

  it('topCandidate ranks by success rate, then latency, then id (deterministic ties)', () => {
    const recorder = new TelemetryRecorder({ plane: 'adaptive' });
    recorder.record({ capabilityId: 'slow-perfect', success: true, latencyMs: 100 });
    recorder.record({ capabilityId: 'fast-perfect', success: true, latencyMs: 10 });
    recorder.record({ capabilityId: 'flaky', success: true, latencyMs: 1 });
    recorder.record({ capabilityId: 'flaky', success: false, latencyMs: 1 });
    expect(recorder.topCandidate(['slow-perfect', 'fast-perfect', 'flaky'])).toBe('fast-perfect');
    expect(recorder.topCandidate(['flaky', 'unseen'])).toBe('flaky');
    expect(recorder.topCandidate(['unseen'])).toBeNull();
    expect(recorder.topCandidate([])).toBeNull();
  });
});
