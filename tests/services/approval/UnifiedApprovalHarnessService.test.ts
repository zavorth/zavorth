import {
  UnifiedApprovalHarnessService,
  RISK_MAX_DURATION_MINUTES,
  matchesNamespacePattern,
  matchesRevokePrefix,
} from '../../../src/services/approval/UnifiedApprovalHarnessService.js';
import { SystemLifecycleBus } from '../../../src/services/lifecycle/SystemLifecycleBus.js';
import { OrderedApprovalQueueService } from '../../../src/application/governance/OrderedApprovalQueueService.js';
import { ApprovalCoordinator } from '../../../src/services/approvals/ApprovalCoordinator.js';

describe('UnifiedApprovalHarnessService', () => {
  let bus: SystemLifecycleBus;
  let queue: OrderedApprovalQueueService;
  let harness: UnifiedApprovalHarnessService;

  beforeEach(() => {
    bus = new SystemLifecycleBus();
    queue = new OrderedApprovalQueueService();
    harness = new UnifiedApprovalHarnessService({ lifecycleBus: bus, queueService: queue });
  });

  describe('Namespace pattern and revocation matching', () => {
    it('matches wildcard and hierarchical namespace patterns correctly', () => {
      expect(matchesNamespacePattern('*', 'any:action')).toBe(true);
      expect(matchesNamespacePattern('config:*', 'config:routes:set')).toBe(true);
      expect(matchesNamespacePattern('config:*', 'config:routes')).toBe(true);
      expect(matchesNamespacePattern('config:*', 'other:routes')).toBe(false);
      expect(matchesNamespacePattern('config:routes:set', 'config:routes:set')).toBe(true);
      expect(matchesNamespacePattern('config:routes:set', 'config:routes:get')).toBe(false);
    });

    it('matches revoke prefixes for recursive cascading revocation', () => {
      expect(matchesRevokePrefix('*', 'config:routes:*')).toBe(true);
      expect(matchesRevokePrefix('config:*', 'config:routes:*')).toBe(true);
      expect(matchesRevokePrefix('config:*', 'config:providers:gemini')).toBe(true);
      expect(matchesRevokePrefix('config:', 'config:routes:set')).toBe(true);
      expect(matchesRevokePrefix('config', 'config:routes')).toBe(true);
      expect(matchesRevokePrefix('tool:*', 'config:routes')).toBe(false);
    });
  });

  describe('Standing Grants and Cascading Revocation', () => {
    it('concedes standing grants and emits grant:conceded on the bus', () => {
      const concededEvents: unknown[] = [];
      bus.subscribe('grant:conceded', (payload) => {
        concededEvents.push(payload);
      });

      const grant = harness.concedeGrant({
        namespace: 'config:routes:*',
        scope: 'session',
        sessionId: 'sess-123',
        grantedBy: 'admin',
        riskLevel: 'medium',
      });

      expect(grant.grantId).toBeTruthy();
      expect(grant.namespace).toBe('config:routes:*');
      expect(grant.scope).toBe('session');
      expect(concededEvents).toHaveLength(1);
    });

    it('performs instant recursive cascading revocation with revokeNamespace', () => {
      const revokedEvents: unknown[] = [];
      bus.subscribe('grant:revoked', (payload) => {
        revokedEvents.push(payload);
      });

      harness.concedeGrant({
        namespace: 'config:routes:*',
        scope: 'always',
        grantedBy: 'admin',
        riskLevel: 'low',
      });
      harness.concedeGrant({
        namespace: 'config:providers:openrouter',
        scope: 'always',
        grantedBy: 'admin',
        riskLevel: 'low',
      });
      harness.concedeGrant({
        namespace: 'tool:terminal:run',
        scope: 'always',
        grantedBy: 'admin',
        riskLevel: 'low',
      });

      expect(harness.listActiveGrants()).toHaveLength(3);

      const revokedCount = harness.revokeNamespace('config:*');
      expect(revokedCount).toBe(2);
      expect(revokedEvents).toHaveLength(2);

      const remaining = harness.listActiveGrants();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].namespace).toBe('tool:terminal:run');
    });
  });

  describe('Posture TTL Caps & Risk Boundaries', () => {
    it('prohibits standing grants and duration leases for critical risk level', () => {
      expect(() => {
        harness.concedeGrant({
          namespace: 'system:shutdown',
          scope: 'session',
          grantedBy: 'admin',
          riskLevel: 'critical',
        });
      }).toThrow('Standing grants and duration leases are prohibited for risk level "critical".');
    });

    it('prohibits scope always for high risk actions', () => {
      expect(() => {
        harness.concedeGrant({
          namespace: 'secrets:export',
          scope: 'always',
          grantedBy: 'admin',
          riskLevel: 'high',
        });
      }).toThrow('Standing grants with scope "always" are prohibited for risk level "high".');
    });

    it('enforces maximum duration caps per risk level', () => {
      expect(RISK_MAX_DURATION_MINUTES.high).toBe(15);
      expect(RISK_MAX_DURATION_MINUTES.medium).toBe(120);
      expect(RISK_MAX_DURATION_MINUTES.safe).toBe(1440);

      expect(() => {
        harness.concedeGrant({
          namespace: 'config:sensitive:db',
          scope: 'duration',
          durationMinutes: 30,
          grantedBy: 'admin',
          riskLevel: 'high',
        });
      }).toThrow('Requested duration 30m exceeds maximum allowed 15m for risk level "high".');
    });
  });

  describe('Fail-Closed "other" Parser', () => {
    it('parses valid safe duration expressions up to posture limit', () => {
      const parsed = harness.parseOtherChoice('approve for 10 min', 'high');
      expect(parsed.resolved).toBe(true);
      expect(parsed.choice).toBe('allow');
      expect(parsed.scope).toBe('duration');
      expect(parsed.durationMinutes).toBe(10);
    });

    it('fails closed when duration exceeds posture limit', () => {
      const parsed = harness.parseOtherChoice('approve for 60 min', 'high');
      expect(parsed.resolved).toBe(false);
      expect(parsed.reason).toContain('exceeds maximum allowed cap of 15m');
    });

    it('parses session, always, and once keywords within allowed risk', () => {
      const sessionParsed = harness.parseOtherChoice('allow session', 'medium');
      expect(sessionParsed.resolved).toBe(true);
      expect(sessionParsed.choice).toBe('allow');
      expect(sessionParsed.scope).toBe('session');

      const denyParsed = harness.parseOtherChoice('reject', 'low');
      expect(denyParsed.resolved).toBe(true);
      expect(denyParsed.choice).toBe('deny');
      expect(denyParsed.scope).toBe('once');
    });

    it('fails closed and keeps proposal pending on ambiguous input', () => {
      const ambiguous = harness.parseOtherChoice('maybe I will allow later', 'medium');
      expect(ambiguous.resolved).toBe(false);
      expect(ambiguous.choice).toBe('other');
      expect(ambiguous.reason).toContain('Ambiguous freeform input');
    });
  });

  describe('Centralized Auto-Approval Evaluation', () => {
    it('auto-approves covered actions with an audit receipt', () => {
      harness.concedeGrant({
        namespace: 'config:routes:*',
        scope: 'session',
        sessionId: 'sess-abc',
        grantedBy: 'operator-1',
        riskLevel: 'medium',
      });

      const result = harness.evaluateAutoApproval({
        actionName: 'config:routes:code',
        sessionId: 'sess-abc',
        riskLevel: 'medium',
      });

      expect(result.autoApproved).toBe(true);
      expect(result.receipt).toBeDefined();
      expect(result.receipt?.choice).toBe('allow');
      expect(result.receipt?.scope).toBe('session');
      expect(result.receipt?.target).toBe('config:routes:code');
    });

    it('refuses auto-approval if session does not match or grant is missing', () => {
      harness.concedeGrant({
        namespace: 'config:routes:*',
        scope: 'session',
        sessionId: 'sess-abc',
        grantedBy: 'operator-1',
        riskLevel: 'medium',
      });

      const differentSession = harness.evaluateAutoApproval({
        actionName: 'config:routes:code',
        sessionId: 'sess-other',
        riskLevel: 'medium',
      });
      expect(differentSession.autoApproved).toBe(false);

      const unmatchedAction = harness.evaluateAutoApproval({
        actionName: 'system:reboot',
        sessionId: 'sess-abc',
        riskLevel: 'medium',
      });
      expect(unmatchedAction.autoApproved).toBe(false);
    });

    it('refuses auto-approval for critical risk level even if grant exists', () => {
      const result = harness.evaluateAutoApproval({
        actionName: 'system:critical',
        sessionId: 'sess-abc',
        riskLevel: 'critical',
      });
      expect(result.autoApproved).toBe(false);
      expect(result.reason).toContain('critical');
    });
  });

  describe('Surface Command Parser', () => {
    it('parses Telegram/CLI /approve commands with duration or scope', () => {
      const parsed = harness.parseSurfaceCommand({
        surface: 'telegram',
        rawInput: '/approve appr-42 10m',
      });
      expect(parsed.resolved).toBe(true);
      expect(parsed.approvalId).toBe('appr-42');
      expect(parsed.choice).toBe('allow');
      expect(parsed.scope).toBe('duration');
      expect(parsed.durationMinutes).toBe(10);
    });

    it('parses /deny command correctly', () => {
      const parsed = harness.parseSurfaceCommand({
        surface: 'cli',
        rawInput: '/deny appr-99',
      });
      expect(parsed.resolved).toBe(true);
      expect(parsed.approvalId).toBe('appr-99');
      expect(parsed.choice).toBe('deny');
    });
  });

  describe('OrderedApprovalQueue Adapter Parity across all scopes and decisions', () => {
    it('enqueues pending item and advances with once', () => {
      const item = harness.adaptQueueEnqueue({
        sessionId: 'sess-once',
        actionName: 'tool:file_write',
        summary: 'Write file once',
        riskLevel: 'medium',
      });
      expect(item.status).toBe('pending');

      const receipt = harness.adaptQueueAdvance(item.approvalId, 'once', 'operator-1');
      expect(receipt.choice).toBe('allow');
      expect(receipt.scope).toBe('once');
      expect(receipt.resolvedBy).toBe('operator-1');

      const queueReceipt = queue.getReceipt(item.approvalId);
      expect(queueReceipt?.status).toBe('approved');
      expect(queueReceipt?.choice).toBe('once');

      const harnessReceipt = harness.getReceipt(item.approvalId);
      expect(harnessReceipt?.choice).toBe('allow');
      expect(harnessReceipt?.scope).toBe('once');

      const auto = harness.evaluateAutoApproval({
        actionName: 'tool:file_write',
        sessionId: 'sess-once',
        riskLevel: 'medium',
      });
      expect(auto.autoApproved).toBe(false);
    });

    it('enqueues pending item and advances with session, enabling auto-approval in same session', () => {
      const item = harness.adaptQueueEnqueue({
        sessionId: 'sess-session',
        actionName: 'tool:db_query',
        summary: 'Query DB',
        riskLevel: 'medium',
      });
      expect(item.status).toBe('pending');

      const receipt = harness.adaptQueueAdvance(item.approvalId, 'session', 'operator-2');
      expect(receipt.choice).toBe('allow');
      expect(receipt.scope).toBe('session');

      const autoSame = harness.evaluateAutoApproval({
        actionName: 'tool:db_query',
        sessionId: 'sess-session',
        riskLevel: 'medium',
      });
      expect(autoSame.autoApproved).toBe(true);
      expect(autoSame.receipt?.scope).toBe('session');

      const autoOther = harness.evaluateAutoApproval({
        actionName: 'tool:db_query',
        sessionId: 'sess-other',
        riskLevel: 'medium',
      });
      expect(autoOther.autoApproved).toBe(false);

      const nextEnqueue = harness.adaptQueueEnqueue({
        sessionId: 'sess-session',
        actionName: 'tool:db_query',
        summary: 'Query DB again',
        riskLevel: 'medium',
      });
      expect(nextEnqueue.status).toBe('auto_approved');
    });

    it('enqueues pending item and advances with always, enabling auto-approval across sessions', () => {
      const item = harness.adaptQueueEnqueue({
        sessionId: 'sess-1',
        actionName: 'tool:calc',
        summary: 'Safe calculation',
        riskLevel: 'low',
      });

      const receipt = harness.adaptQueueAdvance(item.approvalId, 'always', 'operator-3');
      expect(receipt.choice).toBe('allow');
      expect(receipt.scope).toBe('always');

      const auto1 = harness.evaluateAutoApproval({
        actionName: 'tool:calc',
        sessionId: 'sess-1',
        riskLevel: 'low',
      });
      expect(auto1.autoApproved).toBe(true);

      const auto2 = harness.evaluateAutoApproval({
        actionName: 'tool:calc',
        sessionId: 'sess-completely-different',
        riskLevel: 'low',
      });
      expect(auto2.autoApproved).toBe(true);
      expect(auto2.receipt?.scope).toBe('always');

      const nextEnqueue = harness.adaptQueueEnqueue({
        sessionId: 'sess-different',
        actionName: 'tool:calc',
        summary: 'Safe calculation in other session',
        riskLevel: 'low',
      });
      expect(nextEnqueue.status).toBe('auto_approved');
    });

    it('enqueues pending item and advances with deny', () => {
      const item = harness.adaptQueueEnqueue({
        sessionId: 'sess-deny',
        actionName: 'tool:rm',
        summary: 'Remove file',
        riskLevel: 'high',
      });

      const receipt = harness.adaptQueueAdvance(item.approvalId, 'deny', 'operator-4', 'Dangerous command');
      expect(receipt.choice).toBe('deny');
      expect(receipt.scope).toBe('once');
      expect(receipt.reason).toBe('Dangerous command');

      const queueReceipt = queue.getReceipt(item.approvalId);
      expect(queueReceipt?.status).toBe('denied');
      expect(queueReceipt?.choice).toBe('deny');

      const auto = harness.evaluateAutoApproval({
        actionName: 'tool:rm',
        sessionId: 'sess-deny',
        riskLevel: 'high',
      });
      expect(auto.autoApproved).toBe(false);
    });
  });

  describe('ApprovalLeaseService and ApprovalCoordinator Adapters', () => {
    it('manages leases via adaptLeaseGrant, adaptLeaseEvaluate, and adaptLeaseRevoke', () => {
      const lease = harness.adaptLeaseGrant({
        subjectId: 'agent-1',
        workspaceId: 'ws-1',
        toolQualifiedName: 'mcp:filesystem:read',
        durationMinutes: 30,
        riskClass: 'medium',
        grantReason: 'Reading project docs',
      });

      expect(lease).toBeDefined();
      expect(lease.leaseId).toBeTruthy();
      expect(lease.subjectId).toBe('agent-1');

      const evaluation = harness.adaptLeaseEvaluate({
        subjectId: 'agent-1',
        workspaceId: 'ws-1',
        toolQualifiedName: 'mcp:filesystem:read',
        toolFingerprint: lease.toolFingerprint,
        riskClass: 'medium',
        operation: 'execute',
      });
      expect(evaluation.valid).toBe(true);

      harness.adaptLeaseRevoke(lease.leaseId, 'Revoked by admin');
      const revokedEval = harness.adaptLeaseEvaluate({
        subjectId: 'agent-1',
        workspaceId: 'ws-1',
        toolQualifiedName: 'mcp:filesystem:read',
        toolFingerprint: lease.toolFingerprint,
        riskClass: 'medium',
        operation: 'execute',
      });
      expect(revokedEval.valid).toBe(false);
    });

    it('enforces posture caps during adaptLeaseGrant', () => {
      expect(() =>
        harness.adaptLeaseGrant({
          subjectId: 'agent-1',
          workspaceId: 'ws-1',
          toolQualifiedName: 'dangerous:op',
          durationMinutes: 60,
          riskClass: 'high',
          grantReason: 'High risk action',
        }),
      ).toThrow(/Requested duration 60m exceeds maximum allowed 15m for risk level "high"/);
    });

    it('coordinates registrations, approvals, rejections, and dismissals via coordinator adapters', async () => {
      const approvedRefs: string[] = [];
      const rejectedRefs: string[] = [];

      const coordinator = new ApprovalCoordinator({
        findPendingApproval: (ref) => ({ run: { id: 'run-1' }, approval: { id: ref } }),
        approve: async (ref) => {
          approvedRefs.push(ref);
        },
        reject: async (ref) => {
          rejectedRefs.push(ref);
        },
        listRuns: () => [],
      });

      const harnessWithCoord = new UnifiedApprovalHarnessService({
        lifecycleBus: bus,
        queueService: queue,
        coordinator,
      });

      const reg = harnessWithCoord.adaptCoordinatorRegister({
        sessionId: 'sess-coord',
        ref: 'approval-run-1',
        title: 'Approve execution',
        risk: 'medium',
      });
      expect(reg.leaderRef).toBe('approval-run-1');

      coordinator.registerPendingMenu('web:chat-1', ['approval-run-1']);

      await harnessWithCoord.adaptCoordinatorApprove('approval-run-1', {
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'operator-coord',
      });
      expect(approvedRefs).toContain('approval-run-1');

      const receipt = harnessWithCoord.getReceipt('approval-run-1');
      expect(receipt?.choice).toBe('allow');
      expect(receipt?.resolvedBy).toBe('operator-coord');

      await harnessWithCoord.adaptCoordinatorReject('approval-run-2', {
        reason: 'Security violation',
        resolvedBy: 'security-lead',
      });
      expect(rejectedRefs).toContain('approval-run-2');
      const rejectReceipt = harnessWithCoord.getReceipt('approval-run-2');
      expect(rejectReceipt?.choice).toBe('deny');
      expect(rejectReceipt?.reason).toBe('Security violation');

      const dismissals = harnessWithCoord.adaptCoordinatorDismissals(['approval-run-1']);
      expect(dismissals).toHaveLength(1);
      expect(dismissals[0].chatId).toBe('chat-1');
    });
  });

  describe('Auto-Approval Consultation Methods', () => {
    describe('consultSkillAutoApproval', () => {
      it('prohibits auto-approval for critical risk level', () => {
        const result = harness.consultSkillAutoApproval({
          skillId: 'remote-shell',
          sourceUrl: 'https://skills.example/shell',
          riskLevel: 'critical',
        });
        expect(result.autoApproved).toBe(false);
        expect(result.reason).toContain('critical');
      });

      it('denies auto-approval when no grant exists', () => {
        const result = harness.consultSkillAutoApproval({
          skillId: 'web-search',
          sourceUrl: 'https://skills.example/search',
          riskLevel: 'low',
        });
        expect(result.autoApproved).toBe(false);
      });

      it('auto-approves when standing grant is active in harness', () => {
        harness.concedeGrant({
          namespace: 'skill:install:web-search',
          scope: 'session',
          sessionId: 'system',
          grantedBy: 'admin',
          riskLevel: 'low',
        });

        const result = harness.consultSkillAutoApproval({
          skillId: 'web-search',
          sourceUrl: 'https://skills.example/search',
          riskLevel: 'low',
        });
        expect(result.autoApproved).toBe(true);
        expect(result.receipt?.choice).toBe('allow');
      });
    });

    describe('consultTrustedOperator', () => {
      it('prohibits auto-approval for critical risk level', () => {
        const result = harness.consultTrustedOperator({
          actionName: 'db:drop',
          riskLevel: 'critical',
          operatorModeEnabled: true,
        });
        expect(result.autoApproved).toBe(false);
        expect(result.reason).toContain('critical');
      });

      it('requires explicit confirmation for mutations under high risk', () => {
        const result = harness.consultTrustedOperator({
          actionName: 'git:push-force',
          riskLevel: 'high',
          mutation: true,
          operatorModeEnabled: true,
        });
        expect(result.autoApproved).toBe(false);
      });

      it('auto-approves read-only actions when operator mode is enabled', () => {
        const result = harness.consultTrustedOperator({
          actionName: 'git:status',
          riskLevel: 'low',
          mutation: false,
          operatorModeEnabled: true,
        });
        expect(result.autoApproved).toBe(true);
        expect(result.receipt?.resolvedBy).toBe('trusted_operator');
        expect(result.receipt?.choice).toBe('allow');
      });
    });

    describe('consultWorkspaceTaskMandate', () => {
      it('denies when active mandate is absent or expired', () => {
        const noMandate = harness.consultWorkspaceTaskMandate({
          workspaceId: 'ws-1',
          operation: 'build',
          targetPath: '/code/src',
          activeMandate: null,
        });
        expect(noMandate.autoApproved).toBe(false);

        const expired = harness.consultWorkspaceTaskMandate({
          workspaceId: 'ws-1',
          operation: 'build',
          targetPath: '/code/src',
          activeMandate: {
            allowedOperations: ['build'],
            targetDirectories: ['/code/src'],
            expiresAt: '2020-01-01T00:00:00.000Z',
          },
        });
        expect(expired.autoApproved).toBe(false);
        expect(expired.reason).toContain('expired');
      });

      it('denies when operation is not allowed by active mandate', () => {
        const result = harness.consultWorkspaceTaskMandate({
          workspaceId: 'ws-1',
          operation: 'delete',
          targetPath: '/code/src',
          activeMandate: {
            allowedOperations: ['build', 'test'],
            targetDirectories: ['/code/src'],
            expiresAt: '2099-01-01T00:00:00.000Z',
          },
        });
        expect(result.autoApproved).toBe(false);
        expect(result.reason).toContain('not permitted');
      });

      it('auto-approves when operation is covered by active mandate', () => {
        const result = harness.consultWorkspaceTaskMandate({
          workspaceId: 'ws-1',
          operation: 'build',
          targetPath: '/code/src',
          activeMandate: {
            allowedOperations: ['build', 'test'],
            targetDirectories: ['/code/src'],
            expiresAt: '2099-01-01T00:00:00.000Z',
          },
        });
        expect(result.autoApproved).toBe(true);
        expect(result.receipt?.resolvedBy).toBe('workspace_task_mandate');
      });
    });

    describe('consultDeviceCapability', () => {
      it('prohibits critical risk capabilities', () => {
        const result = harness.consultDeviceCapability({
          nodeId: 'node-remote',
          capabilityId: 'kernel:reboot',
          riskLevel: 'critical',
          policyAllowedCapabilities: ['kernel:reboot'],
        });
        expect(result.autoApproved).toBe(false);
        expect(result.reason).toContain('critical');
      });

      it('denies capability not permitted in node policy', () => {
        const result = harness.consultDeviceCapability({
          nodeId: 'node-worker',
          capabilityId: 'camera:record',
          policyAllowedCapabilities: ['sensors:read'],
        });
        expect(result.autoApproved).toBe(false);
        expect(result.reason).toContain('not allowed');
      });

      it('auto-approves allowed capability for the node', () => {
        const result = harness.consultDeviceCapability({
          nodeId: 'node-worker',
          capabilityId: 'sensors:read',
          policyAllowedCapabilities: ['sensors:read', 'telemetry:send'],
        });
        expect(result.autoApproved).toBe(true);
        expect(result.receipt?.resolvedBy).toBe('device_policy:node-worker');
      });
    });
  });
});
