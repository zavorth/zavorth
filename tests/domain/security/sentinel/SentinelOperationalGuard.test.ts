import {
  SentinelOperationalGuard,
  type ToolCallRecord,
} from '../../../../src/domain/security/sentinel/SentinelOperationalGuard.js';
import { ZavorthSentinelDaemon } from '../../../../src/domain/security/sentinel/ZavorthSentinelDaemon.js';

describe('SentinelOperationalGuard', () => {
  let daemon: ZavorthSentinelDaemon;
  let guard: SentinelOperationalGuard;

  beforeEach(() => {
    daemon = new ZavorthSentinelDaemon();
    guard = new SentinelOperationalGuard(
      {
        maxConsecutiveIdentical: 3,
        warnConsecutiveIdentical: 2,
        maxCycleRepetitions: 2,
        semanticSimilarityThreshold: 0.85,
        maxConsecutiveSimilar: 3,
        failureThreshold: 3,
      },
      (violation) => {
        daemon.recordViolation(violation);
      },
    );
  });

  describe('Identical Repeat Detection', () => {
    it('allows first call, warns (state untouched) on second, and blocks on third identical call', () => {
      const call: ToolCallRecord = {
        toolName: 'read_file',
        args: { path: 'src/index.ts', line: 1 },
      };

      const res1 = guard.evaluateCall(call);
      expect(res1.action).toBe('ALLOW');
      expect(res1.circuitState).toBe('CLOSED');

      const res2 = guard.evaluateCall(call);
      expect(res2.action).toBe('WARN');
      // WARN is reflection-only: it must NOT mutate circuit state.
      expect(res2.circuitState).toBe('CLOSED');
      expect(guard.getCircuitState('read_file')).toBe('CLOSED');
      expect(res2.reflectionPrompt).toContain('Loop Warning');

      const res3 = guard.evaluateCall(call);
      expect(res3.action).toBe('BLOCK');
      expect(res3.circuitState).toBe('OPEN');
      expect(guard.getCircuitState('read_file')).toBe('OPEN');
      expect(res3.loopPatternDetected).toBe('IDENTICAL_REPEAT');
      expect(res3.reflectionPrompt).toContain('Loop Breaker Triggered');

      // Check violation recorded in Sentinel daemon
      const violations = daemon.getViolations();
      expect(violations.length).toBeGreaterThan(0);
      expect(violations[0].reason).toContain('IDENTICAL_REPEAT');
    });
  });

  describe('Cyclic Sequence Detection', () => {
    it('detects alternating cycle A -> B -> A -> B and blocks on repetition', () => {
      const callA: ToolCallRecord = { toolName: 'list_dir', args: { path: 'src' } };
      const callB: ToolCallRecord = { toolName: 'read_file', args: { path: 'src/main.ts' } };

      // Round 1: A -> B
      expect(guard.evaluateCall(callA).action).toBe('ALLOW');
      expect(guard.evaluateCall(callB).action).toBe('ALLOW');

      // Round 2: A -> B (repeating the exact cycle of period 2)
      expect(guard.evaluateCall(callA).action).toBe('ALLOW');
      const resB2 = guard.evaluateCall(callB);

      expect(resB2.action).toBe('BLOCK');
      expect(resB2.circuitState).toBe('OPEN');
      expect(resB2.loopPatternDetected).toBe('CYCLIC_SEQUENCE');
      expect(resB2.cycleLength).toBe(2);
      expect(resB2.reflectionPrompt).toContain('Cyclic Sequence Blocked');
      // The trip is scoped to the tool that completed the cycle.
      expect(guard.getCircuitState('read_file')).toBe('OPEN');
      expect(guard.getCircuitState('list_dir')).toBe('CLOSED');
    });
  });

  describe('Semantic Similarity Detection', () => {
    it('detects subtle variations in whitespace or punctuation as semantic similarity loop', () => {
      const call1: ToolCallRecord = {
        toolName: 'bash',
        args: { command: 'git status --short --branch' },
      };
      const call2: ToolCallRecord = {
        toolName: 'bash',
        args: { command: 'git  status  --short  --branch' },
      };
      const call3: ToolCallRecord = {
        toolName: 'bash',
        args: { command: 'git status --short --branch  ' },
      };

      expect(guard.evaluateCall(call1).action).toBe('ALLOW');

      const res2 = guard.evaluateCall(call2);
      expect(res2.action).toBe('WARN');
      // WARN never mutates circuit state.
      expect(res2.circuitState).toBe('CLOSED');
      expect(guard.getCircuitState('bash')).toBe('CLOSED');
      expect(res2.loopPatternDetected).toBe('SEMANTIC_SIMILARITY');

      const res3 = guard.evaluateCall(call3);
      expect(res3.action).toBe('BLOCK');
      expect(res3.circuitState).toBe('OPEN');
      expect(res3.loopPatternDetected).toBe('SEMANTIC_SIMILARITY');
      expect(res3.reflectionPrompt).toContain('Semantic Loop Blocked');
    });
  });

  describe('Consecutive Error Tracking & Canary Recovery', () => {
    it('trips on 3 consecutive errors and records audit violation', () => {
      guard.recordFailure('fetch_url', new Error('Timeout 5000ms'));
      guard.recordFailure('fetch_url', new Error('Timeout 5000ms'));
      const res3 = guard.recordFailure('fetch_url', new Error('Timeout 5000ms'));

      expect(res3.tripped).toBe(true);
      expect(res3.reflectionPrompt).toContain('CIRCUIT BREAKER ALERT');

      const check = guard.check('fetch_url');
      expect(check.tripped).toBe(true);

      // Recovers on success
      guard.recordSuccess('fetch_url');
      expect(guard.check('fetch_url').tripped).toBe(false);
      expect(guard.getCircuitState('fetch_url')).toBe('CLOSED');
    });

    it('normalizes UUIDs and numbers in error signatures so trips agree', () => {
      guard.recordFailure('fetch_url', new Error('upstream 123e4567-e89b-42d3-a456-426614174000 said 500'));
      const second = guard.recordFailure('fetch_url', new Error('upstream 999e4567-e89b-42d3-a456-426614174999 said 501'));
      expect(second.record?.consecutiveCount).toBe(2);
    });

    it('keeps one faulting tool from freezing other tools (per-tool circuits)', () => {
      guard.recordFailure('broken_tool', new Error('nope'));
      guard.recordFailure('broken_tool', new Error('nope'));
      guard.recordFailure('broken_tool', new Error('nope'));

      expect(guard.getCircuitState('broken_tool')).toBe('OPEN');
      expect(guard.check('broken_tool').tripped).toBe(true);

      // A healthy tool has its own CLOSED circuit.
      expect(guard.getCircuitState('healthy_tool')).toBe('CLOSED');
      const other = guard.evaluateCall({ toolName: 'healthy_tool', args: { q: 'test' } });
      expect(other.action).toBe('ALLOW');
      expect(other.circuitState).toBe('CLOSED');
    });
  });

  describe('Cooldown & recovery (mock clock)', () => {
    it('blocks while OPEN, reopens as HALF_OPEN after coolDownMs and closes on success', () => {
      let clockMs = 1_000_000;
      const clockGuard = new SentinelOperationalGuard(
        { coolDownMs: 30_000, now: () => clockMs, maxConsecutiveIdentical: 3, warnConsecutiveIdentical: 2 },
      );
      const call: ToolCallRecord = { toolName: 'db_query', args: { sql: 'select 1' } };

      clockGuard.evaluateCall(call);
      clockGuard.evaluateCall(call);
      const blocked = clockGuard.evaluateCall(call);
      expect(blocked.action).toBe('BLOCK');
      expect(clockGuard.getCircuitState('db_query')).toBe('OPEN');

      // Inside the cooldown: still blocked, with a clear reopen horizon.
      clockMs += 10_000;
      const stillBlocked = clockGuard.evaluateCall({ toolName: 'db_query', args: { sql: 'select 2' } });
      expect(stillBlocked.action).toBe('BLOCK');
      expect(stillBlocked.reflectionPrompt).toContain('canary attempt');
      expect(clockGuard.getCircuitState('db_query')).toBe('OPEN');

      // Cooldown elapsed: HALF_OPEN canary is allowed.
      clockMs += 25_000;
      const canary = clockGuard.evaluateCall({ toolName: 'db_query', args: { sql: 'select canary' } });
      expect(canary.action).toBe('ALLOW');
      expect(clockGuard.getCircuitState('db_query')).toBe('HALF_OPEN');

      // Success closes the circuit.
      clockGuard.recordSuccess('db_query');
      expect(clockGuard.getCircuitState('db_query')).toBe('CLOSED');
    });

    it('re-opens with a fresh cooldown when the HALF_OPEN canary fails', () => {
      let clockMs = 5_000_000;
      const clockGuard = new SentinelOperationalGuard(
        { coolDownMs: 1_000, now: () => clockMs, failureThreshold: 2 },
      );

      clockGuard.recordFailure('sync_tool', new Error('token expired'));
      clockGuard.recordFailure('sync_tool', new Error('token expired'));
      expect(clockGuard.getCircuitState('sync_tool')).toBe('OPEN');

      clockMs += 1_000;
      const canary = clockGuard.evaluateCall({ toolName: 'sync_tool', args: { attempt: 1 } });
      expect(canary.action).toBe('ALLOW');
      expect(clockGuard.getCircuitState('sync_tool')).toBe('HALF_OPEN');

      const failed = clockGuard.recordFailure('sync_tool', new Error('token expired'));
      expect(failed.tripped).toBe(true);
      expect(clockGuard.getCircuitState('sync_tool')).toBe('OPEN');

      // Fresh cooldown: immediately after, calls are blocked again.
      const blockedAgain = clockGuard.evaluateCall({ toolName: 'sync_tool', args: { attempt: 2 } });
      expect(blockedAgain.action).toBe('BLOCK');
      expect(blockedAgain.circuitState).toBe('OPEN');
    });
  });
});
