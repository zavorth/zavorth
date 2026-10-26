import fs from 'fs';
import path from 'path';
import { ToolExecutionCircuitBreaker } from '../../src/domain/execution/infrastructure/agent/ToolExecutionCircuitBreaker.js';
import { SentinelOperationalGuard } from '../../src/domain/security/sentinel/SentinelOperationalGuard.js';
import { ToolExecutor } from '../../src/domain/execution/infrastructure/executors/ToolExecutor.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../src/domain/security/AgentToolSecurityCatalog.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

// The runtime path is a temporary re-export barrel; the canonical breaker
// implementation lives in the execution bounded context (DDD restructure),
// so source-level delegation assertions must target the canonical file.
const BREAKER_SOURCE_PATH = path.resolve(
  __dirname,
  '..',
  '..',
  'src',
  'domain',
  'execution',
  'infrastructure',
  'agent',
  'ToolExecutionCircuitBreaker.ts',
);

describe('ToolExecutionCircuitBreaker', () => {
  describe('Standalone circuit breaker logic (guard is the single source of truth)', () => {
    it('does not trip on initial state or single failure', () => {
      const breaker = new ToolExecutionCircuitBreaker();
      expect(breaker.check('run_terminal').tripped).toBe(false);

      const record = breaker.recordFailure('run_terminal', new Error('timeout'));
      expect(record.consecutiveCount).toBe(1);
      expect(record.tripped).toBe(false);
      expect(breaker.check('run_terminal').tripped).toBe(false);
    });

    it('trips when same tool fails 3 consecutive times with the same error', () => {
      const breaker = new ToolExecutionCircuitBreaker({ failureThreshold: 3 });

      breaker.recordFailure('web_search', new Error('Connection refused'));
      expect(breaker.check('web_search').tripped).toBe(false);

      breaker.recordFailure('web_search', new Error('Connection refused'));
      expect(breaker.check('web_search').tripped).toBe(false);

      const third = breaker.recordFailure('web_search', new Error('Connection refused'));
      expect(third.consecutiveCount).toBe(3);
      expect(third.tripped).toBe(true);

      const check = breaker.check('web_search');
      expect(check.tripped).toBe(true);
      expect(check.reason).toContain('paused after 3 consecutive identical errors');
    });

    it('uses the guard signature normalization (UUIDs and numbers do not split trips)', () => {
      // M1 fix: the breaker delegates to the guard, whose signatures normalize
      // UUIDs/timestamps/numbers, so bookkeeping can never disagree.
      const breaker = new ToolExecutionCircuitBreaker({ failureThreshold: 3 });
      breaker.recordFailure('fetch', new Error('call 123e4567-e89b-42d3-a456-426614174000 failed'));
      const second = breaker.recordFailure('fetch', new Error('call 999e4567-e89b-42d3-a456-426614174999 failed'));
      expect(second.consecutiveCount).toBe(2);
    });

    it('resets consecutive count upon success', () => {
      const breaker = new ToolExecutionCircuitBreaker({ failureThreshold: 3 });
      breaker.recordFailure('read_file', new Error('File not found'));
      breaker.recordFailure('read_file', new Error('File not found'));
      expect(breaker.getRecord('read_file')?.consecutiveCount).toBe(2);

      breaker.recordSuccess('read_file');
      expect(breaker.getRecord('read_file')).toBeNull();
      expect(breaker.check('read_file').tripped).toBe(false);
    });

    it('resets count when error signature changes', () => {
      const breaker = new ToolExecutionCircuitBreaker({ failureThreshold: 3 });
      breaker.recordFailure('bash', new Error('Syntax error'));
      breaker.recordFailure('bash', new Error('Syntax error'));

      breaker.recordFailure('bash', new Error('Permission denied'));
      expect(breaker.getRecord('bash')?.consecutiveCount).toBe(1);
      expect(breaker.check('bash').tripped).toBe(false);
    });

    it('delegates recordFailure to the guard instead of keeping a parallel record', () => {
      const guard = new SentinelOperationalGuard({ failureThreshold: 2 });
      const breaker = new ToolExecutionCircuitBreaker({ guard });
      const guardSpy = jest.spyOn(guard, 'recordFailure');

      const record = breaker.recordFailure('delegate_probe', new Error('boom'));

      expect(guardSpy).toHaveBeenCalledTimes(1);
      expect(guardSpy).toHaveBeenCalledWith('delegate_probe', expect.any(Error));
      expect(record).toBe(breaker.getRecord('delegate_probe'));
      expect(record.consecutiveCount).toBe(1);
    });
  });

  describe('Duplicate bookkeeping is gone (M1)', () => {
    it('breaker source holds no recordsByTool map — the guard owns the store', () => {
      const source = fs.readFileSync(BREAKER_SOURCE_PATH, 'utf-8');
      expect(source).not.toContain('recordsByTool');
      expect(source).not.toContain('new Map<string, ToolExecutionErrorRecord>');
      // The breaker must delegate, not mirror.
      expect(source).toContain('this.operationalGuard.check(toolName)');
      expect(source).toContain('this.operationalGuard.evaluateCall(call)');
    });

    it('guard remains the one recordsByTool owner', () => {
      const guardSource = fs.readFileSync(
        path.resolve(__dirname, '..', '..', 'src', 'domain', 'security', 'sentinel', 'SentinelOperationalGuard.ts'),
        'utf-8',
      );
      expect(guardSource).toContain('private readonly recordsByTool');
    });
  });

  describe('Integration with ToolExecutor (evaluateCall on the hot path)', () => {
    function buildExecutor(toolName: string, toolMock: { execute: jest.Mock }, breaker?: ToolExecutionCircuitBreaker) {
      const registry = asPartial({
        getTool: jest.fn().mockReturnValue(toolMock),
        getAllToolSecurityDefinitions: jest.fn().mockReturnValue([
          resolveDefaultAgentToolSecurityDefinition(toolName) || {
            name: toolName,
            category: 'system',
            risk: 'low',
            description: 'test tool',
          },
        ]),
      });
      const executor = new ToolExecutor(registry, asPartial({ log: jest.fn() }), null, {
        securityPolicyEngine: {
          evaluateToolInvocation: jest.fn().mockReturnValue({
            action: 'allow',
            risk: 'low',
            capabilities: [],
            reasons: [],
          }),
        },
        ...(breaker ? { toolCircuitBreaker: breaker } : {}),
      });
      return executor;
    }

    it('calls evaluateCall on the hot path for every execution (instrumentation)', async () => {
      const toolMock = { execute: jest.fn().mockResolvedValue('ok') };
      const breaker = new ToolExecutionCircuitBreaker();
      const evaluateSpy = jest.spyOn(breaker, 'evaluateCall');
      const executor = buildExecutor('probe_tool', toolMock, breaker);

      const result = await executor.executeTool('probe_tool', { q: 'first' });

      expect(result).toBe('ok');
      expect(evaluateSpy).toHaveBeenCalledTimes(1);
      expect(evaluateSpy).toHaveBeenCalledWith({
        toolName: 'probe_tool',
        args: { q: 'first' },
      });
    });

    it('strips executor metadata plumbing so correlation ids cannot mask loops', async () => {
      const toolMock = { execute: jest.fn().mockResolvedValue('ok') };
      const breaker = new ToolExecutionCircuitBreaker();
      const executor = buildExecutor('probe_meta_tool', toolMock, breaker);

      // Same agent-visible args, different per-call metadata ids: the second
      // call must still be detected as an identical repeat and WARN.
      await executor.executeTool('probe_meta_tool', {
        q: 'same',
        metadata: { runId: 'run-a', traceId: 'trace-a' },
      });
      const second = await executor.executeTool('probe_meta_tool', {
        q: 'same',
        metadata: { runId: 'run-b', traceId: 'trace-b' },
      });

      expect(second).toContain('[Tool Loop Advisory]');
      expect(second).toContain('Loop Warning');
      // WARN never blocks: the tool still executed twice.
      expect(toolMock.execute).toHaveBeenCalledTimes(2);
    });

    it('emits the WARN reflection as a tool-result-shaped message without blocking (success path)', async () => {
      const toolMock = { execute: jest.fn().mockResolvedValue('tool payload') };
      const breaker = new ToolExecutionCircuitBreaker();
      const executor = buildExecutor('web_search', toolMock, breaker);

      const first = await executor.executeTool('web_search', { query: 'zavorth' });
      expect(first).toBe('tool payload');
      expect(first).not.toContain('[Tool Loop Advisory]');

      const second = await executor.executeTool('web_search', { query: 'zavorth' });
      expect(second).toContain('tool payload');
      expect(second).toContain('[Tool Loop Advisory]');
      expect(second).toContain('Loop Warning');
      expect(second).toContain("called 'web_search' with identical arguments 2 times");
      // WARN never blocks and never mutates circuit state.
      expect(breaker.getOperationalGuard().getCircuitState('web_search')).toBe('CLOSED');
      expect(toolMock.execute).toHaveBeenCalledTimes(2);
    });

    it('carries the WARN reflection on the failure path error message', async () => {
      const toolMock = { execute: jest.fn().mockRejectedValue(new Error('search backend down')) };
      const breaker = new ToolExecutionCircuitBreaker();
      const executor = buildExecutor('web_search', toolMock, breaker);

      await expect(executor.executeTool('web_search', { query: 'zavorth' }))
        .rejects.toThrow('search backend down');

      await expect(executor.executeTool('web_search', { query: 'zavorth' })).rejects.toThrow(
        /\[Tool Loop Advisory\] Loop Warning/,
      );
    });

    it('BLOCKs the third identical call before invoking the tool', async () => {
      const toolMock = { execute: jest.fn().mockResolvedValue('ok') };
      const breaker = new ToolExecutionCircuitBreaker();
      const executor = buildExecutor('git_status', toolMock, breaker);

      await executor.executeTool('git_status', { repo: 'zavorth' });
      await executor.executeTool('git_status', { repo: 'zavorth' });
      expect(toolMock.execute).toHaveBeenCalledTimes(2);

      // Third identical call: BLOCKED pre-flight, tool never invoked.
      await expect(executor.executeTool('git_status', { repo: 'zavorth' })).rejects.toThrow(
        /Loop Breaker Triggered/,
      );
      expect(toolMock.execute).toHaveBeenCalledTimes(2);
      expect(breaker.getOperationalGuard().getCircuitState('git_status')).toBe('OPEN');
    });

    it('trips on 3 consecutive identical failures with varying args and pauses before invocation', async () => {
      const toolMock = { execute: jest.fn().mockRejectedValue(new Error('fatal: not a git repository')) };
      const breaker = new ToolExecutionCircuitBreaker();
      const executor = buildExecutor('git_status', toolMock, breaker);

      // Distinct args keep the pre-flight loop detector quiet; the failure
      // counter in the guard is what trips here.
      await expect(executor.executeTool('git_status', { path: 'alpha.txt' })).rejects.toThrow('fatal: not a git repository');
      await expect(executor.executeTool('git_status', { path: 'beta.txt' })).rejects.toThrow('fatal: not a git repository');
      await expect(executor.executeTool('git_status', { path: 'gamma.txt' })).rejects.toThrow(/CIRCUIT BREAKER TRIPPED/);
      expect(toolMock.execute).toHaveBeenCalledTimes(3);

      // Fourth attempt: blocked BEFORE invoking the tool by the OPEN circuit.
      await expect(executor.executeTool('git_status', { path: 'delta.txt' })).rejects.toThrow(
        /is paused after 3 consecutive identical errors/,
      );
      expect(toolMock.execute).toHaveBeenCalledTimes(3);
    });

    it('reopens the OPEN circuit after the cooldown and closes it on a canary success (mock clock)', async () => {
      let clockMs = 1_000_000;
      // Calls 1-2 execute and fail; the third identical call is BLOCKED
      // pre-flight (never reaching the tool), so only two rejections are
      // consumed before the canary succeeds.
      const toolMock = jest.fn()
        .mockRejectedValueOnce(new Error('backend exploded'))
        .mockRejectedValueOnce(new Error('backend exploded'))
        .mockResolvedValue('recovered');
      const breaker = new ToolExecutionCircuitBreaker({ coolDownMs: 30_000, now: () => clockMs });
      const executor = buildExecutor('db_query', { execute: toolMock }, breaker);

      // Trip the circuit: identical calls 1-2 execute and fail, the third
      // identical call is BLOCKED pre-flight by the loop detector, which
      // opens the circuit.
      await expect(executor.executeTool('db_query', { sql: 'select 1' })).rejects.toThrow('backend exploded');
      await expect(executor.executeTool('db_query', { sql: 'select 1' })).rejects.toThrow('backend exploded');
      await expect(executor.executeTool('db_query', { sql: 'select 1' })).rejects.toThrow(/Loop Breaker Triggered/);
      expect(breaker.getOperationalGuard().getCircuitState('db_query')).toBe('OPEN');

      // Still OPEN within the cooldown: new arguments are blocked too.
      clockMs += 5_000;
      await expect(executor.executeTool('db_query', { sql: 'select fresh' })).rejects.toThrow(
        /is paused after .* consecutive identical errors/,
      );
      expect(breaker.getOperationalGuard().getCircuitState('db_query')).toBe('OPEN');

      // Cooldown elapsed: the circuit reopens as HALF_OPEN and the canary runs.
      clockMs += 30_000;
      const canary = await executor.executeTool('db_query', { sql: 'select canary' });
      expect(canary).toContain('recovered');
      expect(breaker.getOperationalGuard().getCircuitState('db_query')).toBe('CLOSED');

      // CLOSED again: subsequent calls flow normally.
      const after = await executor.executeTool('db_query', { sql: 'select next' });
      expect(after).toContain('recovered');
    });

    it('keeps circuits per-tool: a tripped tool does not freeze other tools', async () => {
      const toolMock = { execute: jest.fn().mockResolvedValue('fine') };
      const breaker = new ToolExecutionCircuitBreaker();
      const executor = buildExecutor('healthy_tool', toolMock, breaker);

      // Trip a different tool's circuit directly through the same breaker.
      breaker.recordFailure('broken_tool', new Error('nope'));
      breaker.recordFailure('broken_tool', new Error('nope'));
      breaker.recordFailure('broken_tool', new Error('nope'));
      expect(breaker.check('broken_tool').tripped).toBe(true);

      // The healthy tool is unaffected: ALLOW, executes, no block.
      const result = await executor.executeTool('healthy_tool', { q: 'go' });
      expect(result).toBe('fine');
      expect(breaker.getOperationalGuard().getCircuitState('healthy_tool')).toBe('CLOSED');
    });
  });
});
