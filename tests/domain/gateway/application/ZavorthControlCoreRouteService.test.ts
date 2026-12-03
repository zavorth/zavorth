import { ZavorthControlCoreRouteService } from '../../../../src/domain/gateway/application/ZavorthControlCoreRouteService.js';
import { ProviderConfigService } from '../../../../src/domain/providers/application/services/ProviderConfigService';
import { LocalEncryptedProviderSecretStore } from '../../../../src/domain/providers/application/services/ProviderSecretStore';
import { WorkspaceResolver } from '../../../../src/domain/security/WorkspaceResolver';
import { SecurityAuditLogger } from '../../../../src/domain/security/application/services/SecurityAuditLogger';;

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


jest.mock('../../../../src/domain/providers/application/services/ProviderConfigService');
jest.mock('../../../../src/domain/providers/application/services/ProviderSecretStore');
jest.mock('../../../../src/domain/security/WorkspaceResolver');
jest.mock('../../../../src/domain/security/application/services/SecurityAuditLogger');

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

  const runRoute = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    let responseBody = '';
    let responseStatus = 200;
    
    const req = {
      method,
      url: path,
      headers,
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

  it('GET /api/v2/providers does not return raw API keys', async () => {
    const result = await runRoute('GET', '/api/v2/providers');
    expect(result.handled).toBe(true);
    expect(result.responseBody).toContain('test-123');
    expect(result.responseBody).not.toContain('sk-');
    expect(result.responseBody).not.toContain('apiKey');
  });

  it('POST /api/v2/providers does not return raw key after saving', async () => {
    const challengeRes = await runRoute('POST', '/api/v2/providers/credential-challenges', {
      operation: 'save-secret',
    });
    const challengeData = JSON.parse(challengeRes.responseBody) as { challenge: { id: string } };
    const result = await runRoute(
      'POST',
      '/api/v2/providers',
      {
        type: 'openai',
        apiKey: 'sk-new-super-secret-key-123'
      },
      {
        'x-zavorth-mutation-challenge': challengeData.challenge.id,
      },
    );
    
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
        resolveAuthenticatedIdentity: () => ({ authenticated: true, userId: 'test' })
      }
    };

    const urlObj = new URL(path, 'http://localhost');
    const handled = await service.handleRequest(asPartial(req), asPartial(res), urlObj, urlObj.pathname, asPartial(deps));
    return { handled, responseStatus, responseBody };
  };

  it('GET agent-config with different workspaceId returns 403 and emits audit', async () => {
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

  it('PATCH agent-config with different workspaceId returns 403', async () => {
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
    expect(stringified).not.toContain('allowPty');
  });

  it('workspaceId with path traversal (..) returns 400', async () => {
    const result = await runRoute('GET', '/api/v2/workspace/agent-config?workspaceId=../other-workspace');
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(400);

    expect(mockLogWorkspaceEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'blocked_cross_workspace_config_access',
      metadata: expect.objectContaining({ errorCode: 'path_traversal' })
    }));
  });

  it('arbitrary absolute workspaceId returns 400', async () => {
    const result = await runRoute('GET', '/api/v2/workspace/agent-config?workspaceId=C:/Windows/System32');
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(400);

    expect(mockLogWorkspaceEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'blocked_cross_workspace_config_access',
      metadata: expect.objectContaining({ errorCode: 'path_traversal' })
    }));
  });

  it('arbitrary client rootPath is rejected on trust/resolve route', async () => {
    const result = await runRoute('POST', '/api/v2/workspace/trust/resolve', {
      workspaceId: 'allowed-workspace',
      rootPath: 'C:/Secret/User/Folder',
      trusted: true
    });
    expect(result.handled).toBe(true);
    expect(result.responseStatus).toBe(403);
  });
});
