import {
  ExecutionCircuitBreaker,
  ExecutionCircuitBreakerOpenError,
  type CircuitBreakerState,
} from '../../src/domain/execution/orchestrator/ExecutionCircuitBreaker.js';

describe('ExecutionCircuitBreaker', () => {
  let virtualTime: number;
  const mockClock = () => virtualTime;

  beforeEach(() => {
    virtualTime = 1000000;
  });

  it('initializes in CLOSED state and allows execution', async () => {
    const breaker = new ExecutionCircuitBreaker({ clock: mockClock });

    expect(breaker.canExecute('tool_a')).toBe(true);
    const snapshot = breaker.getSnapshot('tool_a');
    expect(snapshot.state).toBe('CLOSED');
    expect(snapshot.consecutiveFailures).toBe(0);
    expect(snapshot.reflectionPrompt).toBeNull();

    const result = await breaker.execute(async () => 'success_result', 'tool_a');
    expect(result).toBe('success_result');
    expect(breaker.getSnapshot('tool_a').consecutiveSuccesses).toBe(1);
  });

  it('trips to OPEN after 3 consecutive failures', async () => {
    const stateChanges: Array<{ from: CircuitBreakerState; to: CircuitBreakerState; key: string }> = [];
    let trippedKey = '';
    let trippedFailures = 0;

    const breaker = new ExecutionCircuitBreaker({
      failureThreshold: 3,
      clock: mockClock,
      onStateChange: (from, to, key) => stateChanges.push({ from, to, key }),
      onTrip: (key, failures) => {
        trippedKey = key;
        trippedFailures = failures;
      },
    });

    const failingOp = async () => {
      throw new Error('Database connection failed');
    };

    // Attempt 1
    await expect(breaker.execute(failingOp, 'db_query')).rejects.toThrow('Database connection failed');
    expect(breaker.getSnapshot('db_query').state).toBe('CLOSED');
    expect(breaker.getSnapshot('db_query').consecutiveFailures).toBe(1);

    // Attempt 2
    await expect(breaker.execute(failingOp, 'db_query')).rejects.toThrow('Database connection failed');
    expect(breaker.getSnapshot('db_query').state).toBe('CLOSED');
    expect(breaker.getSnapshot('db_query').consecutiveFailures).toBe(2);

    // Attempt 3 -> trips to OPEN
    await expect(breaker.execute(failingOp, 'db_query')).rejects.toThrow('Database connection failed');
    const openSnapshot = breaker.getSnapshot('db_query');
    expect(openSnapshot.state).toBe('OPEN');
    expect(openSnapshot.consecutiveFailures).toBe(3);
    expect(openSnapshot.reflectionPrompt).toContain('Circuit breaker tripped for action/tool "db_query"');
    expect(openSnapshot.reflectionPrompt).toContain('Do NOT retry this exact action again');

    expect(stateChanges).toEqual([{ from: 'CLOSED', to: 'OPEN', key: 'db_query' }]);
    expect(trippedKey).toBe('db_query');
    expect(trippedFailures).toBe(3);

    // Subsequent call fails fast without executing the operation
    let executed = false;
    await expect(
      breaker.execute(async () => {
        executed = true;
        return 'unexpected';
      }, 'db_query'),
    ).rejects.toThrow(ExecutionCircuitBreakerOpenError);

    expect(executed).toBe(false);
    expect(breaker.canExecute('db_query')).toBe(false);
  });

  it('isolates state per tool/action key', async () => {
    const breaker = new ExecutionCircuitBreaker({
      failureThreshold: 2,
      clock: mockClock,
    });

    // Fail tool_x 2 times
    breaker.recordFailure('tool_x', new Error('Err X'));
    breaker.recordFailure('tool_x', new Error('Err X'));

    expect(breaker.canExecute('tool_x')).toBe(false);
    expect(breaker.getSnapshot('tool_x').state).toBe('OPEN');

    // tool_y must remain completely healthy (CLOSED)
    expect(breaker.canExecute('tool_y')).toBe(true);
    expect(breaker.getSnapshot('tool_y').state).toBe('CLOSED');
  });

  it('transitions from OPEN to HALF_OPEN when cooldown expires', async () => {
    const stateChanges: Array<{ from: CircuitBreakerState; to: CircuitBreakerState; key: string }> = [];
    const breaker = new ExecutionCircuitBreaker({
      failureThreshold: 2,
      cooldownMs: 15000,
      clock: mockClock,
      onStateChange: (from, to, key) => stateChanges.push({ from, to, key }),
    });

    breaker.recordFailure('api_call', new Error('Timeout'));
    breaker.recordFailure('api_call', new Error('Timeout'));
    expect(breaker.getSnapshot('api_call').state).toBe('OPEN');

    // Advance virtual time by 10s (less than 15s cooldown)
    virtualTime += 10000;
    expect(breaker.canExecute('api_call')).toBe(false);
    expect(breaker.getSnapshot('api_call').state).toBe('OPEN');
    expect(breaker.getSnapshot('api_call').cooldownRemainingMs).toBe(5000);

    // Advance virtual time by another 6s (total 16s > 15s cooldown)
    virtualTime += 6000;
    expect(breaker.canExecute('api_call')).toBe(true);
    const halfOpenSnapshot = breaker.getSnapshot('api_call');
    expect(halfOpenSnapshot.state).toBe('HALF_OPEN');
    expect(halfOpenSnapshot.reflectionPrompt).toContain('trial recovery (HALF_OPEN)');

    expect(stateChanges).toEqual([
      { from: 'CLOSED', to: 'OPEN', key: 'api_call' },
      { from: 'OPEN', to: 'HALF_OPEN', key: 'api_call' },
    ]);
  });

  it('recovers from HALF_OPEN to CLOSED upon successful trial call', async () => {
    let resetKey = '';
    const breaker = new ExecutionCircuitBreaker({
      failureThreshold: 2,
      cooldownMs: 5000,
      halfOpenSuccessThreshold: 1,
      clock: mockClock,
      onReset: (key) => {
        resetKey = key;
      },
    });

    breaker.recordFailure('worker', new Error('Failure'));
    breaker.recordFailure('worker', new Error('Failure'));

    // Move past cooldown
    virtualTime += 6000;
    expect(breaker.getSnapshot('worker').state).toBe('HALF_OPEN');

    // Successful trial execution
    const result = await breaker.execute(async () => 'recovered', 'worker');
    expect(result).toBe('recovered');

    const recoveredSnapshot = breaker.getSnapshot('worker');
    expect(recoveredSnapshot.state).toBe('CLOSED');
    expect(recoveredSnapshot.consecutiveFailures).toBe(0);
    expect(resetKey).toBe('worker');
  });

  it('trips back to OPEN immediately if trial call fails in HALF_OPEN', async () => {
    const breaker = new ExecutionCircuitBreaker({
      failureThreshold: 2,
      cooldownMs: 5000,
      clock: mockClock,
    });

    breaker.recordFailure('sync_job', new Error('Fail'));
    breaker.recordFailure('sync_job', new Error('Fail'));

    virtualTime += 6000;
    expect(breaker.getSnapshot('sync_job').state).toBe('HALF_OPEN');

    // Trial execution fails
    await expect(
      breaker.execute(async () => {
        throw new Error('Trial failed again');
      }, 'sync_job'),
    ).rejects.toThrow('Trial failed again');

    expect(breaker.getSnapshot('sync_job').state).toBe('OPEN');
    expect(breaker.canExecute('sync_job')).toBe(false);
  });

  it('supports manual reset and resetAll', () => {
    const breaker = new ExecutionCircuitBreaker({ failureThreshold: 1, clock: mockClock });

    breaker.recordFailure('k1', new Error('1'));
    breaker.recordFailure('k2', new Error('2'));

    expect(breaker.canExecute('k1')).toBe(false);
    expect(breaker.canExecute('k2')).toBe(false);

    breaker.reset('k1');
    expect(breaker.canExecute('k1')).toBe(true);
    expect(breaker.getSnapshot('k1').state).toBe('CLOSED');
    expect(breaker.canExecute('k2')).toBe(false);

    breaker.resetAll();
    expect(breaker.canExecute('k2')).toBe(true);
    expect(breaker.getSnapshot('k2').state).toBe('CLOSED');
  });
});
