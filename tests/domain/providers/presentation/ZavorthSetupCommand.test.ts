import { runZavorthSetupCommand } from '../../../../src/presentation/cli/setup/ZavorthSetupCommand';
import { InteractiveSetupService } from '../../../../src/domain/providers/application/services/InteractiveSetupService';

describe('ZavorthSetupCommand', () => {
  let stdoutWriteSpy: jest.SpyInstance;

  beforeEach(() => {
    stdoutWriteSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    stdoutWriteSpy.mockRestore();
  });

  it('prints help message on --help or -h', async () => {
    const exitCode = await runZavorthSetupCommand(['--help']);

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Usage: zavorth setup');
    expect(output).toContain('status');
    expect(output).toContain('doctor');
    expect(output).toContain('interactive');
  });

  it('prints setup status and recommended providers by default', async () => {
    const mockService = {
      createSetupPlan: jest.fn().mockReturnValue({
        stateDir: '/mock/state',
        targetEnvPath: '/mock/state/setup.local.env',
        unconfiguredProviders: [],
        recommendedProviders: [
          {
            providerId: 'gemini',
            label: 'Google Gemini',
            envKey: 'GEMINI_API_KEY',
            recommendedModel: 'gemini-2.5-flash',
          },
        ],
      }),
    };

    const exitCode = await runZavorthSetupCommand([], mockService as unknown as InteractiveSetupService);

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Zavorth Setup Status');
    expect(output).toContain('Google Gemini');
    expect(output).toContain('GEMINI_API_KEY');
  });

  it('handles token subcommand and reports token status', async () => {
    const mockService = {
      checkTokenStatus: jest.fn().mockReturnValue({
        configured: true,
        localPath: '/mock/state/setup.local.env',
        hasLocalToken: true,
        tokenPrefix: 'sec_...',
      }),
    };

    const exitCode = await runZavorthSetupCommand(['token'], mockService as unknown as InteractiveSetupService);

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Zavorth Management Token');
    expect(output).toContain('Status:      Configured');
    expect(output).toContain('sec_...');
  });

  it('handles interactive subcommand by generating template file', async () => {
    const mockService = {
      generateTemplateFile: jest.fn().mockReturnValue({
        templatePath: '/mock/state/setup.local.env',
        keyCount: 5,
      }),
    };

    const exitCode = await runZavorthSetupCommand(['interactive'], mockService as unknown as InteractiveSetupService);

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Interactive Setup');
    expect(output).toContain('/mock/state/setup.local.env');
    expect(output).toContain('5');
  });

  it('handles apply subcommand with path instructions', async () => {
    const mockService = {
      createSetupPlan: jest.fn().mockReturnValue({
        stateDir: '/mock/state',
        targetEnvPath: '/mock/state/setup.local.env',
        unconfiguredProviders: [],
        recommendedProviders: [],
      }),
    };

    const exitCode = await runZavorthSetupCommand(['apply'], mockService as unknown as InteractiveSetupService);

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Zavorth Setup Apply');
    expect(output).toContain('/mock/state/setup.local.env');
  });
});
