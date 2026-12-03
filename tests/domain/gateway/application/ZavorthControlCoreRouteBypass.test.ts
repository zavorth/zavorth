import { ZavorthControlCoreRouteService } from '../../../../src/domain/gateway/application/ZavorthControlCoreRouteService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


jest.mock('../../../../src/domain/providers/application/services/ProviderConfigService');
jest.mock('../../../../src/domain/providers/application/services/ProviderSecretStore');
jest.mock('../../../../src/domain/security/WorkspaceResolver');
jest.mock('../../../../src/domain/security/application/services/SecurityAuditLogger');

describe('ZavorthControlCoreRouteBypass', () => {
  let service: ZavorthControlCoreRouteService;

  beforeEach(() => {
    service = new ZavorthControlCoreRouteService();
  });

  const runRoute = async (method: string, path: string, body?: unknown, authenticated = true) => {
    let responseBody = '';
    let responseStatus = 200;

    const req = {
      method,
      url: path,
      headers: {},
      on: (event: string, cb: (data?: unknown) => void) => {
        if (event === 'data' && body) cb(Buffer.from(JSON.stringify(body)));
        if (event === 'end') cb();
      }
    };

    const res = {
      statusCode: 200,
      setHeader: jest.fn(),
      end: (data: string) => { responseBody = data; }
    };

    const deps = {
      readJsonBody: async () => body,
      writeJson: (resObj: unknown, data: unknown, status = 200) => {
        responseStatus = status;
        responseBody = JSON.stringify(data);
      },
      authService: {
        resolveAuthenticatedIdentity: () => (authenticated ? { authenticated: true, userId: 'test' } : null)
      }
    };

    const urlObj = new URL(path, 'http://localhost');
    const handled = await service.handleRequest(asPartial(req), asPartial(res), urlObj, urlObj.pathname, asPartial(deps));
    return { handled, responseStatus, responseBody };
  };

  it('rota desconhecida deve retornar handled=false (rejeicao default)', async () => {
    const result = await runRoute('GET', '/api/v2/nonexistent-route');
    expect(result.handled).toBe(false);
  });

  it('rota critica sem autenticacao deve retornar 401', async () => {
    const result = await runRoute('GET', '/api/v2/providers', {}, false);
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(401);
  });

  it('solicitacao de config de workspace sem workspaceId nao deve cair em system/autoridade insegura e deve retornar 400', async () => {
    const result = await runRoute('GET', '/api/v2/workspace/agent-config');
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(400);
    expect(result.responseBody).toContain('workspaceId parameter is required');
  });

  it('POST de provider com payload malformado deve ser rejeitado', async () => {
    const result = await runRoute('POST', '/api/v2/providers', {
      type: 'invalid-type-xyz'
    });
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(400);
  });
});
