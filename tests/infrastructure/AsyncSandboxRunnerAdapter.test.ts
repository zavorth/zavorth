import { AsyncSandboxRunnerAdapter } from '../../src/shared/infrastructure/autonomy/AsyncSandboxRunnerAdapter.js';

const NODE_POLICY = {
  allowedPrefixes: [process.execPath] as readonly string[],
  forbiddenShellChars: ['&', ';', '|', '>', '<', '`', '$'] as readonly string[],
};

describe('AsyncSandboxRunnerAdapter policy', () => {
  const runner = new AsyncSandboxRunnerAdapter();

  it('rejects shell metacharacters and unlisted commands', () => {
    expect(runner.isAllowed('node --version && rm -rf /', NODE_POLICY)).toBe(false);
    expect(runner.isAllowed('rm -rf /tmp/x', NODE_POLICY)).toBe(false);
    expect(runner.isAllowed('', NODE_POLICY)).toBe(false);
  });

  it('accepts quoted executable paths matching the allowlist', () => {
    expect(runner.isAllowed(`"${process.execPath}" --version`, NODE_POLICY)).toBe(true);
  });

  it('supports custom validators', () => {
    expect(runner.isAllowed('anything', { customValidator: () => true })).toBe(true);
  });
});

describe('AsyncSandboxRunnerAdapter execution', () => {
  const runner = new AsyncSandboxRunnerAdapter();

  it('rejects unsafe commands without spawning a process', async () => {
    const result = await runner.runValidation(process.cwd(), ['node --version; exit 1'], 10000, NODE_POLICY);
    expect(result.passed).toBe(false);
    expect(result.error?.includes('rejected')).toBe(true);
  });

  it('executes an allowed command asynchronously', async () => {
    const result = await runner.runValidation(
      process.cwd(),
      [`"${process.execPath}" --version`],
      15000,
      NODE_POLICY,
    );
    expect(result.passed).toBe(true);
  });

  it('reports failing commands without throwing', async () => {
    const result = await runner.runValidation(
      process.cwd(),
      [`"${process.execPath}" --eval "process.exit(3)"`],
      15000,
      NODE_POLICY,
    );
    expect(result.passed).toBe(false);
    expect(result.error?.includes('failed')).toBe(true);
  });
});
