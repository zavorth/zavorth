import { SelectionCircuitBreaker } from '../../../../src/domain/ecosystem/selection/SelectionCircuitBreaker.js';

describe('SelectionCircuitBreaker (SelectionPlane P0)', () => {
  it('quarantines after two consecutive failures (default threshold)', () => {
    let nowMs = 1_000;
    const breaker = new SelectionCircuitBreaker({ cooldownMs: 500, now: () => nowMs });
    breaker.recordFailure('agent.alpha');
    expect(breaker.isQuarantined('agent.alpha')).toBe(false);
    breaker.recordFailure('agent.alpha');
    expect(breaker.isQuarantined('agent.alpha')).toBe(true);
    expect(breaker.getCircuitState('agent.alpha')).toBe('OPEN');
    void nowMs;
  });

  it('a success resets the failure streak', () => {
    const breaker = new SelectionCircuitBreaker();
    breaker.recordFailure('agent.beta');
    breaker.recordSuccess('agent.beta');
    breaker.recordFailure('agent.beta');
    expect(breaker.isQuarantined('agent.beta')).toBe(false);
    expect(breaker.getCircuitState('agent.beta')).toBe('CLOSED');
  });

  it('cooldown elapses into HALF_OPEN and allows a single probe', () => {
    let nowMs = 1_000;
    const breaker = new SelectionCircuitBreaker({ cooldownMs: 500, now: () => nowMs });
    breaker.recordFailure('agent.gamma');
    breaker.recordFailure('agent.gamma');
    expect(breaker.isQuarantined('agent.gamma')).toBe(true);
    nowMs = 1_600;
    expect(breaker.isQuarantined('agent.gamma')).toBe(false);
    expect(breaker.getCircuitState('agent.gamma')).toBe('HALF_OPEN');
    breaker.recordSuccess('agent.gamma');
    expect(breaker.getCircuitState('agent.gamma')).toBe('CLOSED');
  });

  it('a failed HALF_OPEN probe re-opens the circuit immediately', () => {
    let nowMs = 1_000;
    const breaker = new SelectionCircuitBreaker({ cooldownMs: 500, now: () => nowMs });
    breaker.recordFailure('agent.delta');
    breaker.recordFailure('agent.delta');
    nowMs = 1_600;
    expect(breaker.isQuarantined('agent.delta')).toBe(false);
    nowMs = 2_000;
    breaker.recordFailure('agent.delta');
    expect(breaker.getCircuitState('agent.delta')).toBe('OPEN');
    expect(breaker.isQuarantined('agent.delta')).toBe(true);
  });

  it('honours a configurable failure threshold', () => {
    const breaker = new SelectionCircuitBreaker({ failureThreshold: 3 });
    breaker.recordFailure('agent.epsilon');
    breaker.recordFailure('agent.epsilon');
    expect(breaker.isQuarantined('agent.epsilon')).toBe(false);
    breaker.recordFailure('agent.epsilon');
    expect(breaker.isQuarantined('agent.epsilon')).toBe(true);
  });

  it('isolates circuits per candidate and resets cleanly', () => {
    const breaker = new SelectionCircuitBreaker();
    breaker.recordFailure('a');
    breaker.recordFailure('a');
    expect(breaker.isQuarantined('b')).toBe(false);
    breaker.reset('a');
    expect(breaker.getCircuitState('a')).toBe('CLOSED');
    breaker.recordFailure('b');
    breaker.recordFailure('b');
    breaker.reset();
    expect(breaker.getCircuitState('b')).toBe('CLOSED');
  });
});
