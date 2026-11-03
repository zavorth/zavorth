
import fs from 'fs';
import path from 'path';
import { BaseTool } from '../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../providers/domain/ports/ILanguageModelProvider.js';
import { SttBackendRegistry } from '../infrastructure/adapters/speech/stt/SttBackendRegistry.js';
import { builtinSttProviderConfigs } from '../infrastructure/adapters/speech/stt/builtinSttProviderConfigs.js';
import type { ISpeechTranscriptionAdapter } from '../infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

export class ZavorthAudioAnalyzerService extends BaseTool {
  public readonly name = 'zavorth_audio_analyzer';

  public readonly description =
    'Audio intelligence - analyze audio files for content, sentiment, speakers, music genre, tempo, and quality.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: "Action: 'analyze', 'transcribe', 'detect_speakers', 'analyze_sentiment', 'get_metadata', 'detect_genre'.",
      },
      audio_path: {
        type: 'string',
        description: 'Path to audio file.',
      },
      language: {
        type: 'string',
        description: 'Language for transcription. Default: auto-detect.',
      },
      detail_level: {
        type: 'string',
        description: "Detail level: 'brief', 'detailed'. Default: 'detailed'.",
      },
    },
    required: ['action'],
  };

  private readonly registry: SttBackendRegistry;

  constructor(options?: { registry?: SttBackendRegistry }) {
    super();
    this.registry = options?.registry || this.buildDefaultRegistry();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '');
    if (!action) return 'Error: "action" parameter is required.';

    const validActions = ['analyze', 'transcribe', 'detect_speakers', 'analyze_sentiment', 'get_metadata', 'detect_genre', 'list_capabilities'];
    if (!validActions.includes(action)) return `Error: action "${action}" is invalid.`;

    const audioPath = typeof args.audio_path === 'string' ? args.audio_path : undefined;
    if (!audioPath && action !== 'list_capabilities') return 'Error: "audio_path" is required.';

    switch (action) {
      case 'analyze': return await this.analyzeAudio(audioPath!);
      case 'transcribe': return await this.transcribeAudio(audioPath!, args);
      case 'detect_speakers': return await this.detectSpeakers(audioPath!);
      case 'analyze_sentiment': return await this.analyzeSentiment(audioPath!);
      case 'get_metadata': return this.getMetadata(audioPath!);
      case 'detect_genre': return await this.detectGenre(audioPath!);
      case 'list_capabilities': return this.listCapabilities();
      default: return `Error: action "${action}" is invalid.`;
    }
  }

  private async analyzeAudio(audioPath: string): Promise<string> {
    if (!fs.existsSync(audioPath)) return `Error: "${audioPath}" not found.`;

    const metadata = this.getAudioMetadata(audioPath);
    const lines: string[] = ['Audio Analysis:', ...metadata.split('\n')];

    const adapter = this.findReadyTranscriptionAdapter();
    if (!adapter) {
      lines.push('', `Note: No audio transcription provider available. Configure one of: ${this.transcriptionCredentialEnvVars().join(', ')}.`);
      return lines.join('\n');
    }

    try {
      const transcription = await this.runTranscription(adapter, audioPath, 'auto');
      lines.push('', 'Transcription:', transcription.slice(0, 1000));
    } catch (error: unknown) {
      logger.warn('[Zavorth Audio Analyzer] transcription failed', error);
      lines.push('', `Transcription error: ${asErrorLike(error).message}`);
    }

    return lines.join('\n');
  }

  private async transcribeAudio(audioPath: string, args: Record<string, unknown>): Promise<string> {
    if (!fs.existsSync(audioPath)) return `Error: "${audioPath}" not found.`;
    const language = String(args.language || 'auto');

    const adapter = this.findReadyTranscriptionAdapter();
    if (!adapter) {
      return `Error: No audio transcription provider available. Configure one of: ${this.transcriptionCredentialEnvVars().join(', ')}.`;
    }

    try {
      return await this.runTranscription(adapter, audioPath, language);
    } catch (error: unknown) {
      logger.warn('[Zavorth Audio Analyzer] transcription failed', error);
      return `Transcription error: ${asErrorLike(error).message}`;
    }
  }

  private async runTranscription(
    adapter: ISpeechTranscriptionAdapter,
    audioPath: string,
    language: string,
  ): Promise<string> {
    const output = await adapter.transcribe({
      audio: fs.readFileSync(audioPath),
      contentType: contentTypeForAudioExtension(path.extname(audioPath)),
      languageHint: language && language !== 'auto' ? language : undefined,
    });
    return output.text;
  }

  /**
   * First registered STT adapter whose transport and credentials are usable.
   * Custom-pack adapters outside the built-in data manage their own
   * credentials and are considered ready whenever their transport is.
   */
  private findReadyTranscriptionAdapter(): ISpeechTranscriptionAdapter | null {
    for (const adapter of this.registry.list()) {
      if (!adapter.isAvailable()) continue;
      if (!this.hasRequiredCredential(adapter)) continue;
      return adapter;
    }
    return null;
  }

  private hasRequiredCredential(adapter: ISpeechTranscriptionAdapter): boolean {
    if (adapter.transport === 'cli' || adapter.transport === 'in-process') {
      return true;
    }
    const config = builtinSttProviderConfigs().find((c) => c.providerId === adapter.providerId);
    if (config?.apiKeyEnvVar) {
      const value = process.env[config.apiKeyEnvVar];
      return Boolean(value && value.trim());
    }
    return true;
  }

  private transcriptionCredentialEnvVars(): string[] {
    return builtinSttProviderConfigs()
      .map((config) => config.apiKeyEnvVar)
      .filter((envVar): envVar is string => Boolean(envVar));
  }

  private buildDefaultRegistry(): SttBackendRegistry {
    const registry = new SttBackendRegistry();
    for (const config of builtinSttProviderConfigs()) {
      registry.registerConfig(config);
    }
    return registry;
  }

  private async detectSpeakers(_audioPath: string): Promise<string> {
    return 'Speaker diarization requires specialized models. Use a transcription backend with speaker detection.';
  }

  private async analyzeSentiment(_audioPath: string): Promise<string> {
    return 'Audio sentiment analysis requires transcription first. Transcribe then analyze text sentiment.';
  }

  private getMetadata(audioPath: string): string {
    if (!fs.existsSync(audioPath)) return `Error: "${audioPath}" not found.`;

    const stat = fs.statSync(audioPath);
    const ext = path.extname(audioPath).toLowerCase();
    const sizeMB = stat.size / (1024 * 1024);

    const lines: string[] = [
      `File: ${path.basename(audioPath)}`,
      `Format: ${ext}`,
      `Size: ${sizeMB.toFixed(2)} MB`,
      `Modified: ${stat.mtime.toISOString()}`,
    ];

    return lines.join('\n');
  }

  private async detectGenre(_audioPath: string): Promise<string> {
    return 'Music genre detection requires specialized ML models. Analyze audio characteristics first.';
  }

  private getAudioMetadata(audioPath: string): string {
    return this.getMetadata(audioPath);
  }

  private listCapabilities(): string {
    return [
      'Audio Analyzer Capabilities:',
      '  analyze: Full audio analysis (metadata + transcription)',
      '  transcribe: Speech-to-text via the configured STT provider',
      '  get_metadata: File metadata (format, size, duration)',
      '  detect_speakers: Speaker diarization (requires specialized model)',
      '  analyze_sentiment: Sentiment analysis (requires transcription)',
      '  detect_genre: Music genre detection (requires ML model)',
    ].join('\n');
  }
}

function contentTypeForAudioExtension(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.mp3': return 'audio/mpeg';
    case '.wav': return 'audio/wav';
    case '.ogg': return 'audio/ogg';
    case '.flac': return 'audio/flac';
    case '.m4a': return 'audio/mp4';
    case '.aac': return 'audio/aac';
    case '.webm': return 'audio/webm';
    case '.mp4': return 'audio/mp4';
    case '.wma': return 'audio/x-ms-wma';
    default: return 'audio/mpeg';
  }
}
