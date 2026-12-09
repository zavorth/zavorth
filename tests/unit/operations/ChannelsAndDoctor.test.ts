import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ChannelAutoReplyPolicyService } from '../../../src/domain/channels/application/ChannelAutoReplyPolicyService.js';
import { UnifiedSystemDoctorService } from '../../../src/application/services/UnifiedSystemDoctorService.js';

describe('Wave 5D — Channels Auto-Reply Policy & Unified System Doctor', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wave5d-'));

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  test('enforces owner authority, quiet hours, rate limits, and semantic evaluator in ChannelAutoReplyPolicyService', async () => {
    let clock = Date.UTC(2026, 5, 10, 23, 0, 0); // 23:00 UTC
    const policy = new ChannelAutoReplyPolicyService({
      now: () => clock,
      semanticEvaluator: async (event) => ({
        shouldReply: event.text.includes('urgent'),
        reason: event.text.includes('urgent') ? 'semantic-urgent' : 'semantic-skip',
      }),
    });

    policy.setRule({
      channelId: 'chat-ops',
      mode: 'owner_only',
      allowedOwnerIds: ['owner-1'],
    });

    const nonOwner = await policy.evaluate({
      channelId: 'chat-ops',
      conversationId: 'conv-1',
      senderId: 'guest-99',
      text: 'hello',
    });
    expect(nonOwner.allowReply).toBe(false);
    expect(nonOwner.reason).toBe('owner-authority-required');

    const owner = await policy.evaluate({
      channelId: 'chat-ops',
      conversationId: 'conv-1',
      senderId: 'owner-1',
      text: 'status report',
    });
    expect(owner.allowReply).toBe(true);
    expect(owner.isOwner).toBe(true);

    // Quiet hours + semantic evaluator on mentions_only channel
    policy.setRule({
      channelId: 'community',
      mode: 'mentions_only',
      minIntervalMs: 60_000,
      quietHours: { startHour: 22, endHour: 6 },
    });

    const duringQuiet = await policy.evaluate({
      channelId: 'community',
      conversationId: 'room-1',
      senderId: 'member-1',
      mentionsAgent: true,
      text: 'ping',
    });
    expect(duringQuiet.allowReply).toBe(false);
    expect(duringQuiet.reason).toBe('quiet-hours-active');

    // Move to 12:00 UTC (outside quiet hours)
    clock = Date.UTC(2026, 5, 10, 12, 0, 0);
    const semanticApproved = await policy.evaluate({
      channelId: 'community',
      conversationId: 'room-1',
      senderId: 'member-1',
      mentionsAgent: false,
      text: 'urgent outage detected',
    });
    expect(semanticApproved.allowReply).toBe(true);

    // Immediate follow-up within 60s rate limit is throttled
    const rateLimited = await policy.evaluate({
      channelId: 'community',
      conversationId: 'room-1',
      senderId: 'member-1',
      mentionsAgent: true,
      text: 'another message',
    });
    expect(rateLimited.allowReply).toBe(false);
    expect(rateLimited.reason).toBe('conversation-rate-limited');
  });

  test('UnifiedSystemDoctorService aggregates canonical storage, security, and custom checks', async () => {
    const doctor = new UnifiedSystemDoctorService({
      workspaceRoot: tempRoot,
      dataDir: path.join(tempRoot, 'data'),
    });
    doctor.registerCheck(() => ({
      id: 'channels.probe',
      category: 'channels',
      status: 'healthy',
      summary: 'All configured channel gateways responsive.',
    }));

    const report = await doctor.runDiagnostics();
    expect(report.overallStatus).toBe('healthy');
    expect(report.healthyCount).toBe(4);
    expect(report.unhealthyCount).toBe(0);
    expect(report.checks.map((c) => c.id)).toContain('security.egressNetPolicy');
    expect(report.checks.map((c) => c.id)).toContain('channels.probe');
  });
});
