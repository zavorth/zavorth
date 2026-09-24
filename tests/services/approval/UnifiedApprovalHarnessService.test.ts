import {
  UnifiedApprovalHarnessService,
  RISK_MAX_DURATION_MINUTES,
  matchesNamespacePattern,
  matchesRevokePrefix,
} from '../../../src/services/approval/UnifiedApprovalHarnessService.js';
import { SystemLifecycleBus } from '../../../src/services/lifecycle/SystemLifecycleBus.js';
import { OrderedApprovalQueueService } from '../../../src/application/governance/OrderedApprovalQueueService.js';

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

  describe('OrderedApprovalQueue Adapter Parity', () => {
    it('enqueues pending item and registers it in harness', () => {
      const item = harness.adaptQueueEnqueue({
        sessionId: 'sess-1',
        actionName: 'tool:exec',
        summary: 'Run exec tool',
        riskLevel: 'medium',
      });

      expect(item.status).toBe('pending');
      expect(item.approvalId).toBeTruthy();

      const receipt = harness.adaptQueueAdvance(item.approvalId, 'session', 'admin-user');
      expect(receipt.choice).toBe('allow');
      expect(receipt.scope).toBe('session');
      expect(receipt.resolvedBy).toBe('admin-user');

      // The standing grant is now active for this session
      const auto = harness.evaluateAutoApproval({
        actionName: 'tool:exec',
        sessionId: 'sess-1',
        riskLevel: 'medium',
      });
      expect(auto.autoApproved).toBe(true);
    });
  });
});
