import { ZavorthControlCoreRouteService } from '../../src/services/ZavorthControlCoreRouteService';
import { ProviderConfigService } from '../../src/services/ProviderConfigService';
import { LocalEncryptedProviderSecretStore } from '../../src/services/ProviderSecretStore';

import { ZavorthControlCoreRouteService } from '../../src/services/ZavorthControlCoreRouteService';
import { ProviderConfigService } from '../../src/services/ProviderConfigService';
import { LocalEncryptedProviderSecretStore } from '../../src/services/ProviderSecretStore';
import { WorkspaceResolver } from '../../src/security/WorkspaceResolver';
import { SecurityAuditLogger } from '../../src/services/SecurityAuditLogger';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


jest.mock('../../src/services/ProviderConfigService');
jest.mock('../../src/services/ProviderSecretStore');
jest.mock('../../src/security/WorkspaceResolver');
jest.mock('../../src/services/SecurityAuditLogger');

describe('ZavorthControlCoreRouteService Security Tests (provider secrets)', () => {
  let service: ZavorthControlCoreRouteService;
  
  beforeEach(() => {
    service = new ZavorthControlCoreRouteService();
    
    (ProviderConfigService.getInstance as jest.Mock).mockReturnValue({
      getProviders: jest.fn().mockResolvedValue([{
        providerId: 'test-123',
        type: 'openai',
        secretRef: 'secret-uuid-123'
      }]),
      createProvider: jest.fn().mockResolvedValue({
        providerId: 'new-123',
        type: 'openai'
      }),
      setSecretRef: jest.fn()
    });

    (LocalEncryptedProviderSecretStore.getInstance as jest.Mock).mockReturnValue({
      saveSecret: jest.fn().mockResolvedValue({
        secretRef: 'new-secret-uuid-456'
      })
    });
  });

  const runRoute = async (method: string, path: string, body?: unknown) => {
    let responseBody = '';
    let responseStatus = 200;
    
    const req = {
      method,
      url: path,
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
      }
    };

    const urlObj = new URL(path, 'http://localhost');
    const handled = await service.handleRequest(asPartial(req), asPartial(res), urlObj, urlObj.pathname, asPartial(deps));
    return { handled, responseStatus, responseBody };
  };

  it('GET /api/v2/providers nao retorna API keys brutas', async () => {
    const result = await runRoute('GET', '/api/v2/providers');
    expect(result.handled).toBe(true);
    expect(result.responseBody).toContain('test-123');
    expect(result.responseBody).not.toContain('sk-');
    expect(result.responseBody).not.toContain('apiKey');
  });

  it('POST /api/v2/providers nao retorna raw key apos salvar', async () => {
    const result = await runRoute('POST', '/api/v2/providers', {
      type: 'openai',
      apiKey: 'sk-new-super-secret-key-123'
    });
    
    expect(result.handled).toBe(true);
    expect(result.responseBody).toContain('new-123');
    expect(result.responseBody).not.toContain('sk-new-super-secret-key-123');
  });
});

describe('ZavorthControlCoreRouteService Security Tests (workspace audit)', () => {
  let service: ZavorthControlCoreRouteService;
  let mockLogWorkspaceEvent: jest.Mock;
  
  beforeEach(() => {
    service = new ZavorthControlCoreRouteService();
    
    (WorkspaceResolver.isWorkspaceAllowed as jest.Mock).mockImplementation((ws) => {
      return ws === 'C:/workspaces/zavorth' || ws === 'allowed-workspace';
    });
    
    (WorkspaceResolver.resolve as jest.Mock) = jest.fn().mockReturnValue('C:/workspaces/zavorth');
    
    mockLogWorkspaceEvent = jest.fn();
    (SecurityAuditLogger as jest.Mock).mockImplementation(() => ({
      logWorkspaceEvent: mockLogWorkspaceEvent
    }));
  });

  const runRoute = async (method: string, path: string, body?: unknown) => {
    let responseBody = '';
    let responseStatus = 200;
    
    const req = {
      method,
      url: path,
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
        resolveAuthenticatedIdentity: () => ({ authenticated: true, userId: 'test' })
      }
    };

    const urlObj = new URL(path, 'http://localhost');
    const handled = await service.handleRequest(asPartial(req), asPartial(res), urlObj, urlObj.pathname, asPartial(deps));
    return { handled, responseStatus, responseBody };
  };

  it('GET agent-config com workspaceId diferente do ativo retorna 403 e gera audit', async () => {
    const result = await runRoute('GET', '/api/v2/workspace/agent-config?workspaceId=unauthorized-workspace');
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(403);
    
    expect(mockLogWorkspaceEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'blocked_cross_workspace_config_access',
      workspaceId: 'unauthorized-workspace',
      metadata: expect.objectContaining({
        status: 'blocked',
        errorCode: 'cross_workspace_access'
      })
    }));

    const callArgs = mockLogWorkspaceEvent.mock.calls[0][0];
    const stringified = JSON.stringify(callArgs);
    expect(stringified).not.toContain('API key');
    expect(stringified).not.toContain('Authorization');
    expect(stringified).not.toContain('secretRef');
  });

  it('PATCH agent-config com workspaceId diferente do ativo retorna 403', async () => {
    const result = await runRoute('PATCH', '/api/v2/workspace/agent-config', {
      workspaceId: 'unauthorized-workspace',
      config: { allowPty: true }
    });
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(403);

    expect(mockLogWorkspaceEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'blocked_cross_workspace_config_access',
      workspaceId: 'unauthorized-workspace'
    }));
    
    const callArgs = mockLogWorkspaceEvent.mock.calls[0][0];
    const stringified = JSON.stringify(callArgs);
    expect(stringified).not.toContain('allowPty'); // Does not contain raw body
  });

  it('workspaceId com path traversal (..) retorna 400', async () => {
    const result = await runRoute('GET', '/api/v2/workspace/agent-config?workspaceId=../other-workspace');
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(400);

    expect(mockLogWorkspaceEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'blocked_cross_workspace_config_access',
      metadata: expect.objectContaining({ errorCode: 'path_traversal' })
    }));
  });

  it('workspaceId absoluto arbitrario retorna 400', async () => {
    const result = await runRoute('GET', '/api/v2/workspace/agent-config?workspaceId=C:/Windows/System32');
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(400);

    expect(mockLogWorkspaceEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'blocked_cross_workspace_config_access',
      metadata: expect.objectContaining({ errorCode: 'path_traversal' })
    }));
  });

  it('rootPath arbitrario vindo do client e rejeitado na rota de trust/resolve', async () => {
    // rootPath 'C:/Pasta/Secreta/Do/Usuario' does not match active session workspace → 403
    const result = await runRoute('POST', '/api/v2/workspace/trust/resolve', {
      workspaceId: 'allowed-workspace',
      rootPath: 'C:/Pasta/Secreta/Do/Usuario',
      trusted: true
    });
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(403);
  });
});
