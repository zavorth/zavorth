import {
  SentinelOperationalGuard,
  type ToolCallRecord,
} from '../../../src/security/sentinel/SentinelOperationalGuard.js';
import { ZavorthSentinelDaemon } from '../../../src/security/sentinel/ZavorthSentinelDaemon.js';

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
      daemon,
    );
  });

  describe('Identical Repeat Detection', () => {
    it('allows first call, warns on second, and blocks on third identical call', () => {
      const call: ToolCallRecord = {
        toolName: 'read_file',
        args: { path: 'src/index.ts', line: 1 },
      };

      const res1 = guard.evaluateCall(call);
      expect(res1.action).toBe('ALLOW');
      expect(res1.circuitState).toBe('CLOSED');

      const res2 = guard.evaluateCall(call);
      expect(res2.action).toBe('WARN');
      expect(res2.circuitState).toBe('HALF_OPEN');
      expect(res2.reflectionPrompt).toContain('Loop Warning');

      const res3 = guard.evaluateCall(call);
      expect(res3.action).toBe('BLOCK');
      expect(res3.circuitState).toBe('OPEN');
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
      expect(res2.circuitState).toBe('HALF_OPEN');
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
    });

    it('recovers from HALF_OPEN to CLOSED on successful execution', () => {
      // Trigger HALF_OPEN
      guard.evaluateCall({ toolName: 'tool1', args: { q: 'test' } });
      const warn = guard.evaluateCall({ toolName: 'tool1', args: { q: 'test' } });
      expect(warn.circuitState).toBe('HALF_OPEN');

      guard.recordSuccess('tool1');
      expect(guard.getCircuitState()).toBe('CLOSED');
    });
  });
});
