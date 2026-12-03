import { logger } from '../../../../../src/logger.js';
import { ProviderInvocationService } from '../../../../../src/domain/providers/application/services/ProviderInvocationService';
import { ProviderRuntimeRouter } from '../../../../../src/domain/providers/application/services/ProviderRuntimeRouter';
import { ProviderRuntimeClientFactory } from '../../../../../src/domain/providers/application/services/ProviderRuntimeClientFactory';
import { SecurityAuditLogger } from '../../../../../src/domain/security/application/services/SecurityAuditLogger';;

jest.mock('../../../../../src/domain/providers/application/services/ProviderRuntimeRouter');
jest.mock('../../../../../src/domain/providers/application/services/ProviderRuntimeClientFactory');
jest.mock('../../../../../src/domain/security/application/services/SecurityAuditLogger');

describe('ProviderRuntimeAuditAttribution', () => {
  let service: ProviderInvocationService;
  let mockRouter: unknown;
  let mockFactory: unknown;
  let mockLogger: unknown;

  beforeEach(() => {
    service = ProviderInvocationService.getInstance();
    
    mockRouter = {
      route: jest.fn().mockResolvedValue({
        providerId: 'prov-123',
        providerType: 'openai',
        modelId: 'gpt-4',
      }),
    };
    (ProviderRuntimeRouter.getInstance as jest.Mock).mockReturnValue(mockRouter);

    mockFactory = {
      createInvoker: jest.fn().mockResolvedValue({
        invoke: jest.fn().mockResolvedValue({ text: 'AI Response' }),
      }),
    };
    (ProviderRuntimeClientFactory.getInstance as jest.Mock).mockReturnValue(mockFactory);

    mockLogger = {
      logWorkspaceEvent: jest.fn(),
    };
    (SecurityAuditLogger as jest.Mock).mockImplementation(() => mockLogger);
  });

  it('uses the correct workspaceId if provided in request', async () => {
    await service.invoke({
      workspaceId: 'my-active-workspace',
      capability: 'chat',
    }, []);

    expect(mockLogger.logWorkspaceEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'provider_invocation_started',
        workspaceId: 'my-active-workspace',
      })
    );
  });

  it('falls back to default system workspace if workspaceId is omitted', async () => {
    const logSpy = jest.spyOn(logger, 'info').mockImplementation(() => {});

    await service.invoke({
      capability: 'chat',
    }, []);

    expect(mockLogger.logWorkspaceEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'provider_invocation_started',
        workspaceId: 'system',
      })
    );

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('Warning: Fallback to system-level workspaceId')
    );

    logSpy.mockRestore();
  });
});
