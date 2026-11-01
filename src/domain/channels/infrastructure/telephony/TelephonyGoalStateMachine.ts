import { createHash } from 'node:crypto';
import type { TelephonyProtocol } from './SovereignTelephonyDuplexPort.js';

export type TelephonyCallState =
  | 'initiating'
  | 'connected_greeting'
  | 'interlocutor_turn'
  | 'agent_turn'
  | 'barge_in'
  | 'verifying_checkpoint'
  | 'goal_achieved'
  | 'wrap_up'
  | 'terminated';

export interface TelephonyGoalCheckpoint {
  readonly id: string;
  readonly description: string;
  completed: boolean;
  completedAt?: number;
  evidence?: string;
}

export interface TelephonyCallConfig {
  readonly callId: string;
  readonly protocol: TelephonyProtocol;
  readonly from: string;
  readonly to: string;
  readonly goal: string;
  readonly checkpoints: readonly { id: string; description: string }[];
  readonly vadThresholdRms?: number;
  readonly onReplyAudio?: (chunk: Buffer) => void;
  readonly onPlaybackHalt?: () => void;
}

export interface TelephonyCallReceipt {
  readonly callId: string;
  readonly protocol: TelephonyProtocol;
  readonly from: string;
  readonly to: string;
  readonly goal: string;
  readonly goalStatus: 'achieved' | 'partial' | 'failed';
  readonly durationMs: number;
  readonly checkpointsCompleted: number;
  readonly totalCheckpoints: number;
  readonly bargeInCount: number;
  readonly receiptHash: string;
  readonly closedAt: string;
}

export class TelephonyGoalStateMachine {
  private state: TelephonyCallState = 'initiating';
  private readonly callId: string;
  private readonly protocol: TelephonyProtocol;
  private readonly from: string;
  private readonly to: string;
  private readonly goal: string;
  private readonly checkpoints: TelephonyGoalCheckpoint[];
  private readonly vadThresholdRms: number;
  private readonly onReplyAudio?: (chunk: Buffer) => void;
  private readonly onPlaybackHalt?: () => void;

  private startTime: number = Date.now();
  private endTime?: number;
  private bargeInCount = 0;
  private transcript: Array<{ speaker: 'agent' | 'caller'; text: string; time: number }> = [];

  public constructor(config: TelephonyCallConfig) {
    this.callId = config.callId;
    this.protocol = config.protocol;
    this.from = config.from;
    this.to = config.to;
    this.goal = config.goal;
    this.vadThresholdRms = config.vadThresholdRms ?? 1200; // RMS threshold for 16-bit PCM
    this.onReplyAudio = config.onReplyAudio;
    this.onPlaybackHalt = config.onPlaybackHalt;

    this.checkpoints = config.checkpoints.map((cp) => ({
      id: cp.id,
      description: cp.description,
      completed: false,
    }));
  }

  public getState(): TelephonyCallState {
    return this.state;
  }

  public getCheckpoints(): readonly TelephonyGoalCheckpoint[] {
    return this.checkpoints;
  }

  public getBargeInCount(): number {
    return this.bargeInCount;
  }

  public connect(): void {
    if (this.state !== 'initiating') return;
    this.state = 'connected_greeting';
  }

  public startAgentSpeaking(utteranceText?: string): void {
    if (this.state === 'terminated') return;
    this.state = 'agent_turn';
    if (utteranceText) {
      this.transcript.push({ speaker: 'agent', text: utteranceText, time: Date.now() });
    }
  }

  public startInterlocutorListening(): void {
    if (this.state === 'terminated') return;
    this.state = 'interlocutor_turn';
  }

  /**
   * Evaluates raw PCM16 8kHz incoming audio for voice activity (VAD) and immediate barge-in.
   */
  public async ingestIncomingPcm16Chunk(pcm16Chunk: Buffer): Promise<{ vadDetected: boolean; bargeInTriggered: boolean }> {
    if (this.state === 'terminated') {
      return { vadDetected: false, bargeInTriggered: false };
    }

    const rms = this.calculatePcm16Rms(pcm16Chunk);
    const vadDetected = rms >= this.vadThresholdRms;

    if (vadDetected && this.state === 'agent_turn') {
      // Acoustic barge-in: Interlocutor started speaking while agent was speaking!
      this.bargeInCount++;
      this.state = 'barge_in';

      // Instantly halt outgoing audio playback (< 50ms)
      if (this.onPlaybackHalt) {
        this.onPlaybackHalt();
      }

      // Switch immediately to interlocutor turn
      this.state = 'interlocutor_turn';
      return { vadDetected: true, bargeInTriggered: true };
    }

    return { vadDetected, bargeInTriggered: false };
  }

  public recordCallerUtterance(text: string): void {
    this.transcript.push({ speaker: 'caller', text, time: Date.now() });
  }

  public completeCheckpoint(checkpointId: string, evidence?: string): boolean {
    const cp = this.checkpoints.find((c) => c.id === checkpointId);
    if (!cp || cp.completed) return false;

    cp.completed = true;
    cp.completedAt = Date.now();
    cp.evidence = evidence;

    const allCompleted = this.checkpoints.every((c) => c.completed);
    if (allCompleted) {
      this.state = 'goal_achieved';
    } else {
      this.state = 'verifying_checkpoint';
    }

    return true;
  }

  public wrapUp(): void {
    if (this.state === 'terminated') return;
    this.state = 'wrap_up';
  }

  public terminate(): TelephonyCallReceipt {
    this.state = 'terminated';
    this.endTime = Date.now();

    const durationMs = Math.max(0, this.endTime - this.startTime);
    const completedCount = this.checkpoints.filter((c) => c.completed).length;
    const goalStatus =
      completedCount === this.checkpoints.length
        ? 'achieved'
        : completedCount > 0
        ? 'partial'
        : 'failed';

    const closedAt = new Date(this.endTime).toISOString();
    const receiptHash = createHash('sha256')
      .update(`${this.callId}:${this.protocol}:${goalStatus}:${this.bargeInCount}:${closedAt}`)
      .digest('hex');

    return {
      callId: this.callId,
      protocol: this.protocol,
      from: this.from,
      to: this.to,
      goal: this.goal,
      goalStatus,
      durationMs,
      checkpointsCompleted: completedCount,
      totalCheckpoints: this.checkpoints.length,
      bargeInCount: this.bargeInCount,
      receiptHash,
      closedAt,
    };
  }

  private calculatePcm16Rms(chunk: Buffer): number {
    if (chunk.length < 2) return 0;
    const sampleCount = Math.floor(chunk.length / 2);
    let sumSquares = 0;

    for (let i = 0; i < sampleCount; i++) {
      const sample = chunk.readInt16LE(i * 2);
      sumSquares += sample * sample;
    }

    return Math.sqrt(sumSquares / sampleCount);
  }
}
