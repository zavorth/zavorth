import { InteractiveSetupService } from '../../../../../src/domain/providers/application/services/InteractiveSetupService';
import type { IEnvironmentStorePort, EnvFileSnapshot } from '../../../../../src/domain/providers/domain/ports/IEnvironmentStorePort';

describe('InteractiveSetupService', () => {
  const mockStore: IEnvironmentStorePort = {
    resolveStateDir: jest.fn().mockReturnValue('/home/user/.zavorth'),
    resolveSetupLocalEnvPath: jest.fn().mockReturnValue('/home/user/.zavorth/setup.local.env'),
    readEnvFile: jest.fn().mockImplementation((path: string): EnvFileSnapshot => ({
      path,
      exists: false,
      keys: [],
    })),
    writeEnvFile: jest.fn(),
    generateEnvTemplate: jest.fn().mockImplementation((path: string) => path),
  };

  it('generates a setup plan identifying unconfigured and recommended providers', () => {
    const service = new InteractiveSetupService({
      store: mockStore,
      env: {},
    });

    const plan = service.createSetupPlan();

    expect(plan.stateDir).toBe('/home/user/.zavorth');
    expect(plan.targetEnvPath).toBe('/home/user/.zavorth/setup.local.env');
    expect(plan.unconfiguredProviders.length).toBeGreaterThan(20);
    expect(plan.recommendedProviders.map((p) => p.providerId)).toEqual(
      expect.arrayContaining(['gemini', 'openai', 'anthropic', 'openrouter', 'groq', 'deepseek']),
    );
  });

  it('filters out already configured providers from unconfigured plan', () => {
    const service = new InteractiveSetupService({
      store: mockStore,
      env: {
        GEMINI_API_KEY: 'test-gemini-key',
        OPENAI_API_KEY: 'test-openai-key',
      },
    });

    const plan = service.createSetupPlan();
    const unconfiguredIds = plan.unconfiguredProviders.map((p) => p.providerId);

    expect(unconfiguredIds).not.toContain('gemini');
    expect(unconfiguredIds).not.toContain('openai');
    expect(unconfiguredIds).toContain('anthropic');
  });

  it('generates a template file with recommended keys', () => {
    const service = new InteractiveSetupService({
      store: mockStore,
      env: {},
    });

    const result = service.generateTemplateFile();

    expect(result.templatePath).toBe('/home/user/.zavorth/setup.local.env');
    expect(result.keyCount).toBeGreaterThan(0);
    expect(mockStore.generateEnvTemplate).toHaveBeenCalled();
  });

  it('applies configuration entries safely to the store', () => {
    const service = new InteractiveSetupService({
      store: mockStore,
      env: {},
    });

    const result = service.applyConfiguration({
      ANTHROPIC_API_KEY: 'sk-ant-test12345',
      DEEPSEEK_API_KEY: 'sk-deepseek-test',
    });

    expect(result.success).toBe(true);
    expect(result.writtenKeys).toEqual(['ANTHROPIC_API_KEY', 'DEEPSEEK_API_KEY']);
    expect(mockStore.writeEnvFile).toHaveBeenCalledWith(
      '/home/user/.zavorth/setup.local.env',
      expect.objectContaining({
        ANTHROPIC_API_KEY: 'sk-ant-test12345',
      }),
    );
  });

  it('rejects empty or whitespace-only configuration entries', () => {
    const service = new InteractiveSetupService({
      store: mockStore,
      env: {},
    });

    const result = service.applyConfiguration({
      ANTHROPIC_API_KEY: '   ',
      OPENAI_API_KEY: '',
    });

    expect(result.success).toBe(false);
    expect(result.writtenKeys).toEqual([]);
    expect(result.message).toContain('No valid non-empty configuration entries');
  });

  it('checks management token status from environment and store', () => {
    const serviceWithToken = new InteractiveSetupService({
      store: mockStore,
      env: {
        ZAVORTH_MANAGEMENT_TOKEN: 'sec_abcdef123456',
      },
    });

    const statusWithToken = serviceWithToken.checkTokenStatus();
    expect(statusWithToken.configured).toBe(true);
    expect(statusWithToken.tokenPrefix).toBe('sec_...');

    const serviceWithoutToken = new InteractiveSetupService({
      store: mockStore,
      env: {},
    });

    const statusWithoutToken = serviceWithoutToken.checkTokenStatus();
    expect(statusWithoutToken.configured).toBe(false);
  });
});
