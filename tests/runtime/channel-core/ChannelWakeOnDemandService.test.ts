import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { ChannelWakeOnDemandService } from '../../../src/domain/channels/infrastructure/channel-core/ChannelWakeOnDemandService';;
import { ResidentDeploymentService } from '../../../src/domain/execution/resident/ResidentDeploymentService.js';
import { ZavorthExecutionBackendProviderService } from '../../../src/domain/execution/application/ZavorthExecutionBackendProviderService.js';

describe('Phase 14 F14.2: Wake-on-demand via Channel Webhook', () => {
  let tmpDir: string;
  let residentService: ResidentDeploymentService;

  beforeEach(() => {
    tmpDir = path.join(os.tmpdir(), `ztx-wake-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    residentService = new ResidentDeploymentService({ stateDir: tmpDir });
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('handles message directly when backend is already active', async () => {
    residentService.deploy({ provider: 'vps' });
    const wakeService = new ChannelWakeOnDemandService({ stateDir: tmpDir, residentService });

    const result = await wakeService.handleChannelIngress({
      channel: 'telegram',
      senderId: 'user-123',
      messageId: 'msg-001',
      content: 'Hello Zavorth!',
    });

    expect(result.handled).toBe(true);
    expect(result.wokenUp).toBe(false);
    expect(result.status).toBe('active');
    expect(result.residentStatus).toBe('live-resident');
  });

  it('awakens hibernated backend on inbound webhook, executing resume proof and restoring session context', async () => {
    residentService.deploy({ provider: 'fly' });
    residentService.hibernate();
    expect(residentService.getResidentStatus().status).toBe('hibernated');

    const wakeService = new ChannelWakeOnDemandService({ stateDir: tmpDir, residentService });

    const result = await wakeService.handleChannelIngress({
      channel: 'telegram',
      senderId: 'user-456',
      messageId: 'msg-wake-002',
      content: 'Run scheduled report',
      sessionId: 'session-prev-100',
    });

    expect(result.handled).toBe(true);
    expect(result.wokenUp).toBe(true);
    expect(result.status).toBe('resumed');
    expect(result.restoredSessionId).toBe('session-prev-100');
    expect(result.notificationMessage).toContain('awakened from hibernation');

    // Verify backend is now live
    expect(residentService.getResidentStatus().status).toBe('live-resident');
  });

  it('returns honest failure notification and durably queues task when wake fails (never lost)', async () => {
    residentService.deploy({ provider: 'render' });
    residentService.hibernate();

    // Mock failing backend provider service
    const failingBackendService = {
      certify: () => ({
        readiness: { liveReady: false },
      }),
    } as unknown as ZavorthExecutionBackendProviderService;

    const wakeService = new ChannelWakeOnDemandService({
      stateDir: tmpDir,
      residentService,
      backendProviderService: failingBackendService,
    });

    const result = await wakeService.handleChannelIngress({
      channel: 'slack',
      senderId: 'user-789',
      messageId: 'msg-fail-003',
      content: 'Important urgent task',
    });

    expect(result.handled).toBe(true);
    expect(result.wokenUp).toBe(false);
    expect(result.status).toBe('wake_failed');
    expect(result.notificationMessage).toContain('Honest alert');
    expect(result.notificationMessage).toContain('preserved safely');

    // Physical verification of durable queue
    const pending = wakeService.readPendingTasks();
    expect(pending.length).toBe(1);
    expect(pending[0].payload.content).toBe('Important urgent task');
    expect(pending[0].payload.senderId).toBe('user-789');
  });
});
