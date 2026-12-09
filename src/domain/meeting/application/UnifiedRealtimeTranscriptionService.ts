import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export const StartTranscriptionSessionSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  source: z.enum(['live-talk', 'meeting', 'microphone', 'system-audio']).default('microphone'),
  language: z.string().min(2).max(16).default('auto'),
  providerId: z.string().min(1).default('local-whisper'),
});

export interface TranscriptSegment {
  readonly id: string;
  readonly speaker: string;
  readonly text: string;
  readonly isFinal: boolean;
  readonly confidence: number | null;
  readonly timestamp: string;
}

export interface RealtimeTranscriptionSession {
  readonly id: string;
  readonly title: string;
  readonly source: 'live-talk' | 'meeting' | 'microphone' | 'system-audio';
  readonly language: string;
  readonly providerId: string;
  readonly status: 'active' | 'stopped';
  readonly startedAt: string;
  readonly stoppedAt: string | null;
  readonly segments: readonly TranscriptSegment[];
}

/**
 * Unified Realtime Transcription Hub unifying Live Talk, Meetings, and local audio capture
 * under one provider-agnostic session lifecycle.
 */
export class UnifiedRealtimeTranscriptionService {
  private readonly sessions = new Map<string, {
    id: string;
    title: string;
    source: 'live-talk' | 'meeting' | 'microphone' | 'system-audio';
    language: string;
    providerId: string;
    status: 'active' | 'stopped';
    startedAt: string;
    stoppedAt: string | null;
    segments: TranscriptSegment[];
  }>();

  public startSession(rawInput: unknown = {}): RealtimeTranscriptionSession {
    const input = StartTranscriptionSessionSchema.parse(rawInput);
    const id = `tx_${randomUUID().slice(0, 10)}`;
    const session = {
      id,
      title: input.title ?? `Live Session (${input.source})`,
      source: input.source,
      language: input.language,
      providerId: input.providerId,
      status: 'active' as const,
      startedAt: new Date().toISOString(),
      stoppedAt: null,
      segments: [],
    };
    this.sessions.set(id, session);
    return this.snapshot(session);
  }

  public appendSegment(
    sessionId: string,
    segment: { speaker?: string; text: string; isFinal?: boolean; confidence?: number | null },
  ): TranscriptSegment | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.status !== 'active') return null;
    const entry: TranscriptSegment = {
      id: `seg_${randomUUID().slice(0, 8)}`,
      speaker: segment.speaker?.trim() || 'Speaker',
      text: segment.text.trim(),
      isFinal: segment.isFinal !== false,
      confidence: typeof segment.confidence === 'number' ? segment.confidence : null,
      timestamp: new Date().toISOString(),
    };
    session.segments.push(entry);
    return entry;
  }

  public stopSession(sessionId: string): RealtimeTranscriptionSession | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    session.status = 'stopped';
    session.stoppedAt = new Date().toISOString();
    return this.snapshot(session);
  }

  public getSession(sessionId: string): RealtimeTranscriptionSession | null {
    const session = this.sessions.get(sessionId);
    return session ? this.snapshot(session) : null;
  }

  public listSessions(): readonly RealtimeTranscriptionSession[] {
    return Array.from(this.sessions.values())
      .map((s) => this.snapshot(s))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  private snapshot(session: {
    id: string;
    title: string;
    source: 'live-talk' | 'meeting' | 'microphone' | 'system-audio';
    language: string;
    providerId: string;
    status: 'active' | 'stopped';
    startedAt: string;
    stoppedAt: string | null;
    segments: TranscriptSegment[];
  }): RealtimeTranscriptionSession {
    return {
      ...session,
      segments: [...session.segments],
    };
  }
}
