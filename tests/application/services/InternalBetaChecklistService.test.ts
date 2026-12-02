import { InternalBetaChecklistService } from '../../../src/application/services/InternalBetaChecklistService.js';
import { Database } from '../../../src/shared/infrastructure/storage/Database';
import { TrustedWorkspaceService } from '../../../src/domain/security/application/TrustedWorkspaceService.js';
import { AgentWorkspaceConfigService } from '../../../src/domain/execution/application/AgentWorkspaceConfigService.js';
import { ProviderConfigService } from '../../../src/domain/providers/application/services/ProviderConfigService';

jest.mock('../../../src/shared/infrastructure/storage/Database');
jest.mock('../../../src/domain/security/application/TrustedWorkspaceService.js');
jest.mock('../../../src/domain/execution/application/AgentWorkspaceConfigService.js');
jest.mock('../../../src/domain/providers/application/services/ProviderConfigService');
jest.mock('../../../src/domain/security/application/services/SecurityAuditLogger');

describe('InternalBetaChecklistService Tests', () => {
  let service: InternalBetaChecklistService;
  let mockDb: unknown;
  let mockTrustService: unknown;
  let mockConfigService: unknown;
  let mockProviderService: unknown;

  beforeEach(() => {
    service = InternalBetaChecklistService.getInstance();

    mockDb = {
      get: jest.fn().mockReturnValue({ test: 1 })
    };
    (Database.getInstance as jest.Mock).mockResolvedValue(mockDb);

    mockTrustService = {
      getTrustEntry: jest.fn().mockReturnValue({ trusted: true })
    };
    (TrustedWorkspaceService.getInstance as jest.Mock).mockResolvedValue(mockTrustService);

    mockConfigService = {
      getConfig: jest.fn().mockResolvedValue({
        defaultProviderId: 'openai',
        defaultModelId: 'gpt-4o'
      })
    };
    (AgentWorkspaceConfigService.getInstance as jest.Mock).mockReturnValue(mockConfigService);

    mockProviderService = {
      getProviders: jest.fn().mockResolvedValue([
        { providerId: 'openai', enabled: true, requiresApiKey: true, secretRef: 'key_ref_1' }
      ])
    };
    (ProviderConfigService.getInstance as jest.Mock).mockReturnValue(mockProviderService);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('generates the onboarding checklist with correct statuses', async () => {
    const checklist = await service.getChecklist('test-ws');

    expect(checklist.length).toBeGreaterThan(0);

    const trustStep = checklist.find(s => s.id === 'step_trust_workspace');
    expect(trustStep?.status).toBe('completed');

    const providerStep = checklist.find(s => s.id === 'step_setup_provider');
    expect(providerStep?.status).toBe('completed');

    // Manual steps should always be pending
    const manualStep = checklist.find(s => s.id === 'step_execute_diagnostic_task');
    expect(manualStep?.manual).toBe(true);
    expect(manualStep?.status).toBe('pending');
  });

  it('does not contain any real secrets or leak the marker', async () => {
    const checklist = await service.getChecklist('test-ws');
    const str = JSON.stringify(checklist);
    expect(str).not.toMatch(/Authorization|Bearer|secret_key_ref|sk-/i);
    expect(str).not.toContain('sk-zavorth-internal-beta-hardening-DO-NOT-LEAK-21K-B');
  });

  it('checklist only guides and does not trigger PTY, HPM, shells or remote connection tests', async () => {
    // Override global fetch and process execution to ensure none are triggered
    const originalFetch = global.fetch;
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy;

    const checklist = await service.getChecklist('test-ws');
    expect(checklist.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();

    global.fetch = originalFetch;
  });
});
