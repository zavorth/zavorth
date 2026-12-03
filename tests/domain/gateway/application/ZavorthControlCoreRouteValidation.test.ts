import { ZavorthControlCoreRouteService } from '../../../../src/domain/gateway/application/ZavorthControlCoreRouteService.js';
import { WorkspaceResolver } from '../../../../src/domain/security/WorkspaceResolver';
import { WorkspaceTaskMandateService } from '../../../../src/domain/execution/application/WorkspaceTaskMandateService.js';
import { TemporaryDirectoryTrustService } from '../../../../src/domain/governance/infrastructure/attestation/TemporaryDirectoryTrustService';
import { PtySessionApprovalService } from '../../../../src/domain/surface/infrastructure/terminal/PtySessionApprovalService';
import { PtyInputApprovalService } from '../../../../src/domain/surface/infrastructure/terminal/PtyInputApprovalService';
import { PtySessionService } from '../../../../src/domain/surface/infrastructure/terminal/PtySessionService';
import { WorkspaceWriteApprovalService } from '../../../../src/domain/governance/infrastructure/approvals/WorkspaceWriteApprovalService';
import { WorkspaceSessionGrantCache } from '../../../../src/domain/sessions/application/WorkspaceSessionGrantCache.js';
import { TrustedWorkspaceService } from '../../../../src/domain/security/application/TrustedWorkspaceService.js';
import { Database } from '../../../../src/shared/infrastructure/storage/Database';
import { HostCommandApprovalService } from '../../../../src/domain/governance/infrastructure/approvals/HostCommandApprovalService';
import { HostPowerModeService } from '../../../../src/application/services/HostPowerModeService.js';
import { HostCommandPayloadCache } from '../../../../src/application/services/HostCommandPayloadCache.js';
import { HostCommandRunnerService } from '../../../../src/application/services/HostCommandRunnerService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


jest.mock('../../../../src/domain/providers/application/services/ProviderConfigService');
jest.mock('../../../../src/domain/providers/application/services/ProviderSecretStore');
jest.mock('../../../../src/domain/security/WorkspaceResolver');
jest.mock('../../../../src/domain/security/application/services/SecurityAuditLogger');
jest.mock('../../../../src/domain/execution/application/WorkspaceTaskMandateService.js');
jest.mock('../../../../src/domain/governance/infrastructure/attestation/TemporaryDirectoryTrustService');
jest.mock('../../../../src/domain/surface/infrastructure/terminal/PtySessionApprovalService');
jest.mock('../../../../src/domain/surface/infrastructure/terminal/PtyInputApprovalService');
jest.mock('../../../../src/domain/surface/infrastructure/terminal/PtySessionService');
jest.mock('../../../../src/domain/governance/infrastructure/approvals/WorkspaceWriteApprovalService');
jest.mock('../../../../src/domain/sessions/application/WorkspaceSessionGrantCache.js');
jest.mock('../../../../src/domain/security/application/TrustedWorkspaceService.js');
jest.mock('../../../../src/shared/infrastructure/storage/Database');
jest.mock('../../../../src/domain/governance/infrastructure/approvals/HostCommandApprovalService');
jest.mock('../../../../src/application/services/HostPowerModeService.js');
jest.mock('../../../../src/application/services/HostCommandPayloadCache.js');
jest.mock('../../../../src/application/services/HostCommandRunnerService.js');

describe('ZavorthControlCoreRouteService Schema Validation Tests', () => {
  let service: ZavorthControlCoreRouteService;

  beforeEach(() => {
    service = new ZavorthControlCoreRouteService();

    // Setup basic mock implementations to bypass router errors
    (WorkspaceResolver.isWorkspaceAllowed as jest.Mock).mockReturnValue(true);
    (WorkspaceResolver.resolve as jest.Mock).mockReturnValue('C:/workspaces/zavorth');
    
    // Mock the validateWorkspaceSession helper internally by making resolve return the workspace
    // wait, we can also mock validation of sessions
    (asPartial(service)).validateWorkspaceSession = () => true;

    (WorkspaceTaskMandateService.getInstance as jest.Mock).mockReturnValue({
      resolveMandate: jest.fn().mockReturnValue({ mandateId: '123', expiresAt: '2026' }),
      revokeMandate: jest.fn()
    });

    (TemporaryDirectoryTrustService.getInstance as jest.Mock).mockReturnValue({
      resolveTrust: jest.fn().mockReturnValue({ trustId: 't123' }),
      revokeTrust: jest.fn()
    });

    (PtySessionApprovalService as jest.Mock).mockImplementation(() => ({
      resolveProposal: jest.fn()
    }));

    (PtyInputApprovalService as jest.Mock).mockImplementation(() => ({
      resolveProposal: jest.fn()
    }));

    (PtySessionService.getInstance as jest.Mock).mockReturnValue({
      terminateSession: jest.fn(),
      getAttachToken: jest.fn().mockReturnValue('mock-attach-token'),
      getRegistryEntry: jest.fn().mockReturnValue({ sessionId: 'session-id', status: 'active' }),
    });

    (WorkspaceWriteApprovalService as jest.Mock).mockImplementation(() => ({
      approveOperation: jest.fn(),
      denyOperation: jest.fn()
    }));

    (WorkspaceSessionGrantCache.getInstance as jest.Mock).mockReturnValue({
      setDeveloperMode: jest.fn(),
      setGrant: jest.fn()
    });

    (TrustedWorkspaceService.getInstance as jest.Mock).mockResolvedValue({
      resolveTrust: jest.fn()
    });

    (HostCommandApprovalService as jest.Mock).mockImplementation(() => ({
      resolve: jest.fn(),
      consumeApproval: jest.fn().mockResolvedValue(true)
    }));

    (HostPowerModeService.getInstance as jest.Mock).mockReturnValue({
      enable: jest.fn(),
      disable: jest.fn(),
      getState: jest.fn().mockReturnValue({ enabled: true })
    });

    const mockDb = {
      get: jest.fn().mockReturnValue({ workspace_id: 'ws-1', risk_level: 'LOW', shell: 0 }),
      all: jest.fn().mockReturnValue([]),
      run: jest.fn().mockResolvedValue({ changes: 1 })
    };
    (Database.getInstance as jest.Mock).mockResolvedValue(mockDb);

    (HostCommandPayloadCache.getInstance as jest.Mock).mockReturnValue({
      get: jest.fn().mockReturnValue({ command: 'echo', args: ['hello'], cwd: '.' }),
      delete: jest.fn()
    });

    (HostCommandRunnerService as jest.Mock).mockImplementation(() => ({
      executeCommand: jest.fn().mockResolvedValue({ stdout: 'hello\n', stderr: '', exitCode: 0 })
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
        resolveAuthenticatedIdentity: () => ({ authenticated: true, userId: 'test-user' })
      },
      proactivePermissions: {
        resolve: jest.fn().mockReturnValue(true)
      },
      echo: {
        resolvePermission: jest.fn().mockResolvedValue({ ok: true })
      }
    };

    const urlObj = new URL(path, 'http://localhost');
    const handled = await service.handleRequest(asPartial(req), asPartial(res), urlObj, urlObj.pathname, asPartial(deps));
    return { handled, responseStatus, responseBody };
  };

  describe('Task Mandates Validation', () => {
    it('POST /api/v2/workspace/task-mandates/resolve - success on valid body', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/task-mandates/resolve', {
        workspaceId: 'my-workspace',
        approved: true
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
      expect(JSON.parse(result.responseBody).ok).toBe(true);
    });

    it('POST /api/v2/workspace/task-mandates/resolve - fail on invalid schema', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/task-mandates/resolve', {
        workspaceId: '',
        approved: 'not-a-boolean'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
      expect(JSON.parse(result.responseBody).error).toBe('Validation failed');
    });

    it('POST /api/v2/workspace/task-mandates/revoke - success on valid body', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/task-mandates/revoke', {
        workspaceId: 'my-workspace'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/task-mandates/revoke - fail on missing workspaceId', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/task-mandates/revoke', {});
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });
  });

  describe('Temporary Directory Trusts Validation', () => {
    it('POST /api/v2/workspace/temporary-directory-trusts/resolve - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/temporary-directory-trusts/resolve', {
        workspaceId: 'ws-1',
        trustId: 't-1',
        approved: false
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/temporary-directory-trusts/resolve - failure', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/temporary-directory-trusts/resolve', {
        workspaceId: 'ws-1',
        approved: true
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });
  });

  describe('PTY Validation', () => {
    it('POST /api/v2/workspace/pty/resolve-session - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/pty/resolve-session', {
        workspaceId: 'ws',
        sessionId: 'session-id',
        approve: true
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/pty/resolve-session - failure', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/pty/resolve-session', {
        workspaceId: 'ws',
        sessionId: 'session-id'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });

    it('POST /api/v2/workspace/pty/resolve-input - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/pty/resolve-input', {
        workspaceId: 'ws',
        operationId: 'op-1',
        sessionId: 'sess-1',
        approve: false
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/pty/terminate - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/pty/terminate', {
        workspaceId: 'ws',
        sessionId: 'sess-1'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });
  });

  describe('Write Approvals & Session Grant Validation', () => {
    it('POST /api/v2/workspace/approvals/resolve - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/approvals/resolve', {
        operationId: 'op-1',
        decision: 'approve'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/approvals/resolve - invalid decision fails', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/approvals/resolve', {
        operationId: 'op-1',
        decision: 'other-thing'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });

    it('POST /api/v2/workspace/command-approvals/session-grant - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/command-approvals/session-grant', {
        workspaceId: 'ws-1',
        active: true,
        durationMinutes: 45
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });
  });

  describe('Host Power Validation', () => {
    it('POST /api/v2/workspace/host-power/enable - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/host-power/enable', {
        workspaceId: 'ws-1',
        durationMinutes: 10
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/host-power/enable - fail on bad duration type', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/host-power/enable', {
        workspaceId: 'ws-1',
        durationMinutes: '10' // Schema requires number
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });
  });

  describe('Host Commands Validation', () => {
    it('POST /api/v2/workspace/host-commands/resolve - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/host-commands/resolve', {
        operationId: 'op-1',
        decision: 'approve',
        strongConfirmationInput: 'yes'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/host-commands/resolve - invalid decision fails', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/host-commands/resolve', {
        operationId: 'op-1',
        decision: 'invalid-decision'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });

    it('POST /api/v2/workspace/host-commands/execute - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/host-commands/execute', {
        operationId: 'op-1'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/host-commands/execute - missing operationId fails', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/host-commands/execute', {});
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });

    it('POST /api/v2/workspace/host-commands/revoke - success', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/host-commands/revoke', {
        operationId: 'op-1'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/workspace/host-commands/revoke - missing operationId fails', async () => {
      const result = await runRoute('POST', '/api/v2/workspace/host-commands/revoke', {});
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });
  });

  describe('Permissions Validation', () => {
    it('POST /api/v2/permissions/resolve - success', async () => {
      const result = await runRoute('POST', '/api/v2/permissions/resolve', {
        id: 'perm-1',
        approved: true,
        surface: 'web',
        userId: 'user-123'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(200);
    });

    it('POST /api/v2/permissions/resolve - invalid approved type fails', async () => {
      const result = await runRoute('POST', '/api/v2/permissions/resolve', {
        id: 'perm-1',
        approved: 'not-a-boolean'
      });
      expect(result.handled).toBe(true);
      expect(result.responseStatus).toBe(400);
    });
  });
});
