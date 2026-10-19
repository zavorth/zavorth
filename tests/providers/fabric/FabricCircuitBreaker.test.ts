import { FabricCircuitBreaker } from '../../../src/domain/providers/infrastructure/fabric/FabricCircuitBreaker.js';
import { FabricResilienceTelemetry } from '../../../src/domain/providers/infrastructure/fabric/FabricResilienceTelemetry.js';

const transientError = () => new Error('ECONNRESET while calling provider');
const permanentError = () => new Error('invalid_request: tool schema mismatch');

describe('FabricCircuitBreaker', () => {
  let now: number;

  const build = (options: { failureThreshold?: number; openMs?: number; halfOpenTrials?: number } = {}) => {
    now = 1_000;
    const telemetry = new FabricResilienceTelemetry({ now: () => now });
    const breaker = new FabricCircuitBreaker({
      failureThreshold: options.failureThreshold ?? 3,
      openMs: options.openMs ?? 60_000,
      halfOpenTrials: options.halfOpenTrials ?? 1,
      now: () => now,
      telemetry,
    });
    return { breaker, telemetry };
  };

  const openCircuit = (
    breaker: FabricCircuitBreaker,
    providerId = 'acme',
    adapterId = 'tts',
  ) => {
    for (let i = 0; i < 3; i += 1) {
      breaker.recordFailure(providerId, adapterId, transientError());
    }
  };

  it('stays CLOSED while failures stay below the threshold', () => {
    const { breaker } = build();
    breaker.recordFailure('acme', 'tts', transientError());
    breaker.recordFailure('acme', 'tts', transientError());

    expect(breaker.canAttempt('acme', 'tts')).toBe(true);
    expect(breaker.snapshot('acme', 'tts')).toMatchObject({
      state: 'CLOSED',
      consecutiveFailures: 2,
    });
  });

  it('opens after consecutive transient failures and rejects attempts immediately', () => {
    const { breaker, telemetry } = build();
    openCircuit(breaker);

    expect(breaker.snapshot('acme', 'tts')?.state).toBe('OPEN');
    expect(breaker.canAttempt('acme', 'tts')).toBe(false);
    expect(breaker.acquire('acme', 'tts')).toBe(false);

    const transitions = telemetry.recent().filter((event) => event.type === 'circuit.transition');
    expect(transitions).toHaveLength(1);
    expect(transitions[0]).toMatchObject({
      key: 'acme::tts',
      from: 'CLOSED',
      to: 'OPEN',
      reason: 'threshold_reached',
      consecutiveFailures: 3,
    });
  });

  it('ignores non-transient failures (schema and validation errors)', () => {
    const { breaker, telemetry } = build();
    for (let i = 0; i < 5; i += 1) {
      breaker.recordFailure('acme', 'tts', permanentError());
    }

    expect(breaker.canAttempt('acme', 'tts')).toBe(true);
    expect(telemetry.count('circuit.transition')).toBe(0);
  });

  it('resets the consecutive streak on success', () => {
    const { breaker } = build();
    breaker.recordFailure('acme', 'tts', transientError());
    breaker.recordFailure('acme', 'tts', transientError());
    breaker.recordSuccess('acme', 'tts');
    breaker.recordFailure('acme', 'tts', transientError());

    expect(breaker.canAttempt('acme', 'tts')).toBe(true);
    expect(breaker.snapshot('acme', 'tts')?.consecutiveFailures).toBe(1);
  });

  it('moves OPEN to HALF_OPEN after the window and consumes probe tokens', () => {
    const { breaker, telemetry } = build();
    openCircuit(breaker);

    now += 60_000;
    expect(breaker.canAttempt('acme', 'tts')).toBe(true);
    expect(breaker.snapshot('acme', 'tts')?.state).toBe('HALF_OPEN');

    expect(breaker.acquire('acme', 'tts')).toBe(true);
    expect(breaker.acquire('acme', 'tts')).toBe(false);

    const reasons = telemetry
      .recent()
      .filter((event) => event.type === 'circuit.transition')
      .map((event) => (event.type === 'circuit.transition' ? event.reason : ''));
    expect(reasons).toEqual(['threshold_reached', 'open_window_elapsed']);
  });

  it('closes the circuit when a half-open probe succeeds', () => {
    const { breaker, telemetry } = build();
    openCircuit(breaker);
    now += 60_000;
    expect(breaker.acquire('acme', 'tts')).toBe(true);

    breaker.recordSuccess('acme', 'tts');

    expect(breaker.snapshot('acme', 'tts')).toMatchObject({
      state: 'CLOSED',
      consecutiveFailures: 0,
    });
    expect(breaker.canAttempt('acme', 'tts')).toBe(true);
    const transitions = telemetry.recent().filter((event) => event.type === 'circuit.transition');
    expect(transitions[transitions.length - 1]).toMatchObject({
      to: 'CLOSED',
      reason: 'half_open_success',
    });
  });

  it('re-opens immediately when a half-open probe fails and restarts the window', () => {
    const { breaker } = build();
    openCircuit(breaker);
    now += 60_000;
    expect(breaker.acquire('acme', 'tts')).toBe(true);

    breaker.recordFailure('acme', 'tts', transientError());
    expect(breaker.snapshot('acme', 'tts')?.state).toBe('OPEN');

    now += 59_999;
    expect(breaker.canAttempt('acme', 'tts')).toBe(false);
    now += 1;
    expect(breaker.canAttempt('acme', 'tts')).toBe(true);
    expect(breaker.snapshot('acme', 'tts')?.state).toBe('HALF_OPEN');
  });

  it('tracks state per provider::adapter key', () => {
    const { breaker } = build();
    openCircuit(breaker);

    expect(breaker.canAttempt('acme', 'tts')).toBe(false);
    expect(breaker.canAttempt('acme', 'stt')).toBe(true);
    expect(breaker.canAttempt('other', 'tts')).toBe(true);
    expect(breaker.key('ACME', ' TTS ')).toBe('acme::tts');
  });

  it('supports manual reset for a single circuit and for all circuits', () => {
    const { breaker, telemetry } = build({ failureThreshold: 1 });
    breaker.recordFailure('acme', 'tts', transientError());
    breaker.recordFailure('beta', 'stt', transientError());

    breaker.reset('acme', 'tts');
    expect(breaker.canAttempt('acme', 'tts')).toBe(true);
    expect(breaker.canAttempt('beta', 'stt')).toBe(false);
    expect(telemetry.count('circuit.transition')).toBe(3);

    breaker.reset();
    expect(breaker.snapshots()).toHaveLength(0);
  });
});
