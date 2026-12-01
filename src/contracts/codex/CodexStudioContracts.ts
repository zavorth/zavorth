/**
 * MNEMOS Codex Studio & Synthesis Contracts
 *
 * Defines contracts for multi-format artifact generation, dynamic multi-speaker audio podcast synthesis,
 * and studio media viewer integrations.
 * Supports 1 to N dynamic speakers, customizable personalities, and agnostic TTS rendering.
 */

export type StudioArtifactType =
  | 'audio_overview'
  | 'slide_deck'
  | 'mind_map'
  | 'report'
  | 'flashcards'
  | 'quiz'
  | 'data_table';

export interface StudioArtifact {
  readonly id: string;
  readonly codexId: string;
  readonly artifactType: StudioArtifactType;
  readonly title: string;
  readonly content: string;
  readonly format: 'markdown' | 'mermaid' | 'json' | 'audio/mp3' | 'audio/wav';
  readonly sourceEvidenceIds: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export interface PodcastVoiceProfile {
  readonly speakerId: string;
  readonly name: string;
  readonly role: 'synthesizer' | 'challenger' | 'moderator' | 'expert' | 'inquisitor' | string;
  readonly personality?: string;
  readonly speakingStyle?: string;
  readonly gender?: 'neutral' | 'female' | 'male';
  readonly voiceId: string;
  readonly pitchShift?: number;
  readonly speedRate?: number;
  readonly localModelId?: string;
}

export interface AudioCastSpec {
  readonly format: 'monologue' | 'dialogue' | 'roundtable' | 'interview' | 'custom';
  readonly speakers: readonly PodcastVoiceProfile[];
  readonly topicFocus?: string;
  readonly tone?: 'casual' | 'academic' | 'provocative' | 'executive' | 'tutorial';
}

export interface PodcastTranscriptSegment {
  readonly speakerId: string;
  readonly speakerRole: string;
  readonly speakerName: string;
  readonly text: string;
  readonly startTimestampMs: number;
  readonly endTimestampMs: number;
  readonly citationEvidenceIds?: readonly string[];
}

export interface AudioOverviewSpec {
  readonly artifactId: string;
  readonly codexId: string;
  readonly title: string;
  readonly cast: readonly PodcastVoiceProfile[];
  readonly totalDurationSeconds: number;
  readonly segments: readonly PodcastTranscriptSegment[];
  readonly audioStoragePath: string;
  readonly audioMimeType?: 'audio/wav' | 'audio/mpeg';
  readonly waveformData?: readonly number[];
  readonly createdAt: string;
}

export interface SlideDeckSpec {
  readonly artifactId: string;
  readonly codexId: string;
  readonly title: string;
  readonly slides: readonly {
    readonly slideNumber: number;
    readonly title: string;
    readonly bulletPoints: readonly string[];
    readonly citationRefIds: readonly string[];
    readonly speakerNotes?: string;
  }[];
}

export interface MindMapSpec {
  readonly artifactId: string;
  readonly codexId: string;
  readonly rootNode: string;
  readonly mermaidCode: string;
}
