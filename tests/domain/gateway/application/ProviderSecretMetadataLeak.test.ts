import { ZavorthControlCoreRouteService } from '../../../../src/domain/gateway/application/ZavorthControlCoreRouteService.js';
import { ProviderConfigService } from '../../../../src/domain/providers/application/services/ProviderConfigService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


jest.mock('../../../../src/domain/providers/application/services/ProviderConfigService');
jest.mock('../../../../src/domain/security/WorkspaceResolver');

describe('ProviderSecretMetadataLeak', () => {
  let service: ZavorthControlCoreRouteService;

  beforeEach(() => {
    service = new ZavorthControlCoreRouteService();
    
    (ProviderConfigService.getInstance as jest.Mock).mockReturnValue({
      getProviders: jest.fn().mockResolvedValue([{
        providerId: 'openai-1',
        type: 'openai',
        secretRef: 'secret-uuid-xyz-123',
        keyFingerprint: 'fingerprint-abc',
        keySuffix: '9999', // suffix
        enabled: true,
      }]),
    });
  });

  const runRoute = async (method: string, path: string) => {
    let responseBody = '';
    let responseStatus = 200;
    
    const req = {
      method,
      url: path,
      headers: {},
      on: (event: string, cb: (data?: unknown) => void) => {
        if (event === 'end') cb();
      }
    };
    
    const res = {
      statusCode: 200,
      setHeader: jest.fn(),
      end: (data: string) => { responseBody = data; }
    };
    
    const deps = {
      readJsonBody: async () => ({}),
      writeJson: (resObj: unknown, data: unknown, status = 200) => {
        responseStatus = status;
        responseBody = JSON.stringify(data);
      },
      authService: {
        resolveAuthenticatedIdentity: () => ({ authenticated: true, userId: 'test' })
      }
    };

    const urlObj = new URL(path, 'http://localhost');
    await service.handleRequest(asPartial(req), asPartial(res), urlObj, urlObj.pathname, asPartial(deps));
    return { responseStatus, responseBody };
  };

  it('GET /api/v2/providers must not contain suffix or secretRef in public/service responses', async () => {
    const result = await runRoute('GET', '/api/v2/providers');
    expect(result.responseStatus).toBe(200);
    
    const parsed = JSON.parse(result.responseBody);
    const provider = parsed.data[0];

    // Nao deve expor secretRef ou suffix nas rotas comuns de listagem
    expect(provider.secretRef).toBeUndefined();
    expect(provider.keySuffix).toBeUndefined();
    expect(provider.apiKey).toBeUndefined();
    expect(provider.rawKey).toBeUndefined();
    expect(provider.ciphertext).toBeUndefined();
    expect(provider.authTag).toBeUndefined();
  });
});
