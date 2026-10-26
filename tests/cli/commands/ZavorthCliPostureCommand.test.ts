import { ZavorthCliPostureCommand } from '../../../src/presentation/cli/commands/ZavorthCliPostureCommand.js';

describe('ZavorthCliPostureCommand (CLI Diagnostics)', () => {
  it('outputs posture table for default tools in text format', () => {
    const cmd = new ZavorthCliPostureCommand();
    const result = cmd.execute([]);

    expect(result.exitCode).toBe(0);
    expect(result.output).toContain('Zavorth Unified Approval Posture');
    expect(result.output).toContain('read_file');
    expect(result.output).toContain('workspace.write');
  });

  it('outputs JSON format when --json is provided', () => {
    const cmd = new ZavorthCliPostureCommand();
    const result = cmd.execute(['--json']);

    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(result.output);
    expect(parsed.activeProfile).toBe('personal');
    expect(Array.isArray(parsed.postures)).toBe(true);
    expect(parsed.postures.length).toBeGreaterThan(0);
  });

  it('evaluates a single tool when specified', () => {
    const cmd = new ZavorthCliPostureCommand();
    const result = cmd.execute(['provider.secret', '--json']);

    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(result.output);
    expect(parsed.postures).toHaveLength(1);
    expect(parsed.postures[0].toolName).toBe('provider.secret');
    expect(parsed.postures[0].decision).toBe('blocked');
    expect(parsed.postures[0].source).toBe('always_blocked');
  });
});
