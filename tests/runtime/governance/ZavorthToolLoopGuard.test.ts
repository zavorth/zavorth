import {
  ZavorthToolLoopGuard,
  type ToolCallRecord,
  type LoopEvaluationResult,
} from '../../../src/runtime/governance/ZavorthToolLoopGuard.js';

describe('ZavorthToolLoopGuard', () => {
  let guard: ZavorthToolLoopGuard;

  beforeEach(() => {
    guard = new ZavorthToolLoopGuard();
  });

  describe('Circuit Breaker Basic Lifecycle', () => {
    it('should initialize with CLOSED state and ALLOW normal diverse calls', () => {
      expect(guard.getCircuitState()).toBe('CLOSED');

      const call1: ToolCallRecord = {
        toolName: 'read_file',
        args: { path: '/workspace/src/index.ts' },
        timestamp: Date.now(),
      };
      const result1 = guard.recordAndEvaluate(call1);
      expect(result1.action).toBe('ALLOW');
      expect(result1.circuitState).toBe('CLOSED');
      expect(result1.loopPatternDetected).toBeUndefined();

      const call2: ToolCallRecord = {
        toolName: 'run_command',
        args: { command: 'npm test' },
        timestamp: Date.now(),
      };
      const result2 = guard.recordAndEvaluate(call2);
      expect(result2.action).toBe('ALLOW');
      expect(result2.circuitState).toBe('CLOSED');
    });

    it('should transition to HALF_OPEN on second identical call and OPEN on third', () => {
      const call: ToolCallRecord = {
        toolName: 'read_file',
        args: { path: '/workspace/src/app.ts' },
        timestamp: Date.now(),
      };

      // 1st call
      const r1 = guard.recordAndEvaluate(call);
      expect(r1.action).toBe('ALLOW');
      expect(r1.circuitState).toBe('CLOSED');

      // 2nd call (identical) -> WARN / HALF_OPEN
      const r2 = guard.recordAndEvaluate(call);
      expect(r2.action).toBe('WARN');
      expect(r2.circuitState).toBe('HALF_OPEN');
      expect(r2.loopPatternDetected).toBe('IDENTICAL_REPEAT');
      expect(r2.reflectionPrompt).toContain('Loop Warning');

      // 3rd call (identical) -> BLOCK / OPEN
      const r3 = guard.recordAndEvaluate(call);
      expect(r3.action).toBe('BLOCK');
      expect(r3.circuitState).toBe('OPEN');
      expect(r3.loopPatternDetected).toBe('IDENTICAL_REPEAT');
      expect(r3.confidenceScore).toBe(1.0);
      expect(r3.reflectionPrompt).toContain('Loop Breaker Triggered');

      // Subsequent call while OPEN
      const r4 = guard.recordAndEvaluate({
        toolName: 'other_tool',
        args: { foo: 'bar' },
        timestamp: Date.now(),
      });
      expect(r4.action).toBe('BLOCK');
      expect(r4.circuitState).toBe('OPEN');
    });

    it('should recover from HALF_OPEN to CLOSED upon recording tool success', () => {
      const call: ToolCallRecord = {
        toolName: 'query_database',
        args: { query: 'SELECT * FROM users' },
        timestamp: Date.now(),
      };

      guard.recordAndEvaluate(call);
      const r2 = guard.recordAndEvaluate(call);
      expect(r2.circuitState).toBe('HALF_OPEN');
      expect(guard.getCircuitState()).toBe('HALF_OPEN');

      guard.recordToolSuccess();
      expect(guard.getCircuitState()).toBe('CLOSED');
    });

    it('should trip from HALF_OPEN to OPEN upon recording tool failure', () => {
      const call: ToolCallRecord = {
        toolName: 'fetch_url',
        args: { url: 'https://api.internal/health' },
        timestamp: Date.now(),
      };

      guard.recordAndEvaluate(call);
      guard.recordAndEvaluate(call);
      expect(guard.getCircuitState()).toBe('HALF_OPEN');

      guard.recordToolFailure();
      expect(guard.getCircuitState()).toBe('OPEN');
    });

    it('should reset circuit state and history on reset()', () => {
      const call: ToolCallRecord = {
        toolName: 'test_tool',
        args: { count: 1 },
        timestamp: Date.now(),
      };

      guard.recordAndEvaluate(call);
      guard.recordAndEvaluate(call);
      guard.recordAndEvaluate(call);
      expect(guard.getCircuitState()).toBe('OPEN');

      guard.reset();
      expect(guard.getCircuitState()).toBe('CLOSED');
      expect(guard.getHistory().length).toBe(0);

      const nextResult = guard.recordAndEvaluate(call);
      expect(nextResult.action).toBe('ALLOW');
    });
  });

  describe('Canonical Argument Normalization', () => {
    it('should treat objects with differing key order as identical', () => {
      const call1: ToolCallRecord = {
        toolName: 'write_file',
        args: { path: '/tmp/test.txt', content: 'hello', overwrite: true },
        timestamp: 1000,
      };

      const call2: ToolCallRecord = {
        toolName: 'write_file',
        args: { overwrite: true, content: 'hello', path: '/tmp/test.txt' },
        timestamp: 2000,
      };

      const r1 = guard.recordAndEvaluate(call1);
      expect(r1.action).toBe('ALLOW');

      const r2 = guard.recordAndEvaluate(call2);
      expect(r2.action).toBe('WARN');
      expect(r2.loopPatternDetected).toBe('IDENTICAL_REPEAT');
    });

    it('should recursively canonicalize nested objects and arrays', () => {
      const canonical1 = ZavorthToolLoopGuard.canonicalizeArgs({
        b: { z: 10, a: 20 },
        a: [1, { y: 2, x: 1 }],
      });
      const canonical2 = ZavorthToolLoopGuard.canonicalizeArgs({
        a: [1, { x: 1, y: 2 }],
        b: { a: 20, z: 10 },
      });
      expect(canonical1).toBe(canonical2);
    });
  });

  describe('Cyclic Sequence Detection (Periods 2 to 5)', () => {
    it('should detect Period 2 cycle (A -> B -> A -> B)', () => {
      const callA: ToolCallRecord = { toolName: 'read_doc', args: { id: 1 }, timestamp: 1 };
      const callB: ToolCallRecord = { toolName: 'parse_doc', args: { id: 1 }, timestamp: 2 };

      guard.recordAndEvaluate(callA); // A
      guard.recordAndEvaluate(callB); // B
      guard.recordAndEvaluate(callA); // A
      const result = guard.recordAndEvaluate(callB); // B -> Cycle length 2 repetition 2

      expect(result.action).toBe('BLOCK');
      expect(result.circuitState).toBe('OPEN');
      expect(result.loopPatternDetected).toBe('CYCLIC_SEQUENCE');
      expect(result.cycleLength).toBe(2);
      expect(result.reflectionPrompt).toContain('Cyclic Loop Detected');
      expect(result.reflectionPrompt).toContain('period 2');
    });

    it('should detect Period 3 cycle (A -> B -> C -> A -> B -> C)', () => {
      const callA: ToolCallRecord = { toolName: 'tool_a', args: { step: 'a' }, timestamp: 1 };
      const callB: ToolCallRecord = { toolName: 'tool_b', args: { step: 'b' }, timestamp: 2 };
      const callC: ToolCallRecord = { toolName: 'tool_c', args: { step: 'c' }, timestamp: 3 };

      guard.recordAndEvaluate(callA); // A
      guard.recordAndEvaluate(callB); // B
      guard.recordAndEvaluate(callC); // C
      guard.recordAndEvaluate(callA); // A
      guard.recordAndEvaluate(callB); // B
      const result = guard.recordAndEvaluate(callC); // C -> Cycle length 3 repetition 2

      expect(result.action).toBe('BLOCK');
      expect(result.circuitState).toBe('OPEN');
      expect(result.loopPatternDetected).toBe('CYCLIC_SEQUENCE');
      expect(result.cycleLength).toBe(3);
    });

    it('should detect Period 4 cycle (A -> B -> C -> D -> A -> B -> C -> D)', () => {
      const callA: ToolCallRecord = { toolName: 'step_1', args: {}, timestamp: 1 };
      const callB: ToolCallRecord = { toolName: 'step_2', args: {}, timestamp: 2 };
      const callC: ToolCallRecord = { toolName: 'step_3', args: {}, timestamp: 3 };
      const callD: ToolCallRecord = { toolName: 'step_4', args: {}, timestamp: 4 };

      guard.recordAndEvaluate(callA);
      guard.recordAndEvaluate(callB);
      guard.recordAndEvaluate(callC);
      guard.recordAndEvaluate(callD);
      guard.recordAndEvaluate(callA);
      guard.recordAndEvaluate(callB);
      guard.recordAndEvaluate(callC);
      const result = guard.recordAndEvaluate(callD);

      expect(result.action).toBe('BLOCK');
      expect(result.circuitState).toBe('OPEN');
      expect(result.loopPatternDetected).toBe('CYCLIC_SEQUENCE');
      expect(result.cycleLength).toBe(4);
    });

    it('should detect Period 5 cycle (A -> B -> C -> D -> E -> A -> B -> C -> D -> E)', () => {
      const tools = ['t1', 't2', 't3', 't4', 't5'].map((name, idx) => ({
        toolName: name,
        args: { idx },
        timestamp: idx + 1,
      }));

      for (let i = 0; i < 4; i += 1) {
        guard.recordAndEvaluate(tools[i]!);
      }
      guard.recordAndEvaluate(tools[4]!); // 1st cycle complete

      for (let i = 0; i < 4; i += 1) {
        guard.recordAndEvaluate(tools[i]!);
      }
      const finalResult = guard.recordAndEvaluate(tools[4]!); // 2nd cycle complete

      expect(finalResult.action).toBe('BLOCK');
      expect(finalResult.circuitState).toBe('OPEN');
      expect(finalResult.loopPatternDetected).toBe('CYCLIC_SEQUENCE');
      expect(finalResult.cycleLength).toBe(5);
    });

    it('should allow non-cyclic varied sequences', () => {
      const tools = ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'];
      for (const name of tools) {
        const res = guard.recordAndEvaluate({
          toolName: name,
          args: { rand: Math.random() },
          timestamp: Date.now(),
        });
        expect(res.action).toBe('ALLOW');
      }
    });
  });

  describe('Semantic Jaccard Similarity Detection', () => {
    it('should compute exact similarity 1.0 for identical strings and 0.0 for disjoint strings', () => {
      expect(ZavorthToolLoopGuard.computeSemanticSimilarity('select * from users', 'select * from users')).toBe(1.0);
      expect(ZavorthToolLoopGuard.computeSemanticSimilarity('abc', 'xyz')).toBe(0.0);
    });

    it('should detect consecutive calls with minor whitespace or slight parameter variations', () => {
      const call1: ToolCallRecord = {
        toolName: 'search_code',
        args: { query: 'function calculateTotal(items: CartItem[])' },
        timestamp: 1,
      };

      const call2: ToolCallRecord = {
        toolName: 'search_code',
        args: { query: 'function calculateTotal(items: CartItem[] )' }, // minor trailing space
        timestamp: 2,
      };

      const call3: ToolCallRecord = {
        toolName: 'search_code',
        args: { query: 'function calculateTotal( items: CartItem[] )' }, // minor leading space
        timestamp: 3,
      };

      guard.recordAndEvaluate(call1);
      const r2 = guard.recordAndEvaluate(call2);
      expect(r2.action).toBe('WARN');
      expect(r2.circuitState).toBe('HALF_OPEN');
      expect(r2.loopPatternDetected).toBe('SEMANTIC_SIMILARITY');

      const r3 = guard.recordAndEvaluate(call3);
      expect(r3.action).toBe('BLOCK');
      expect(r3.circuitState).toBe('OPEN');
      expect(r3.loopPatternDetected).toBe('SEMANTIC_SIMILARITY');
      expect(r3.reflectionPrompt).toContain('Semantic Loop Detected');
    });

    it('should not flag calls with substantially different arguments as semantic loops', () => {
      const call1: ToolCallRecord = {
        toolName: 'search_code',
        args: { query: 'class UserAuthenticationService' },
        timestamp: 1,
      };

      const call2: ToolCallRecord = {
        toolName: 'search_code',
        args: { query: 'enum PaymentGatewayStatus' },
        timestamp: 2,
      };

      guard.recordAndEvaluate(call1);
      const r2 = guard.recordAndEvaluate(call2);
      expect(r2.action).toBe('ALLOW');
      expect(r2.circuitState).toBe('CLOSED');
    });

    it('should properly track consecutive drifting variations triggering WARN on turn 2 and BLOCK on turn 3', () => {
      const call1: ToolCallRecord = {
        toolName: 'fetch_data',
        args: { query: 'long parameter text string identifying neural network architecture variation 1' },
        timestamp: 1,
      };

      const call2: ToolCallRecord = {
        toolName: 'fetch_data',
        args: { query: 'long parameter text string identifying neural network architecture variation 2' },
        timestamp: 2,
      };

      const call3: ToolCallRecord = {
        toolName: 'fetch_data',
        args: { query: 'long parameter text string identifying neural network architecture variation 3' },
        timestamp: 3,
      };

      const r1 = guard.recordAndEvaluate(call1);
      expect(r1.action).toBe('ALLOW');
      expect(r1.circuitState).toBe('CLOSED');

      const r2 = guard.recordAndEvaluate(call2);
      expect(r2.action).toBe('WARN');
      expect(r2.circuitState).toBe('HALF_OPEN');
      expect(r2.loopPatternDetected).toBe('SEMANTIC_SIMILARITY');

      const r3 = guard.recordAndEvaluate(call3);
      expect(r3.action).toBe('BLOCK');
      expect(r3.circuitState).toBe('OPEN');
      expect(r3.loopPatternDetected).toBe('SEMANTIC_SIMILARITY');
      expect(r3.reflectionPrompt).toContain('Semantic Loop Detected');
    });
  });
});
