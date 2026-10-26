import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  UnifiedApprovalHarnessService,
  resetUnifiedApprovalHarness,
} from '../../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { SurfaceDecisionSpine } from '../../../../../src/domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js';
import { ApprovalCoordinator } from '../../../../../src/domain/governance/infrastructure/approvals/ApprovalCoordinator.js';
import {
  surfaceChoiceToUnified,
  unifiedToSurfaceChoice,
  type SurfaceDecisionChoice,
} from '../../../../../src/domain/governance/infrastructure/approvals/SurfaceDecisionContract.js';
import { CentralChannelRuntimeService } from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import { DesktopApprovalBridgeService } from '../../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopApprovalBridgeService.js';
import { ZavorthAcpServer } from '../../../../../src/infrastructure/acp/ZavorthAcpServer.js';
import { PassThrough } from 'node:stream';

describe('CrossSurfaceApprovalParity', () => {
  let harness: UnifiedApprovalHarnessService;

  beforeEach(() => {
    resetUnifiedApprovalHarness();
    harness = new UnifiedApprovalHarnessService();
  });

  describe('Contract vocabulary & translation parity', () => {
    it('translates surface choices to unified choice and scope bidirectionally with zero divergence', () => {
      const surfaceChoices: SurfaceDecisionChoice[] = ['once', 'session', 'always', 'deny'];

      for (const choice of surfaceChoices) {
        const unified = surfaceChoiceToUnified(choice);
        const roundTrip = unifiedToSurfaceChoice(unified.choice, unified.scope);
        expect(roundTrip).toBe(choice);
      }
    });

    it('maps allow and deny with correct default scopes', () => {
      expect(surfaceChoiceToUnified('once')).toEqual({ choice: 'allow', scope: 'once' });
      expect(surfaceChoiceToUnified('session')).toEqual({ choice: 'allow', scope: 'session' });
      expect(surfaceChoiceToUnified('always')).toEqual({ choice: 'allow', scope: 'always' });
      expect(surfaceChoiceToUnified('deny')).toEqual({ choice: 'deny', scope: 'once' });
    });
  });

  describe('Unified auto-approval across Surface Decision Spine and Channels', () => {
    it('honors a grant conceded on SurfaceDecisionSpine across generic channel runtime', async () => {
      const dummyCoordinator = new ApprovalCoordinator({
        findPendingApproval: () => null,
        approve: async () => null,
      });

      const spine = new SurfaceDecisionSpine({
        coordinator: dummyCoordinator,
        scopeMemory: {
          respond: () => ({ remembered: true, expiresAt: null }),
          evaluate: () => ({ allowed: true }),
        },
        harness,
      });

      spine.registerDecisionPort('tool-runtime', {
        findPending: () => true,
        decide: async () => ({ resolved: true, receiptText: 'Approved in spine', decidedBy: 'operator' }),
      });

      const spineResult = await spine.resolve({
        decisionType: 'tool-runtime',
        decisionRef: 'workspace:clean',
        surface: 'telegram',
        chatId: 'chat-100',
        sessionId: 'session-live',
        choice: 'always',
        userId: 'admin-1',
      });
      expect(spineResult.resolved).toBe(true);

      const channelRuntime = new CentralChannelRuntimeService({ harness });
      const channelResult = await channelRuntime.resolveApproval({
        intentId: 'intent-channel-1',
        actionName: 'tool-runtime:workspace:clean',
        summary: 'Clean workspace',
        requestedBy: {
          surface: 'telegram',
          actorId: 'admin-1',
          channelUserId: 'admin-1',
        },
        requiresApproval: true,
        riskLevel: 3,
        profileId: 'default',
      });

      expect(channelResult.approved).toBe(true);
      expect(channelResult.reason).toContain('Auto-approved');
    });

    it('enforces that denial on channel records a refusal receipt in the central harness', async () => {
      const channelRuntime = new CentralChannelRuntimeService({ harness });

      await channelRuntime.resolveApproval({
        intentId: 'intent-denial-test',
        actionName: 'system:shutdown',
        summary: 'Shutdown node',
        requestedBy: {
          surface: 'slack',
          actorId: 'user-2',
          channelUserId: 'user-2',
        },
        requiresApproval: true,
        riskLevel: 4,
        profileId: 'default',
      });

      const resolved = await channelRuntime.resolvePendingApproval(
        'intent-denial-test',
        { approved: false, reason: 'Operator rejected shutdown' },
        'default',
      );

      expect(resolved).not.toBeNull();
      expect(resolved?.approved).toBe(false);

      const receipts = harness.listReceipts();
      const denialReceipt = receipts.find((r) => r.approvalId === 'intent-denial-test');
      expect(denialReceipt).toBeDefined();
      expect(denialReceipt?.choice).toBe('deny');
      expect(denialReceipt?.reason).toBe('Operator rejected shutdown');
    });
  });

  describe('ACP and Desktop Bridge convergence on the central harness', () => {
    it('records receipts and respects standing grants in ZavorthAcpServer', async () => {
      const stdin = new PassThrough();
      const stdout = new PassThrough();
      const stderr = new PassThrough();

      const acpServer = new ZavorthAcpServer({
        stdin,
        stdout,
        stderr,
        harness,
      });

      harness.concedeGrant({
        namespace: 'acp:file_size',
        scope: 'session',
        sessionId: 'acp-session-1',
        grantedBy: 'admin',
        riskLevel: 'medium',
      });

      const approved = await acpServer.requestElevatedApproval(
        'file_size',
        'Large file access',
        { size: 10 * 1024 * 1024 },
        { sessionId: 'acp-session-1' },
      );

      expect(approved).toBe(true);
    });

    it('propagates desktop UI session and always choices to standing grants', async () => {
      const storedPermissions: Record<string, unknown>[] = [];
      const mockPermissionService = {
        listRequests: async () => [],
        approveRequest: async (
          id: string,
          decidedBy: string | null,
          patch: { scope?: string; decision_note?: string },
        ) => {
          storedPermissions.push({ id, decidedBy, ...patch });
          if (patch.scope === 'session' || patch.scope === 'always') {
            harness.concedeGrant({
              namespace: `permission:${id}`,
              scope: patch.scope as 'session' | 'always',
              grantedBy: decidedBy || 'desktop-user',
              riskLevel: 'medium',
            });
          }
          return {} as never;
        },
        rejectRequest: async (id: string, decidedBy: string | null, note?: string | null) => {
          storedPermissions.push({ id, decidedBy, note, status: 'rejected' });
          return {} as never;
        },
      };

      const desktopBridge = new DesktopApprovalBridgeService(mockPermissionService as never);

      const receipt = await desktopBridge.resolveApproval({
        requestId: 'perm-write-disk',
        decision: 'session',
        note: 'Allow write for current session',
      });

      expect(receipt.decision).toBe('approved');
      expect(storedPermissions).toHaveLength(1);
      expect(storedPermissions[0]?.scope).toBe('session');

      const auto = harness.evaluateAutoApproval({
        actionName: 'permission:perm-write-disk',
        riskLevel: 'medium',
      });
      expect(auto.autoApproved).toBe(true);
    });
  });
});
