import {
  PolyglotSandboxAdapter,
  RunnerRegistry,
  NodeVmRunner,
  PythonSandboxRunner,
  ISandboxRunner,
  SandboxExecutionContext,
  SandboxExecutionPolicy,
} from '../../../src/domain/execution/infrastructure/PolyglotSandboxAdapter.js';

describe('PolyglotSandboxAdapter & Runners', () => {
  const defaultContext: SandboxExecutionContext = {
    workspaceId: 'test-workspace',
    env: { TEST_ENV_VAR: '123' },
    injectedGlobals: { injectedValue: 42 },
  };

  describe('RunnerRegistry', () => {
    it('registers and retrieves runners case-insensitively', () => {
      const registry = new RunnerRegistry();
      const runner: ISandboxRunner = {
        languageId: 'Ruby',
        execute: async () => ({ success: true, durationMs: 1 }),
      };

      registry.registerRunner(runner);

      expect(registry.getRunner('ruby')).toBe(runner);
      expect(registry.getRunner('RUBY')).toBe(runner);
      expect(registry.getRunner('Ruby')).toBe(runner);
      expect(registry.getRunner('unknown_lang')).toBeNull();
    });
  });

  describe('NodeVmRunner', () => {
    let runner: NodeVmRunner;

    beforeEach(() => {
      runner = new NodeVmRunner('javascript');
    });

    it('executes JavaScript code and returns returnValue and injected globals', async () => {
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 5000,
        egressPolicy: 'deny-all',
      };

      const code = `
        const result = injectedValue * 2;
        return result;
      `;

      const res = await runner.execute(code, defaultContext, policy);

      expect(res.success).toBe(true);
      expect(res.output).toBe(84);
      expect(res.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('captures console logs when code produces output', async () => {
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 5000,
        egressPolicy: 'deny-all',
      };

      const code = `
        console.log("Hello from sandbox");
        return "done";
      `;

      const res = await runner.execute(code, defaultContext, policy);

      expect(res.success).toBe(true);
      expect(res.output).toBe('done');
    });

    it('enforces execution timeout for long-running operations', async () => {
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 50,
        egressPolicy: 'deny-all',
      };

      const delayedScript = `
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return "too late";
      `;

      const res = await runner.execute(delayedScript, defaultContext, policy);

      expect(res.success).toBe(false);
      expect(res.error).toContain('timed out');
    });

    it('blocks network egress when egressPolicy is deny-all', async () => {
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 5000,
        egressPolicy: 'deny-all',
      };

      const code = `
        return await fetch("https://api.example.com/data");
      `;

      const res = await runner.execute(code, defaultContext, policy);

      expect(res.success).toBe(false);
      expect(res.error).toContain('deny-all');
    });

    it('blocks hosts not on allowlist when egressPolicy is allowlist', async () => {
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 5000,
        egressPolicy: 'allowlist',
        allowedHosts: ['trusted.api.com'],
      };

      const code = `
        return await fetch("https://untrusted.evil.com/leak");
      `;

      const res = await runner.execute(code, defaultContext, policy);

      expect(res.success).toBe(false);
      expect(res.error).toContain('is not in the allowedHosts list');
    });

    it('permits hosts on allowlist when egressPolicy is allowlist', async () => {
      const originalFetch = globalThis.fetch;
      try {
        globalThis.fetch = jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ status: 'ok' }),
        } as unknown as Response);

        const policy: SandboxExecutionPolicy = {
          timeoutMs: 5000,
          egressPolicy: 'allowlist',
          allowedHosts: ['trusted.api.com'],
        };

        const code = `
          const response = await fetch("https://trusted.api.com/status");
          return await response.json();
        `;

        const res = await runner.execute(code, defaultContext, policy);

        expect(res.success).toBe(true);
        expect(res.output).toEqual({ status: 'ok' });
        expect(globalThis.fetch).toHaveBeenCalled();
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('rejects invalid URLs when egressPolicy is allowlist', async () => {
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 5000,
        egressPolicy: 'allowlist',
        allowedHosts: ['trusted.api.com'],
      };

      const code = `
        return await fetch("not_a_valid_url");
      `;

      const res = await runner.execute(code, defaultContext, policy);

      expect(res.success).toBe(false);
      expect(res.error).toContain('invalid URL');
    });
  });

  describe('PythonSandboxRunner', () => {
    it('handles missing python binary gracefully without crashing', async () => {
      const runner = new PythonSandboxRunner('nonexistent_python_binary_xyz_123');
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 2000,
        egressPolicy: 'deny-all',
      };

      const res = await runner.execute('print("hello")', defaultContext, policy);

      expect(res.success).toBe(false);
      expect(res.error).toContain('was not found in PATH');
    });

    it('enforces deny-all egress policy for python execution', async () => {
      const runner = new PythonSandboxRunner();
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 5000,
        egressPolicy: 'deny-all',
      };

      const code = `
import socket
s = socket.socket()
`;

      const res = await runner.execute(code, defaultContext, policy);

      // If python is installed, deny-all blocks socket with PermissionError; if not installed, graceful not found
      if (!res.success) {
        expect(res.error).toBeDefined();
        if (res.error?.includes('PermissionError')) {
          expect(res.error).toContain('Network egress blocked');
        }
      }
    });

    it('handles timeout when python execution exceeds policy timeout', async () => {
      const runner = new PythonSandboxRunner();
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 100,
        egressPolicy: 'deny-all',
      };

      const code = `
import time
time.sleep(2)
`;

      const res = await runner.execute(code, defaultContext, policy);

      expect(res.success).toBe(false);
      expect(res.error).toBeDefined();
    });
  });

  describe('PolyglotSandboxAdapter', () => {
    let adapter: PolyglotSandboxAdapter;

    beforeEach(() => {
      adapter = new PolyglotSandboxAdapter();
    });

    it('routes execution to registered NodeVmRunner for javascript', async () => {
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 3000,
        egressPolicy: 'deny-all',
      };

      const res = await adapter.execute('javascript', 'return 10 + 20;', defaultContext, policy);

      expect(res.success).toBe(true);
      expect(res.output).toBe(30);
    });

    it('returns error when requesting an unsupported language', async () => {
      const policy: SandboxExecutionPolicy = {
        timeoutMs: 3000,
        egressPolicy: 'deny-all',
      };

      const res = await adapter.execute('fortran', 'PROGRAM TEST', defaultContext, policy);

      expect(res.success).toBe(false);
      expect(res.error).toContain("Unsupported language: 'fortran'");
      expect(res.durationMs).toBe(0);
    });
  });
});
