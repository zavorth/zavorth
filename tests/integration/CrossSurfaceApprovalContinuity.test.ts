import { CentralChannelRuntimeService } from '../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type { CanonicalApprovalIntent } from '../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import { ActorRegistryService } from '../../src/application/actors/ActorRegistryService.js';
import { ActorSqliteStore } from '../../src/infrastructure/actors/ActorSqliteStore.js';
import { defaultChannelDeliveryLedgerService } from '../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { defaultChannelGatewayRegistry } from '../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';

describe('Cross-Surface Approval Continuity & Transport Truth', () => {
  let actorStore: ActorSqliteStore;
  let actorRegistry: ActorRegistryService;
  let runtime: CentralChannelRuntimeService;

  beforeEach(() => {
    // In-memory SQLite store for actor identity mesh
    actorStore = new ActorSqliteStore(':memory:');
    actorRegistry = new ActorRegistryService(actorStore);
    runtime = new CentralChannelRuntimeService({
      actorRegistry,
    });
  });

  afterEach(() => {
    actorStore.close();
  });

  describe('Canonical Approval Lifecycle & Cross-Surface Resolution', () => {
    it('creates canonical pending approval in ledger and allows cross-surface resolution from terminal or web', async () => {
      const highRiskIntent: CanonicalApprovalIntent = {
        intentId: 'approval-deploy-prod-001',
        actionName: 'deploy_production_cluster',
        summary: 'Deploy updated microservices to production region us-east-1',
        riskLevel: 9,
        requiresApproval: true,
        requestedBy: {
          actorId: 'act_user_123',
          channelUserId: 'operator_456',
          surface: 'matrix-chat',
          roles: ['operator'],
        },
      };

      // 1. Initial resolution attempt marks as pending and records in ledger
      const initialResolution = await runtime.resolveApproval(highRiskIntent);
      expect(initialResolution.approved).toBe(false);
      expect(initialResolution.reason).toContain('Approval pending across surfaces');

      // 2. Verify pending approval is listed in runtime cross-surface pool
      const pendingList = runtime.getPendingApprovals();
      expect(pendingList.some((p) => p.intentId === 'approval-deploy-prod-001')).toBe(true);

      // 3. Verify ledger records pending status
      const recentDeliveries = defaultChannelDeliveryLedgerService.getRecentDeliveries(20);
      const pendingLedgerEntry = recentDeliveries.find((d) => d.id === 'approval-deploy-prod-001');
      expect(pendingLedgerEntry).toBeDefined();
      expect(pendingLedgerEntry?.status).toBe('pending');
      expect(pendingLedgerEntry?.confirmedDelivery).toBe(false);

      // 4. Resolve pending approval from a different surface (e.g. terminal / zavorth attach)
      const resolved = await runtime.resolvePendingApproval('approval-deploy-prod-001', {
        approved: true,
        resolvedBy: 'terminal:root_admin',
        reason: 'Authorized via interactive terminal prompt',
      });

      expect(resolved).toBeDefined();
      expect(resolved?.approved).toBe(true);
      expect(resolved?.resolvedBy).toBe('terminal:root_admin');

      // 5. Verify pending list no longer contains the resolved intent
      expect(runtime.getPendingApprovals().some((p) => p.intentId === 'approval-deploy-prod-001')).toBe(false);

      // 6. Verify ledger updated to confirmed delivery ('sent')
      const updatedEntry = defaultChannelDeliveryLedgerService.getRecentDeliveries(20).find((d) => d.id === 'approval-deploy-prod-001');
      expect(updatedEntry?.status).toBe('sent');
      expect(updatedEntry?.confirmedDelivery).toBe(true);
      expect(updatedEntry?.reason).toContain('Authorized via interactive terminal prompt');
    });

    it('auto-approves low-risk actions when requested by an authenticated owner', async () => {
      // Register owner in actor registry
      const owner = actorRegistry.registerOwner({
        surface: 'matrix-chat',
        platformActorRef: 'owner_dev_789',
        displayName: 'Lead System Architect',
      });

      const lowRiskIntent: CanonicalApprovalIntent = {
        intentId: 'approval-read-config-002',
        actionName: 'view_public_configuration',
        summary: 'View public routing endpoints',
        riskLevel: 2,
        requiresApproval: true,
        requestedBy: {
          actorId: owner.actorId,
          channelUserId: 'owner_dev_789',
          surface: 'matrix-chat',
          roles: ['owner'],
        },
      };

      const result = await runtime.resolveApproval(lowRiskIntent);
      expect(result.approved).toBe(true);
      expect(result.reason).toContain('Auto-approved for owner');
      expect(result.resolvedBy).toBe(owner.actorId);

      // Verify recorded as delivered / sent in ledger
      const ledgerEntry = defaultChannelDeliveryLedgerService
        .getRecentDeliveries(20)
        .find((d) => d.id === 'approval-read-config-002');
      expect(ledgerEntry?.status).toBe('sent');
      expect(ledgerEntry?.confirmedDelivery).toBe(true);
    });
  });

  describe('Transport Truth Enforcement', () => {
    it('honestly reports degraded outbox mode when no live bridge consumer exists', async () => {
      // Register a degraded descriptor in ChannelGatewayRegistry
      defaultChannelGatewayRegistry.registerPlatformDescriptor({
        id: 'legacy-sms-outbox',
        label: 'Legacy SMS Outbox',
        isPublicSurface: false,
        maxMessageLength: 160,
        supportsMedia: false,
        supportsInteractiveApprovals: false,
        probeReadiness: async () => ({
          ready: false,
          status: 'warn',
          mode: 'degraded',
          reason: 'file-outbox only, no live bridge consumer',
        }),
      });

      const receipt = await runtime.deliverOutbound({
        channelId: 'legacy-sms-outbox',
        target: '+15550199',
        message: 'Security verification code: 994821',
      });

      // Transport truth: must NOT report ok: true or fake delivered status!
      expect(receipt.ok).toBe(false);
      expect(receipt.status).toBe('pending');
      expect(receipt.transport).toBe('local-outbox');
      expect(receipt.confirmedDelivery).toBe(false);
      expect(receipt.error).toContain('file-outbox only');
    });
  });
});
