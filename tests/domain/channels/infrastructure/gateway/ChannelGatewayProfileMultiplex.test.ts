import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  defaultChannelGatewayRegistry,
  type ServedProfileDescriptor,
} from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import {
  CentralChannelRuntimeService,
  type CentralAgentOrchestratorPort,
} from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type {
  CanonicalChannelEvent,
  CanonicalApprovalIntent,
} from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import { defaultChannelDeliveryLedgerService } from '../../../../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { SessionPersistenceStore } from '../../../../../src/domain/execution/infrastructure/sessions/SessionPersistenceStore.js';
import { buildZavorthDoctorPremiumSnapshot } from '../../../../../src/presentation/cli/doctor/ZavorthDoctorCheckRegistry.js';
import { handleZavorthChannelsCliCommand } from '../../../../../src/presentation/cli/commands/ZavorthChannelsCliCommand.js';

describe('ChannelGatewayProfileMultiplex (F17.1)', () => {
  const partnerProfile: ServedProfileDescriptor = {
    id: 'partner-ops',
    label: 'Partner Ops Profile',
    description: 'External operations team tenant',
    rbacRole: 'operator',
    allowedChannels: ['telegram'],
  };

  beforeAll(() => {
    defaultChannelGatewayRegistry.registerServedProfile(partnerProfile);
  });

  afterAll(() => {
    defaultChannelGatewayRegistry.unregisterServedProfile('partner-ops');
  });

  describe('Gateway Profile Registry & RBAC Readiness', () => {
    it('initializes default profile with owner role', () => {
      const defaultProfile = defaultChannelGatewayRegistry.resolveServedProfile('default');
      expect(defaultProfile).not.toBeNull();
      expect(defaultProfile?.rbacRole).toBe('owner');
      expect(defaultChannelGatewayRegistry.hasServedProfile('default')).toBe(true);
    });

    it('prohibits unregistering the default profile', () => {
      const unreg = defaultChannelGatewayRegistry.unregisterServedProfile('default');
      expect(unreg).toBe(false);
      expect(defaultChannelGatewayRegistry.hasServedProfile('default')).toBe(true);
    });

    it('probes profile readiness enforcing RBAC channel restrictions', async () => {
      const tgReadiness = await defaultChannelGatewayRegistry.probeProfileReadiness('partner-ops', 'telegram');
      expect(tgReadiness).toBeDefined();

      const waReadiness = await defaultChannelGatewayRegistry.probeProfileReadiness('partner-ops', 'whatsapp');
      expect(waReadiness.ready).toBe(false);
      expect(waReadiness.status).toBe('warn');
      expect(waReadiness.reason).toContain('not permitted for profile');
    });

    it('fails gracefully when probing readiness for non-existent profile', async () => {
      const unknownReadiness = await defaultChannelGatewayRegistry.probeProfileReadiness('non-existent', 'telegram');
      expect(unknownReadiness.ready).toBe(false);
      expect(unknownReadiness.status).toBe('fail');
      expect(unknownReadiness.reason).toContain('not registered');
    });
  });

  describe('Dual-Live Profile Session Multiplexing & Isolation', () => {
    it('isolates session keys and contexts between dual-live profiles for identical chatId and channel', async () => {
      const recordedSessions: Array<{ sessionId: string; profileId?: string | null }> = [];

      const mockOrchestrator: CentralAgentOrchestratorPort = {
        processMessage: jest.fn().mockImplementation(async (context) => {
          recordedSessions.push({ sessionId: context.sessionId });
          return {
            text: `Reply for session ${context.sessionId}`,
          };
        }),
      };

      const runtime = new CentralChannelRuntimeService({
        orchestrator: mockOrchestrator,
      });

      const eventProfileDefault: CanonicalChannelEvent = {
        eventId: 'evt-default-1',
        channelId: 'telegram',
        surface: 'telegram',
        profileId: 'default',
        chatId: 'shared-room-42',
        actor: {
          actorId: 'user-alice',
          channelUserId: 'tg-alice',
          surface: 'telegram',
          roles: ['user'],
        },
        message: { text: 'Hello from Default Profile' },
        timestamp: new Date().toISOString(),
      };

      const eventProfilePartner: CanonicalChannelEvent = {
        eventId: 'evt-partner-1',
        channelId: 'telegram',
        surface: 'telegram',
        profileId: 'partner-ops',
        chatId: 'shared-room-42',
        actor: {
          actorId: 'user-bob',
          channelUserId: 'tg-bob',
          surface: 'telegram',
          roles: ['user'],
        },
        message: { text: 'Hello from Partner Ops Profile' },
        timestamp: new Date().toISOString(),
      };

      const resDefault = await runtime.receiveCanonicalEvent(eventProfileDefault);
      const resPartner = await runtime.receiveCanonicalEvent(eventProfilePartner);

      expect(resDefault.handled).toBe(true);
      expect(resPartner.handled).toBe(true);

      // Session IDs must be distinct despite identical channel and chatId
      expect(recordedSessions[0].sessionId).toBe('telegram:shared-room-42');
      expect(recordedSessions[1].sessionId).toBe('partner-ops:telegram:shared-room-42');
      expect(recordedSessions[0].sessionId).not.toEqual(recordedSessions[1].sessionId);
    });

    it('blocks ingress on channels prohibited by profile RBAC policy', async () => {
      const runtime = new CentralChannelRuntimeService();

      const eventProhibited: CanonicalChannelEvent = {
        eventId: 'evt-denied-1',
        channelId: 'whatsapp',
        surface: 'whatsapp',
        profileId: 'partner-ops',
        chatId: 'group-100',
        actor: {
          actorId: 'user-charlie',
          channelUserId: 'wa-charlie',
          surface: 'whatsapp',
          roles: ['user'],
        },
        message: { text: 'Forbidden message' },
        timestamp: new Date().toISOString(),
      };

      const result = await runtime.receiveCanonicalEvent(eventProhibited);
      expect(result.handled).toBe(false);
      expect(result.status).toBe('skipped');
      expect(result.error).toContain('not permitted for profile "partner-ops" by RBAC policy');
    });

    it('blocks outbound delivery on channels prohibited by profile RBAC policy', async () => {
      const runtime = new CentralChannelRuntimeService();

      const delivery = await runtime.deliverOutbound({
        channelId: 'whatsapp',
        profileId: 'partner-ops',
        target: '+1234567890',
        message: 'Outbound forbidden test',
      });

      expect(delivery.ok).toBe(false);
      expect(delivery.status).toBe('failed');
      expect(delivery.reason).toBe('rbac-denied');
      expect(delivery.error).toContain('not permitted for profile');
    });
  });

  describe('Pending Approvals Profile Isolation', () => {
    it('partitions pending approvals so profiles cannot see or resolve each other intents', async () => {
      const runtime = new CentralChannelRuntimeService();

      const intentDefault: CanonicalApprovalIntent = {
        intentId: 'appr-default-1',
        profileId: 'default',
        actionName: 'deploy_production',
        summary: 'Deploy main application',
        requestedBy: {
          actorId: 'alice',
          channelUserId: 'tg-alice',
          surface: 'telegram',
          roles: ['admin'],
        },
        riskLevel: 8,
        requiresApproval: true,
      };

      const intentPartner: CanonicalApprovalIntent = {
        intentId: 'appr-partner-1',
        profileId: 'partner-ops',
        actionName: 'restart_container',
        summary: 'Restart worker instance',
        requestedBy: {
          actorId: 'bob',
          channelUserId: 'tg-bob',
          surface: 'telegram',
          roles: ['operator'],
        },
        riskLevel: 7,
        requiresApproval: true,
      };

      await runtime.resolveApproval(intentDefault);
      await runtime.resolveApproval(intentPartner);

      // Verify listing partitioned by profile
      const defaultApprovals = runtime.getPendingApprovals('default');
      const partnerApprovals = runtime.getPendingApprovals('partner-ops');

      expect(defaultApprovals.map((a) => a.intentId)).toEqual(['appr-default-1']);
      expect(partnerApprovals.map((a) => a.intentId)).toEqual(['appr-partner-1']);

      // Profile A cannot resolve Profile B's approval
      const crossResolution = await runtime.resolvePendingApproval(
        'appr-partner-1',
        { approved: true, reason: 'Unauthorized cross attempt' },
        'default',
      );
      expect(crossResolution).toBeNull();

      // Ensure intent remains pending in partner-ops
      expect(runtime.getPendingApprovals('partner-ops').length).toBe(1);

      // Profile B resolves its own intent
      const properResolution = await runtime.resolvePendingApproval(
        'appr-partner-1',
        { approved: true, resolvedBy: 'operator-bob' },
        'partner-ops',
      );
      expect(properResolution?.approved).toBe(true);
      expect(properResolution?.resolvedBy).toBe('operator-bob');
      expect(runtime.getPendingApprovals('partner-ops').length).toBe(0);
      // Default profile approval remains intact
      expect(runtime.getPendingApprovals('default').length).toBe(1);

      // Clean up default approval
      await runtime.resolvePendingApproval('appr-default-1', { approved: false }, 'default');
    });
  });

  describe('Ledger Profile Scoping', () => {
    it('records and queries deliveries with profile isolation', () => {
      const entry1 = defaultChannelDeliveryLedgerService.record({
        channel: 'telegram',
        profileId: 'default',
        target: 'chat-1',
        status: 'sent',
        confirmedDelivery: true,
      });

      const entry2 = defaultChannelDeliveryLedgerService.record({
        channel: 'telegram',
        profileId: 'partner-ops',
        target: 'chat-2',
        status: 'sent',
        confirmedDelivery: true,
      });

      const defaultDeliveries = defaultChannelDeliveryLedgerService.getDeliveriesByProfile('default', 10);
      const partnerDeliveries = defaultChannelDeliveryLedgerService.getDeliveriesByProfile('partner-ops', 10);

      expect(defaultDeliveries.some((d) => d.id === entry1.id)).toBe(true);
      expect(defaultDeliveries.some((d) => d.id === entry2.id)).toBe(false);

      expect(partnerDeliveries.some((d) => d.id === entry2.id)).toBe(true);
      expect(partnerDeliveries.some((d) => d.id === entry1.id)).toBe(false);
    });
  });

  describe('SessionPersistenceStore Profile Partitioning', () => {
    let tmpDir: string;
    let store: SessionPersistenceStore;

    beforeEach(async () => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-session-profile-test-'));
      store = new SessionPersistenceStore({ dbPath: path.join(tmpDir, 'sessions.sqlite') });
      await store.initialize();
    });

    afterEach(() => {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('persists and lists sessions partitioned by profileId', async () => {
      await store.saveSession({
        id: 'session-def-1',
        profileId: 'default',
        status: 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        workspace: 'ws-default',
        model: 'model-a',
        messageCount: 5,
        tokenUsage: { input: 100, output: 50 },
        metadata: {},
      });

      await store.saveSession({
        id: 'session-partner-1',
        profileId: 'partner-ops',
        status: 'idle',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        workspace: 'ws-partner',
        model: 'model-b',
        messageCount: 2,
        tokenUsage: { input: 40, output: 20 },
        metadata: {},
      });

      const defaultSessions = await store.listSessionsByProfile('default');
      const partnerSessions = await store.listSessionsByProfile('partner-ops');

      expect(defaultSessions.length).toBe(1);
      expect(defaultSessions[0].id).toBe('session-def-1');
      expect(defaultSessions[0].profileId).toBe('default');

      expect(partnerSessions.length).toBe(1);
      expect(partnerSessions[0].id).toBe('session-partner-1');
      expect(partnerSessions[0].profileId).toBe('partner-ops');
    });
  });

  describe('Doctor & CLI Matrix Integration', () => {
    it('certifies served profiles alongside platform checks in Doctor', async () => {
      const doctorReport = buildZavorthDoctorPremiumSnapshot({
        projectRoot: process.cwd(),
      });

      const partnerChecks = doctorReport.checks.filter((c) => c.id.includes('partner-ops'));
      expect(partnerChecks.length).toBeGreaterThan(0);
      expect(partnerChecks[0].title).toContain('[profile: Partner Ops Profile]');
    });

    it('renders Profile × Channel matrix in zavorth channels status --json', async () => {
      const outputLines: string[] = [];
      const mockWriter = {
        line: (text?: string) => {
          if (text) outputLines.push(text);
        },
        error: (text?: string) => {
          if (text) outputLines.push(text);
        },
      };

      const result = await handleZavorthChannelsCliCommand({
        args: ['status'],
        flags: { json: true },
        writer: mockWriter,
      });

      expect(result.ok).toBe(true);
      expect(outputLines.length).toBe(1);

      const matrix = JSON.parse(outputLines[0]) as Array<{
        profileId: string;
        id: string;
        rbacRole: string;
      }>;

      expect(Array.isArray(matrix)).toBe(true);
      expect(matrix.some((m) => m.profileId === 'default')).toBe(true);
      expect(matrix.some((m) => m.profileId === 'partner-ops')).toBe(true);
      expect(matrix.some((m) => m.profileId === 'partner-ops' && m.id === 'telegram')).toBe(true);
    });
  });
});
