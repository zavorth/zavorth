/**
 * MNEMOS Codex Studio & Synthesis Contracts
 *
 * Defines contracts for multi-format artifact generation, audio podcast synthesis,
 * and studio media viewer integrations.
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
  readonly voiceId: string;
  readonly name: string;
  readonly role: 'synthesizer' | 'challenger';
  readonly gender: 'neutral' | 'female' | 'male';
  readonly localModelId?: string;
  readonly pitchShift?: number;
}

export interface PodcastTranscriptSegment {
  readonly speakerRole: 'synthesizer' | 'challenger';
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
  readonly hosts: readonly [PodcastVoiceProfile, PodcastVoiceProfile];
  readonly totalDurationSeconds: number;
  readonly segments: readonly PodcastTranscriptSegment[];
  readonly audioStoragePath: string;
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
