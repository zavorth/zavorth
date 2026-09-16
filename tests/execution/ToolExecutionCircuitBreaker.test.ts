import { ToolExecutionCircuitBreaker } from '../../src/runtime/agent/ToolExecutionCircuitBreaker.js';
import { ToolExecutor } from '../../src/execution/ToolExecutor.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../src/security/AgentToolSecurityCatalog.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('ToolExecutionCircuitBreaker', () => {
  describe('Standalone circuit breaker logic', () => {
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
  });

  describe('Integration with ToolExecutor', () => {
    function buildExecutorWithFailingTool(toolName: string, errorMessage: string) {
      const toolMock = {
        execute: jest.fn().mockRejectedValue(new Error(errorMessage)),
      };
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
      });
      return { executor, toolMock };
    }

    it('pauses tool execution on 3rd failure and blocks subsequent calls before invocation', async () => {
      const { executor, toolMock } = buildExecutorWithFailingTool('git_status', 'fatal: not a git repository');

      // Attempt 1: throws original error
      await expect(executor.executeTool('git_status', {})).rejects.toThrow('fatal: not a git repository');
      expect(toolMock.execute).toHaveBeenCalledTimes(1);

      // Attempt 2: throws original error
      await expect(executor.executeTool('git_status', {})).rejects.toThrow('fatal: not a git repository');
      expect(toolMock.execute).toHaveBeenCalledTimes(2);

      // Attempt 3: trips circuit breaker and throws pause error
      await expect(executor.executeTool('git_status', {})).rejects.toThrow(/CIRCUIT BREAKER TRIPPED/);
      expect(toolMock.execute).toHaveBeenCalledTimes(3);

      // Attempt 4: blocked BEFORE invoking the tool!
      await expect(executor.executeTool('git_status', {})).rejects.toThrow(/is paused after 3 consecutive identical errors/);
      expect(toolMock.execute).toHaveBeenCalledTimes(3); // Still 3, not 4!
    });
  });
});
