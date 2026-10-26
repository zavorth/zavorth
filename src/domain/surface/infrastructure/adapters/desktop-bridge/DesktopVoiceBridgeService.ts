import type { SpeechVoiceLivePlaneService } from '../../../../channels/application/SpeechVoiceLivePlaneService.js';
import {
  VoiceRealtimeDuplexSessionService,
  type VoiceDuplexSessionSnapshot,
} from '../../../../../domain/channels/voice/VoiceRealtimeDuplexSession.js';
import { logger } from '../../../../../logger.js';

export interface DesktopVoiceStatus {
  readonly ready: boolean;
  readonly activeSessionsCount: number;
  readonly targets: readonly {
    readonly id: string;
    readonly status: string;
    readonly capabilities: readonly string[];
  }[];
}

export class DesktopVoiceBridgeService {
  private readonly duplexService: VoiceRealtimeDuplexSessionService;

  constructor(
    private readonly speechLivePlane?: SpeechVoiceLivePlaneService | null,
    duplexService?: VoiceRealtimeDuplexSessionService | null,
  ) {
    this.duplexService = duplexService || new VoiceRealtimeDuplexSessionService();
  }

  public async getStatus(): Promise<DesktopVoiceStatus> {
    let targets: { id: string; status: string; capabilities: string[] }[] = [];

    if (this.speechLivePlane) {
      try {
        const snapshot = await this.speechLivePlane.buildSnapshot();
        targets = snapshot.entries.map((e) => ({
          id: e.targetId,
          status: e.status,
          capabilities: [...e.capabilities],
        }));
      } catch {
        targets = [];
      }
    }

    return {
      ready: true,
      activeSessionsCount: this.duplexService.listActive().length,
      targets,
    };
  }

  public async startSession(options?: { surface?: string; ttsEnabled?: boolean }): Promise<VoiceDuplexSessionSnapshot> {
    const snapshot = this.duplexService.start({
      surface: options?.surface || 'desktop',
      agentHandler: async (input) => ({ replyText: `Echo: ${input.agentText}` }),
    });

    logger.info(`[DesktopVoiceBridgeService] Started voice session: ${snapshot.sessionId}`);
    return snapshot;
  }

  public async endSession(sessionId: string): Promise<{ ok: boolean }> {
    const snapshot = this.duplexService.end(sessionId);
    if (!snapshot) {
      return { ok: false };
    }

    logger.info(`[DesktopVoiceBridgeService] Ended voice session: ${sessionId}`);
    return { ok: true };
  }

  public getSessionSnapshot(sessionId: string): VoiceDuplexSessionSnapshot | null {
    return this.duplexService.get(sessionId);
  }
}
