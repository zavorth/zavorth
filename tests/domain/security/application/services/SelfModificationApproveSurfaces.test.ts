import type { PermissionRequest } from '../../../../../src/contracts/core/PermissionRequest.js';
import { type PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import { type PostApprovalEffectResult } from '../../../../../src/domain/security/domain/ports/IPermissionService.js';
import { DesktopApprovalBridgeService } from '../../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopApprovalBridgeService.js';
import { CanonicalPublicApiService } from '../../../../../src/api/public/CanonicalPublicApiService.js';
import { WebAppGatewayControlService } from '../../../../../src/domain/surface/presentation/web-app/WebAppGatewayControlService.js';
import type { WebAppRuntimeRouteDeps } from '../../../../../src/domain/surface/presentation/web-app/WebAppRuntimeRouteService.js';

type CanonicalPermissionService = Pick<
  PermissionService,
  'listRequests' | 'getRequest' | 'approveRequest' | 'rejectRequest' | 'runPostApprovalEffects'
>;

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function approvedRequest(): PermissionRequest {
  return asPartial<PermissionRequest>({
    permission_id: 'perm-selfmod-1',
    executor: 'selfmod',
    kind: 'apply',
    requested_value: 'preview-1',
    requested_by: 'operator',
    status: 'approved',
  });
}

function mutationRequest(): PermissionRequest {
  return asPartial<PermissionRequest>({
    ...approvedRequest(),
    executor: 'zavorth-mutation',
  });
}

function effectResults(): PostApprovalEffectResult[] {
  return [{ key: 'selfmod:apply', success: true, summary: 'changeset applied from the surface test' }];
}

describe('Selfmod /approve surface completion', () => {
  describe('DesktopApprovalBridgeService', () => {
    it('dispatches post-approval effects for an approval and reports them on the receipt', async () => {
      const request = approvedRequest();
      const runPostApprovalEffects = jest.fn(async () => effectResults());
      const bridge = new DesktopApprovalBridgeService(
        asPartial({
          approveRequest: jest.fn(async () => request),
          rejectRequest: jest.fn(),
          runPostApprovalEffects,
        }),
      );

      const receipt = await bridge.resolveApproval({
        requestId: 'perm-selfmod-1',
        decision: 'approved',
        note: 'ship it',
      });

      expect(receipt.decision).toBe('approved');
      expect(runPostApprovalEffects).toHaveBeenCalledTimes(1);
      expect(runPostApprovalEffects).toHaveBeenCalledWith(request);
      expect(receipt.postApprovalEffectReply).toContain('Approved. selfmod:apply executed');
      expect(receipt.postApprovalEffectReply).toContain('changeset applied from the surface test');
    });

    it('keeps the receipt unchanged when no post-approval effect is registered', async () => {
      const bridge = new DesktopApprovalBridgeService(
        asPartial({
          approveRequest: jest.fn(async () => approvedRequest()),
          rejectRequest: jest.fn(),
          runPostApprovalEffects: jest.fn(async () => []),
        }),
      );

      const receipt = await bridge.resolveApproval({
        requestId: 'perm-selfmod-1',
        decision: 'approved',
      });

      expect(receipt.decision).toBe('approved');
      expect('postApprovalEffectReply' in receipt).toBe(false);
    });
  });

  describe('CanonicalPublicApiService.approveApproval', () => {
    function createApi(permissionService: CanonicalPermissionService) {
      return new CanonicalPublicApiService({
        getRuntime: () => asPartial({}),
        getGateway: () => null,
        getSessionPlane: () => null,
        getNodeMesh: () => null,
        getPlatformRegistry: () => null,
        getRemoteTransports: () => null,
        getOperationsHealth: () => null,
        getLearningPlane: () => null,
        getLayeredMemory: () => null,
        getPermissionService: () => permissionService,
      });
    }

    it('runs the post-approval effects after a governed approval and reports the outcome in the summary', async () => {
      const request = approvedRequest();
      const runPostApprovalEffects = jest.fn(async () => effectResults());
      const api = createApi(asPartial({
        getRequest: jest.fn(async () => request),
        approveRequest: jest.fn(async () => request),
        rejectRequest: jest.fn(),
        listRequests: jest.fn(async () => []),
        runPostApprovalEffects,
      }));

      const result = await api.approveApproval({ approvalId: 'perm-selfmod-1', decidedBy: 'operator' });

      expect(result.ok).toBe(true);
      expect(result.status).toBe('applied');
      expect(runPostApprovalEffects).toHaveBeenCalledTimes(1);
      expect(runPostApprovalEffects).toHaveBeenCalledWith(request);
      expect(result.receipt.summary).toContain('Approval was applied through the governed public API.');
      expect(result.receipt.summary).toContain('Approved. selfmod:apply executed');
      expect(result.receipt.summary).toContain('changeset applied from the surface test');
    });

    it('keeps the plain governed summary when no effect is registered', async () => {
      const request = approvedRequest();
      const api = createApi(asPartial({
        getRequest: jest.fn(async () => request),
        approveRequest: jest.fn(async () => request),
        rejectRequest: jest.fn(),
        listRequests: jest.fn(async () => []),
        runPostApprovalEffects: jest.fn(async () => []),
      }));

      const result = await api.approveApproval({ approvalId: 'perm-selfmod-1', decidedBy: 'operator' });

      expect(result.ok).toBe(true);
      expect(result.receipt.summary).toBe('Approval was applied through the governed public API.');
    });
  });

  describe('WebAppGatewayControlService.resolveGatewayApproval', () => {
    function createDeps(permissionService: unknown): WebAppRuntimeRouteDeps {
      return asPartial<WebAppRuntimeRouteDeps>({
        runtime: asPartial({
          webUserId: 'web-operator',
          permissionController: asPartial({
            resolvePermissionReference: jest.fn(async () => mutationRequest()),
          }),
        }),
        permissionAuditService: permissionService,
        realtime: asPartial({ captureBaseline: jest.fn() }),
      });
    }

    it('dispatches post-approval effects for a mutation approval and attaches the honest reply', async () => {
      const request = mutationRequest();
      const runPostApprovalEffects = jest.fn(async () => effectResults());
      const service = new WebAppGatewayControlService();
      const deps = createDeps(asPartial({
        approveRequest: jest.fn(async () => request),
        rejectRequest: jest.fn(),
        runPostApprovalEffects,
      }));

      const result = await service.resolveGatewayApproval(
        { approvalId: 'perm-selfmod-1', decision: 'approve' },
        deps,
      );

      expect(result.ok).toBe(true);
      expect(result.kind).toBe('mutation');
      expect(runPostApprovalEffects).toHaveBeenCalledTimes(1);
      expect(runPostApprovalEffects).toHaveBeenCalledWith(request);
      expect(String(result.postApprovalEffectReply)).toContain('Approved. selfmod:apply executed');
    });

    it('leaves the mutation response unchanged when no effect is registered', async () => {
      const request = mutationRequest();
      const runPostApprovalEffects = jest.fn(async () => []);
      const service = new WebAppGatewayControlService();
      const deps = createDeps(asPartial({
        approveRequest: jest.fn(async () => request),
        rejectRequest: jest.fn(),
        runPostApprovalEffects,
      }));

      const result = await service.resolveGatewayApproval(
        { approvalId: 'perm-selfmod-1', decision: 'approve' },
        deps,
      );

      expect(result.ok).toBe(true);
      expect(runPostApprovalEffects).toHaveBeenCalledTimes(1);
      expect('postApprovalEffectReply' in result).toBe(false);
    });
  });
});
