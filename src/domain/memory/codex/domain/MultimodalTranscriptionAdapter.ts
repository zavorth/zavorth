/**
 * Agnostic Multimodal Transcription Adapter Contract
 *
 * Decouples Codex multimodal ingestion from any specific STT provider.
 * The default implementation wraps Zavorth's AudioTranscriptionService,
 * but users and external nodes can register any provider (local Whisper, Deepgram, Groq, custom API).
 */

import { AudioTranscriptionService } from '../../../channels/application/AudioTranscriptionService.js';

export interface TimecodedTranscriptSegment {
  readonly text: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly speaker?: string;
}

export interface TranscriptionResult {
  readonly text: string;
  readonly segments: readonly TimecodedTranscriptSegment[];
  readonly language?: string;
  readonly provider: string;
}

export interface IMultimodalTranscriptionAdapter {
  readonly providerId: string;
  transcribeAudio(
    audio: Buffer,
    mimeType: string,
    options?: { language?: string; prompt?: string }
  ): Promise<TranscriptionResult>;
}

export class ZavorthDefaultTranscriptionAdapter implements IMultimodalTranscriptionAdapter {
  public readonly providerId: string = 'zavorth_stt_registry';
  private readonly transcriptionService: AudioTranscriptionService;

  public constructor(service?: AudioTranscriptionService) {
    this.transcriptionService = service || new AudioTranscriptionService();
  }

  public async transcribeAudio(
    audio: Buffer,
    mimeType: string,
    options: { language?: string; prompt?: string } = {}
  ): Promise<TranscriptionResult> {
    const result = await this.transcriptionService.transcribeAudio({
      audio,
      mimeType,
      language: options.language || 'auto',
      prompt: options.prompt || null,
    });

    if (!result.ok || !result.text) {
      throw new Error(`Transcription failed: ${result.error || 'Unknown error'}`);
    }

    // Split text into 10-second progressive segments when fine-grained word timestamps are absent
    const words = result.text.split(/\s+/);
    const wordsPerSegment = 25;
    const segments: TimecodedTranscriptSegment[] = [];

    for (let i = 0; i < words.length; i += wordsPerSegment) {
      const segmentText = words.slice(i, i + wordsPerSegment).join(' ');
      const startMs = (i / wordsPerSegment) * 10000;
      const endMs = startMs + 10000;
      segments.push({
        text: segmentText,
        startMs,
        endMs,
      });
    }

    return {
      text: result.text,
      segments: segments.length > 0 ? segments : [{ text: result.text, startMs: 0, endMs: 5000 }],
      language: options.language || 'auto',
      provider: result.provider || 'local_whisper',
    };
  }
}
