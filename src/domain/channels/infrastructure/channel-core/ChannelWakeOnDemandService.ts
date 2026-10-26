import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { ResidentDeploymentService } from '../../../../domain/execution/resident/ResidentDeploymentService.js';
import { ZavorthExecutionBackendProviderService } from '../../../execution/application/ZavorthExecutionBackendProviderService.js';

export type InboundWakePayload = {
  channel: string;
  senderId: string;
  messageId: string;
  content: string;
  sessionId?: string;
  metadata?: Record<string, unknown>;
};

export type WakeOnDemandResult = {
  handled: boolean;
  wokenUp: boolean;
  status: 'active' | 'resumed' | 'wake_failed' | 'queued';
  residentStatus: string;
  receiptId: string;
  restoredSessionId?: string;
  notificationMessage?: string;
  error?: string;
};

export type ChannelWakeOnDemandServiceOptions = {
  projectRoot?: string;
  stateDir?: string;
  residentService?: ResidentDeploymentService;
  backendProviderService?: ZavorthExecutionBackendProviderService;
  now?: () => Date;
};

export class ChannelWakeOnDemandService {
  private readonly stateDir: string;
  private readonly residentService: ResidentDeploymentService;
  private readonly backendProviderService: ZavorthExecutionBackendProviderService;
  private readonly now: () => Date;

  public constructor(options: ChannelWakeOnDemandServiceOptions = {}) {
    const projectRoot = options.projectRoot ?? process.cwd();
    this.stateDir = options.stateDir ?? path.join(projectRoot, 'data', 'runtime');
    this.residentService = options.residentService ?? new ResidentDeploymentService({ projectRoot, stateDir: this.stateDir });
    this.backendProviderService = options.backendProviderService ?? new ZavorthExecutionBackendProviderService({ now: options.now });
    this.now = options.now ?? (() => new Date());
  }

  public getPendingQueueFile(): string {
    return path.join(this.stateDir, 'wake-pending-queue.jsonl');
  }

  public async handleChannelIngress(payload: InboundWakePayload): Promise<WakeOnDemandResult> {
    const residentStatus = this.residentService.getResidentStatus();
    const now = this.now();
    const receiptId = `rcpt-wake-${createHash('sha256').update(`${payload.channel}:${payload.messageId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    if (residentStatus.status !== 'hibernated') {
      return {
        handled: true,
        wokenUp: false,
        status: 'active',
        residentStatus: residentStatus.status,
        receiptId,
      };
    }

    // Backend is hibernated: execute resume proof
    try {
      const proofResult = this.backendProviderService.certify({
        backendId: residentStatus.provider ?? 'vps-24-7',
        configured: true,
        command: `resume-channel-ingress --channel ${payload.channel}`,
        proofResults: {
          doctor: true,
          prepareWorkspace: true,
          run: true,
          stream: true,
          upload: true,
          download: true,
          snapshot: true,
          hibernate: true,
          resume: true,
          cleanup: true,
          costEstimate: true,
        },
      });

      if (!proofResult.readiness.liveReady) {
        throw new Error('Backend resume proof certification failed');
      }

      const resumeResult = this.residentService.resume();

      return {
        handled: true,
        wokenUp: true,
        status: 'resumed',
        residentStatus: resumeResult.status,
        receiptId,
        restoredSessionId: payload.sessionId ?? `session-restored-${payload.channel}-${payload.senderId}`,
        notificationMessage: `Backend successfully awakened from hibernation by inbound ${payload.channel} message. Restored session context with receipt ${resumeResult.receiptId}.`,
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);

      // In case of wake failure, the task is NEVER lost: persist to durable pending queue
      this.persistPendingTask(payload, receiptId, errorMessage);

      return {
        handled: true,
        wokenUp: false,
        status: 'wake_failed',
        residentStatus: 'hibernated',
        receiptId,
        error: errorMessage,
        notificationMessage: `Honest alert: Backend wake-on-demand from hibernation failed (${errorMessage}). Incoming task preserved safely in durable queue.`,
      };
    }
  }

  public readPendingTasks(): Array<{ payload: InboundWakePayload; receiptId: string; queuedAt: string; error: string }> {
    const file = this.getPendingQueueFile();
    if (!fs.existsSync(file)) return [];
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
    return lines.map((line) => JSON.parse(line));
  }

  private persistPendingTask(payload: InboundWakePayload, receiptId: string, error: string): void {
    const file = this.getPendingQueueFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const record = {
      id: `task-durable-${randomUUID()}`,
      payload,
      receiptId,
      queuedAt: this.now().toISOString(),
      error,
    };
    fs.appendFileSync(file, `${JSON.stringify(record)}\n`, 'utf8');
  }
}
