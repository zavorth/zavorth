import { ModelSelectionService } from '../../../../../src/domain/providers/application/services/ModelSelectionService.js';
import { ProviderConfigService } from '../../../../../src/domain/providers/application/services/ProviderConfigService.js';
import { ProviderRuntimeClientFactory } from '../../../../../src/domain/providers/application/services/ProviderRuntimeClientFactory.js';
import { LocalEncryptedProviderSecretStore } from '../../../../../src/domain/providers/application/services/ProviderSecretStore.js';
import { ProviderInvocationService } from '../../../../../src/domain/providers/application/services/ProviderInvocationService.js';
import { SecurityAuditLogger } from '../../../../../src/domain/security/application/services/SecurityAuditLogger';;

// Mock Config & Store
jest.mock('../../../../../src/domain/providers/application/services/ProviderConfigService.js', () => {
  return {
    ProviderConfigService: {
      getInstance: jest.fn().mockReturnValue({
        getProviders: jest.fn(),
        // The runtime factory resolves the secret pointer through getProvider;
        // a mock that only knows getProviders would hide that path.
        getProvider: jest.fn(),
      })
    }
  };
});

jest.mock('../../../../../src/domain/providers/application/services/ProviderSecretStore.js', () => {
  return {
    LocalEncryptedProviderSecretStore: {
      getInstance: jest.fn().mockReturnValue({
        getSecret: jest.fn()
      })
    }
  };
});

const originalFetch = globalThis.fetch;

describe('ProviderRuntimeSecretLeak Check', () => {
  const LEAK_MARKER = 'sk-zavorth-runtime-DO-NOT-LEAK-21I';
  let loggerSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env.ALLOW_PRIVATE_EGRESS_TARGETS = 'true';
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'Safe text' }, finish_reason: 'stop' }] }),
      text: async () => '',
    })) as unknown as typeof fetch;
    loggerSpy = jest.spyOn(SecurityAuditLogger.prototype, 'logWorkspaceEvent').mockResolvedValue(undefined);
    jest.clearAllMocks();
  });

  afterEach(() => {
    delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
    globalThis.fetch = originalFetch;
    loggerSpy.mockRestore();
  });

  it('proves that the marker does not leak into audit, logs, or resolved objects', async () => {
    const configService = ProviderConfigService.getInstance();
    const mockGetProviders = configService.getProviders as jest.Mock;
    const mockGetProvider = configService.getProvider as jest.Mock;
    const providerRecord = {
      providerId: 'p-leak-test',
      type: 'openai-compatible',
      displayName: 'Leak Test',
      enabled: true,
      requiresApiKey: true,
      baseUrl: 'https://api.test/v1',
      secretRef: 'internal-ref-never-leak',
      defaultModel: 'test-model',
    };
    mockGetProviders.mockResolvedValue([providerRecord]);
    mockGetProvider.mockResolvedValue(providerRecord);

    const mockGetSecret = LocalEncryptedProviderSecretStore.getInstance().getSecret as jest.Mock;
    mockGetSecret.mockResolvedValue(LEAK_MARKER); // THIS IS THE ONLY PLACE IT CAN EXIST

    // 1. Selector should not return the secretRef or the marker
    const selector = ModelSelectionService.getInstance();
    const resolved = await selector.selectProvider({ providerId: 'p-leak-test' });
    expect(JSON.stringify(resolved)).not.toContain(LEAK_MARKER);
    expect(JSON.stringify(resolved)).not.toContain('internal-ref-never-leak');

    // 2. Factory invoker should not return headers or secret
    const factory = ProviderRuntimeClientFactory.getInstance();
    const invoker = await factory.createInvoker(resolved);
    expect(JSON.stringify(invoker)).not.toContain(LEAK_MARKER);
    expect(JSON.stringify(invoker)).not.toContain('apiKey');

    // 3. Invocation should not leak the marker into the result or audit
    const invocationSvc = ProviderInvocationService.getInstance();
    const result = await invocationSvc.invoke({ providerId: 'p-leak-test' }, []);
    expect(JSON.stringify(result)).not.toContain(LEAK_MARKER);

    // 4. Audit logger should not have received the marker
    loggerSpy.mock.calls.forEach(call => {
      expect(JSON.stringify(call)).not.toContain(LEAK_MARKER);
    });
  });
});
