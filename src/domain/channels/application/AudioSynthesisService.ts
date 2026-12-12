/**
 * Audio Synthesis Service.
 * Channel-agnostic text-to-speech engine (local Edge-TTS with a
 * provider-registry fallback), serialized through a module-level queue with a
 * process-wide synthesis cache.
 */

import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { pipeline } from 'stream/promises';
import { config } from '../../../shared/config/index.js';
import {
  estimateTtsCostUsd,
  VoiceTelemetryService,
} from '../../observability/infrastructure/VoiceTelemetryService.js';
import {
  CapabilityUnavailableError,
  isCapabilityUnavailableError,
  loadOptionalDependency,
} from '../../ecosystem/application/OptionalCapabilityGuard.js';
import { TtsBackendRegistry } from '../infrastructure/adapters/speech/tts/TtsBackendRegistry.js';
import { builtinTtsProviderConfigs } from '../infrastructure/adapters/speech/tts/builtinTtsProviderConfigs.js';
import { TtsProviderPackLoader } from '../infrastructure/adapters/speech/tts/TtsProviderPackLoader.js';
import { surfaceSupportsVoice } from '../voice/VoiceSurfaceCapabilityRegistry.js';

/**
 * Dynamic, open-ended identifier for an audio synthesis provider.
 * Any registered provider ID (builtin, custom pack, or runtime adapter) is valid.
 */
export type AudioSynthesisProvider = string;

export interface MsEdgeTTSInstance {
  setMetadata(voice: string, outputFormat: string): Promise<void>;
  toStream(text: string): { audioStream: NodeJS.ReadableStream };
  close?(): void;
}

export interface MsEdgeTTSModule {
  new (): MsEdgeTTSInstance;
}

export interface AudioSynthesisOptions {
  voiceId?: string;
  preferredLanguageCode?: string;
  policyHint?: 'default' | 'short_reply' | 'long_reply' | 'safety';
  forceProvider?: AudioSynthesisProvider;
  traceId?: string;
  surface?: string;
  requestedBy?: string;
  sessionId?: string;
  speed?: number;
  pitch?: number;
}

export interface AudioSynthesisServiceDeps {
  loadEdgeTts?: () => Promise<{ MsEdgeTTS: MsEdgeTTSModule }>;
  voiceTelemetryService?: Pick<VoiceTelemetryService, 'recordSuccess' | 'recordFailure'>;
  ttsRegistry?: TtsBackendRegistry;
  ttsProvidersDir?: string;
  tmpDir?: string;
  onTrace?: (traceId: string, event: string, payload: Record<string, unknown>) => void;
}

let ttsQueue: Promise<unknown> = Promise.resolve();
const ttsCache = new Map<string, { buffer: Buffer; extension: string; expiresAt: number }>();

let languageCodeByNameCache: Map<string, string> | null = null;

// ISO 639-1 language subtags (data, not logic): Intl.supportedValuesOf('language')
// is unavailable in some Node builds, so the reverse name lookup is built from
// this standard list plus runtime display names.
const ISO_LANGUAGE_CODES = 'aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu';

function languageCodeByEnglishName(lowerName: string): string | null {
  try {
    if (!languageCodeByNameCache) {
      const displayNames = new Intl.DisplayNames(['en'], { type: 'language' });
      languageCodeByNameCache = new Map();
      for (const code of ISO_LANGUAGE_CODES.split(' ')) {
        const name = displayNames.of(code)?.trim().toLowerCase();
        if (name && !languageCodeByNameCache.has(name)) {
          languageCodeByNameCache.set(name, code);
        }
      }
    }
    return languageCodeByNameCache.get(lowerName) || null;
  } catch {
    return null;
  }
}

export class AudioSynthesisService {
  private readonly tmpDir: string;
  private readonly onTrace: ((traceId: string, event: string, payload: Record<string, unknown>) => void) | null;
  private readonly loadEdgeTts: () => Promise<{ MsEdgeTTS: MsEdgeTTSModule }>;
  private readonly voiceTelemetryService: Pick<VoiceTelemetryService, 'recordSuccess' | 'recordFailure'>;
  private readonly ttsRegistry: TtsBackendRegistry;

  constructor(deps: AudioSynthesisServiceDeps = {}) {
    this.tmpDir = deps.tmpDir || config.tmpDir;
    if (!fs.existsSync(this.tmpDir)) {
      fs.mkdirSync(this.tmpDir, { recursive: true });
    }
    this.onTrace = deps.onTrace || null;
    this.loadEdgeTts = deps.loadEdgeTts || defaultEdgeTtsLoader;
    this.voiceTelemetryService = deps.voiceTelemetryService || new VoiceTelemetryService();
    this.ttsRegistry = deps.ttsRegistry || this.buildDefaultTtsRegistry(deps.ttsProvidersDir);
  }

  public getTtsRegistry(): TtsBackendRegistry {
    return this.ttsRegistry;
  }

  private buildDefaultTtsRegistry(customDir?: string): TtsBackendRegistry {
    const registry = new TtsBackendRegistry();
    for (const cfg of builtinTtsProviderConfigs()) {
      try {
        registry.registerConfig(cfg);
      } catch (err: unknown) {
        logger.warn(`[AudioSynthesis] Failed to register builtin TTS config for ${cfg.providerId}`, err);
      }
    }

    const externalDir = customDir || path.join(process.cwd(), 'data', 'tts-providers');
    try {
      const loader = new TtsProviderPackLoader(externalDir);
      for (const packCfg of loader.loadAll()) {
        try {
          registry.registerConfig(packCfg);
        } catch (packErr: unknown) {
          logger.warn(`[AudioSynthesis] Failed to register custom TTS pack for ${packCfg.providerId}`, packErr);
        }
      }
    } catch (error) { logger.debug('Custom directory not present or unreadable; gracefully proceed with builtins', error); }

    return registry;
  }

  /**
   * Synthesizes text to audio using local Edge-TTS with a registry-provider fallback.
   */
  public async synthesize(text: string, voiceIdOrOptions?: string | AudioSynthesisOptions): Promise<string | null> {
    const run = ttsQueue
      .catch(() => undefined)
      .then(() => this.synthesizeInternal(text, voiceIdOrOptions));
    ttsQueue = run.catch(() => undefined);
    return await run;
  }

  private async synthesizeInternal(
    text: string,
    voiceIdOrOptions?: string | AudioSynthesisOptions,
  ): Promise<string | null> {
    const ttsStartedAt = Date.now();
    const options = this.normalizeSynthesisOptions(voiceIdOrOptions);
    const outputFile = path.join(this.tmpDir, `tts_${Date.now()}.mp3`);
    const cleanText = this.cleanTextForTTS(text);
    this.getAudioConfig();
    const responseLanguageCode =
      this.normalizeLanguageCode(options.preferredLanguageCode) || this.detectLanguageCode(cleanText);
    const edgeVoice = this.resolveEdgeVoice(responseLanguageCode, options.voiceId);
    const providerOrder = this.resolveSynthesisProviderOrder(cleanText, responseLanguageCode, options, edgeVoice);
    const traceId = String(options.traceId || '').trim();
    if (options.surface && !surfaceSupportsVoice(options.surface)) {
      logger.debug?.(`[AudioHandler] Surface "${options.surface}" may not have native voice playback configured.`);
    }
    this.emitTrace(traceId, 'tts.policy.selected', {
      providers: providerOrder.join('>'),
      languageCode: responseLanguageCode || 'auto',
      edgeVoice: edgeVoice.voice || 'none',
      chars: cleanText.length,
      policyHint: options.policyHint || 'default',
    }, () => {
      logger.info(
        `[AudioHandler] TTS policy providers=${providerOrder.join('>')} lang=${responseLanguageCode || 'auto'} edgeVoice=${edgeVoice.voice || 'none'} chars=${cleanText.length}`,
      );
    });

    const cacheKey = this.buildTtsCacheKey(cleanText, providerOrder[0], responseLanguageCode, edgeVoice.voice || '');
    const cachedPath = this.tryWriteCachedTts(cacheKey);
    if (cachedPath) {
      this.emitTrace(traceId, 'tts.cache.hit', {
        provider: providerOrder[0],
        chars: cleanText.length,
        languageCode: responseLanguageCode || 'auto',
      }, () => {
        logger.info(`[AudioHandler] TTS cache hit chars=${cleanText.length} path=${cachedPath}`);
      });
      return cachedPath;
    }

    let capabilityError: CapabilityUnavailableError | null = null;
    let lastRegistryError: { provider: string; error: Error } | null = null;
    for (const provider of providerOrder) {
      if (provider !== 'edge-tts' && this.ttsRegistry.has(provider)) {
        try {
          const regPath = await this.tryRegistryTts(
            provider,
            cleanText,
            responseLanguageCode,
            options,
            capabilityError ? 'edge-tts' : null,
          );
          if (regPath) {
            this.rememberTtsCache(cacheKey, regPath, path.extname(regPath) || '.mp3');
            return regPath;
          }
        } catch (error: unknown) {
          const err = error instanceof Error ? error : new Error(String(error));
          lastRegistryError = { provider, error: err };
          logger.error(`[AudioHandler] Registry TTS error (${provider}): ${error}`);
        }
        continue;
      }

      if (provider === 'edge-tts') {
        try {
          const edgePath = await this.tryEdgeTts(
            cleanText,
            edgeVoice.voice,
            responseLanguageCode,
            outputFile,
            options,
          );
          if (edgePath) {
            this.rememberTtsCache(cacheKey, edgePath, '.mp3');
            return edgePath;
          }
        } catch (error: unknown) {if (isCapabilityUnavailableError(error)) {
            capabilityError = error;
            logger.warn('[AudioHandler] edge-tts unavailable. Trying next provider...');
          } else {
            logger.error(`[AudioHandler] local TTS error: ${error}`);
          }
        }
        continue;
      }
    }

    const failedProvider = lastRegistryError
      ? lastRegistryError.provider
      : (providerOrder[0] || 'edge-tts');
    const failureMessage = lastRegistryError?.error.message
      || capabilityError?.message
      || 'Failed to synthesize audio.';

    await this.recordVoiceFailure({
      provider: failedProvider,
      inputChars: cleanText.length,
      latencyMs: Date.now() - ttsStartedAt,
      requestedBy: options.requestedBy || 'system',
      traceId: traceId || null,
      surface: options.surface || 'unknown',
      sessionId: options.sessionId || null,
      fallbackFrom: capabilityError ? 'edge-tts' : null,
      error: failureMessage,
    });

    if (capabilityError) {
      throw capabilityError;
    }

    return null;
  }

  private emitTrace(
    traceId: string,
    event: string,
    payload: Record<string, unknown>,
    fallback?: () => void,
  ): void {
    if (!traceId) {
      fallback?.();
      return;
    }
    if (this.onTrace) {
      this.onTrace(traceId, event, payload);
      return;
    }
    fallback?.();
  }

  private normalizeSynthesisOptions(voiceIdOrOptions?: string | AudioSynthesisOptions): AudioSynthesisOptions {
    if (typeof voiceIdOrOptions === 'string') {
      return { voiceId: voiceIdOrOptions };
    }
    return voiceIdOrOptions || {};
  }

  private resolveEdgeVoice(languageCode: string, requestedVoiceId?: string): {
    voice: string;
    languageCode: string;
    mismatched: boolean;
  } {
    const requestedVoice = String(requestedVoiceId || '').trim();
    if (requestedVoice) {
      const requestedLanguage = this.extractLanguageFromVoiceName(requestedVoice) || languageCode || 'auto';
      return {
        voice: requestedVoice,
        languageCode: requestedLanguage,
        mismatched:
          Boolean(languageCode)
          && languageCode !== 'auto'
          && requestedLanguage !== 'auto'
          && !requestedLanguage.startsWith(languageCode.split('-')[0] || ''),
      };
    }

    const normalizedLanguage = this.normalizeLanguageCode(languageCode) || 'auto';
    const baseLanguage = normalizedLanguage.split('-')[0];
    const configuredVoice = this.resolveConfiguredVoiceForLanguage(normalizedLanguage, baseLanguage);
    const configuredLanguage = this.extractLanguageFromVoiceName(configuredVoice) || (baseLanguage === 'pt' ? 'pt-BR' : normalizedLanguage);

    return {
      voice: configuredVoice,
      languageCode: configuredLanguage,
      mismatched: Boolean(normalizedLanguage && normalizedLanguage !== 'auto' && configuredLanguage && configuredLanguage !== 'auto')
        && configuredLanguage.split('-')[0] !== baseLanguage,
    };
  }

  private resolveConfiguredVoiceForLanguage(normalizedLanguage: string, baseLanguage: string): string {
    const voicesByLanguage = config.ttsVoicesByLanguage || {};
    const mapped = voicesByLanguage[normalizedLanguage.toLowerCase()] || voicesByLanguage[baseLanguage];
    if (mapped) return String(mapped).trim();
    if (baseLanguage === 'en') return String(config.ttsVoiceEnglish || config.ttsVoice || '').trim();
    if (baseLanguage === 'es') return String(config.ttsVoiceSpanish || '').trim();
    return String(config.ttsVoice || '').trim();
  }

  private resolveSynthesisProviderOrder(
    text: string,
    languageCode: string,
    options: AudioSynthesisOptions,
    edgeVoice: { voice: string; languageCode: string; mismatched: boolean },
  ): AudioSynthesisProvider[] {
    if (options.forceProvider) {
      if (options.forceProvider === 'gemini') return ['gemini', 'edge-tts'];
      if (options.forceProvider === 'edge-tts') return ['edge-tts', 'gemini'];
      return [options.forceProvider];
    }

    const cleanText = String(text || '').trim();
    const audioConfig = this.getAudioConfig();
    const longReplyThreshold = Math.min(900, Math.max(audioConfig.ttsMaxChars + 40, 360));
    const explicitLongHint = options.policyHint === 'long_reply';
    const explicitShortHint = options.policyHint === 'short_reply' || options.policyHint === 'safety';
    const isLongReply = explicitLongHint || (!explicitShortHint && cleanText.length > longReplyThreshold);
    const languageMismatch = edgeVoice.mismatched || !edgeVoice.voice;

    if (
      options.surface === 'telegram'
      && cleanText.length <= 900
      && !languageMismatch
    ) {
      return ['edge-tts', 'gemini'];
    }

    if (isLongReply || languageMismatch) {
      return ['gemini', 'edge-tts'];
    }

    return ['edge-tts', 'gemini'];
  }

  private extractLanguageFromVoiceName(voiceName: string): string {
    const match = String(voiceName || '').trim().match(/^([a-z]{2}(?:-[A-Z]{2})?)/);
    return match?.[1] || '';
  }

  private normalizeLanguageCode(value: unknown): string {
    const raw = String(value || '').trim();
    if (!raw || raw.toLowerCase() === 'auto') {
      return '';
    }
    const dashed = raw.replace(/_/g, '-');
    const byEnglishName = dashed.includes('-') ? null : languageCodeByEnglishName(dashed.toLowerCase());
    const candidate = byEnglishName || dashed;
    try {
      const canonical = new Intl.Locale(candidate).toString();
      return canonical === 'pt' ? 'pt-BR' : canonical;
    } catch {
      return candidate;
    }
  }

  private systemLocale(): string {
    try {
      return Intl.DateTimeFormat().resolvedOptions().locale || '';
    } catch {
      return '';
    }
  }

  private detectLanguageCode(text: string): string {
    const sample = String(text || '').slice(0, 4000);
    if (/[\u3040-\u30ff]/.test(sample)) return 'ja';
    if (/[\uac00-\ud7a3]/.test(sample)) return 'ko';
    if (/[\u4e00-\u9fff]/.test(sample)) return 'zh-Hans';
    if (/[\u0590-\u05ff]/.test(sample)) return 'he';
    if (/[\u0600-\u06ff]/.test(sample)) return 'ar';
    if (/[\u0400-\u04ff]/.test(sample)) {
      const systemBase = this.systemLocale().split('-')[0].toLowerCase();
      return ['ru', 'uk', 'bg', 'sr', 'mk', 'be'].includes(systemBase) ? systemBase : 'ru';
    }
    if (/[\u1ea0-\u1ef9ăđơư]/i.test(sample)) return 'vi';

    const systemLanguage = this.normalizeLanguageCode(this.systemLocale());
    if (systemLanguage) {
      const systemBase = systemLanguage.split('-')[0];
      const configuredVoice = this.resolveConfiguredVoiceForLanguage(systemLanguage, systemBase);
      const configuredBase = this.extractLanguageFromVoiceName(configuredVoice).split('-')[0];
      if (configuredVoice && configuredBase === systemBase) {
        return systemLanguage;
      }
    }
    return 'auto';
  }

  private async tryEdgeTts(
    cleanText: string,
    voice: string,
    languageCode: string,
    outputFile: string,
    options: AudioSynthesisOptions,
  ): Promise<string | null> {
    const audioConfig = this.getAudioConfig();
    const edgeStart = Date.now();
    if (!voice) {
      throw new Error('No Edge-TTS voice configured for this language.');
    }

    const { MsEdgeTTS } = await this.withTimeout(
      this.loadEdgeTts(),
      audioConfig.ttsTimeoutMs,
      `Edge-TTS loading exceeded ${audioConfig.ttsTimeoutMs}ms`,
    );
    const tts = new MsEdgeTTS();
    await this.withTimeout(
      tts.setMetadata(voice, 'audio-24khz-48kbitrate-mono-mp3' as never),
      audioConfig.ttsTimeoutMs,
      `Edge-TTS config exceeded ${audioConfig.ttsTimeoutMs}ms`,
    );

    try {
      const { audioStream } = tts.toStream(cleanText);
      await this.withTimeout(
        pipeline(audioStream, fs.createWriteStream(outputFile)),
        audioConfig.ttsTimeoutMs,
        `Edge-TTS generation exceeded ${audioConfig.ttsTimeoutMs}ms`,
      );
    } finally {
      tts.close?.();
    }

    if (!fs.existsSync(outputFile) || fs.statSync(outputFile).size <= 0) {
      return null;
    }

    const outputBytes = fs.statSync(outputFile).size;
    await this.recordVoiceSuccess({
      surface: options.surface || 'unknown',
      provider: 'edge-tts',
      model: voice,
      voiceName: voice,
      languageCode: languageCode || this.extractLanguageFromVoiceName(voice) || 'auto',
      inputChars: cleanText.length,
      latencyMs: Date.now() - edgeStart,
      mimeType: 'audio/mpeg',
      outputBytes,
      estimatedCostUsd: 0,
      requestedBy: options.requestedBy || 'system',
      sessionId: options.sessionId || null,
      traceId: options.traceId || null,
    });
    this.emitTrace(options.traceId || '', 'tts.provider.completed', {
      provider: 'edge-tts',
      latencyMs: Date.now() - edgeStart,
      outputBytes,
      languageCode: languageCode || this.extractLanguageFromVoiceName(voice) || 'auto',
    });
    logger.info(`[AudioHandler] TTS audio generated via edge-tts: ${outputFile}`);
    return outputFile;
  }

  private async tryRegistryTts(
    provider: string,
    cleanText: string,
    languageCode: string,
    options: AudioSynthesisOptions,
    fallbackFrom: string | null,
  ): Promise<string | null> {
    const adapter = this.ttsRegistry.get(provider);
    if (!adapter) {
      return null;
    }
    const audioConfig = this.getAudioConfig();
    const startMs = Date.now();

    const output = await this.withTimeout(
      adapter.synthesize({
        text: cleanText,
        voiceId: options.voiceId || adapter.defaultVoiceId || undefined,
        language: languageCode || 'en-US',
        speed: options.speed,
        pitch: options.pitch,
      }),
      audioConfig.ttsTimeoutMs,
      `TTS provider "${provider}" exceeded ${audioConfig.ttsTimeoutMs}ms`,
    );

    if (!output || !output.audio || output.audio.length === 0) {
      return null;
    }

    const rawFormat = output.format || 'mp3';
    const ext = rawFormat.startsWith('.') ? rawFormat : `.${rawFormat}`;
    const filePath = path.join(this.tmpDir, `tts_${provider}_${Date.now()}${ext}`);
    fs.writeFileSync(filePath, output.audio);

    await this.recordVoiceSuccess({
      surface: options.surface || 'unknown',
      provider,
      model: adapter.modelId || undefined,
      voiceName: options.voiceId || adapter.defaultVoiceId || 'default',
      languageCode: languageCode || 'auto',
      inputChars: cleanText.length,
      latencyMs: Date.now() - startMs,
      mimeType: output.contentType || 'audio/mpeg',
      outputBytes: output.audio.length,
      estimatedCostUsd: estimateTtsCostUsd(cleanText.length),
      fallbackFrom,
      requestedBy: options.requestedBy || 'system',
      sessionId: options.sessionId || null,
      traceId: options.traceId || null,
    });

    this.emitTrace(options.traceId || '', 'tts.provider.completed', {
      provider,
      latencyMs: Date.now() - startMs,
      outputBytes: output.audio.length,
      languageCode: languageCode || 'auto',
    });

    logger.info(`[AudioHandler] TTS audio generated via registry provider "${provider}": ${filePath}`);
    return filePath;
  }

  private getAudioConfig() {
    return config.tools.media.audio;
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
    let timer: NodeJS.Timeout | null = null;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => reject(new Error(message)), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private buildTtsCacheKey(
    text: string,
    provider: AudioSynthesisProvider,
    languageCode: string,
    voice: string,
  ): string {
    return createHash('sha256').update(`${provider}\n${languageCode}\n${voice}\n${text}`).digest('hex');
  }

  private tryWriteCachedTts(cacheKey: string): string | null {
    const audioConfig = this.getAudioConfig();
    if (!audioConfig.ttsCacheEnabled) {
      return null;
    }

    const cached = ttsCache.get(cacheKey);
    if (!cached) {
      return null;
    }
    if (cached.expiresAt < Date.now()) {
      ttsCache.delete(cacheKey);
      return null;
    }

    const outputPath = path.join(this.tmpDir, `tts_cached_${Date.now()}${cached.extension}`);
    fs.writeFileSync(outputPath, cached.buffer);
    return outputPath;
  }

  private rememberTtsCache(cacheKey: string, filePath: string, extension: string): void {
    const audioConfig = this.getAudioConfig();
    if (!audioConfig.ttsCacheEnabled || !fs.existsSync(filePath)) {
      return;
    }

    try {
      ttsCache.set(cacheKey, {
        buffer: fs.readFileSync(filePath),
        extension: extension || '.mp3',
        expiresAt: Date.now() + audioConfig.ttsCacheTtlMs,
      });
    } catch (error: unknown) {// cache is an optimization only
      logger.warn('[Audio] filesystem operation failed', error);
    }
  }

  private cleanTextForTTS(text: string): string {
    return text
      .replace(/#{1,6}\s/g, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/`{1,3}[\s\S]*?`{1,3}/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim();
  }

  private async recordVoiceSuccess(input: Parameters<Pick<VoiceTelemetryService, 'recordSuccess'>['recordSuccess']>[0]): Promise<void> {
    try {
      await this.voiceTelemetryService.recordSuccess(input);
    } catch (error: unknown) {// observability should not break telegram audio delivery
      logger.warn('[Audio] delete operation failed', error);
    }
  }

  private async recordVoiceFailure(input: Parameters<Pick<VoiceTelemetryService, 'recordFailure'>['recordFailure']>[0]): Promise<void> {
    try {
      await this.voiceTelemetryService.recordFailure(input);
    } catch (error: unknown) {// observability should not break telegram audio delivery
      logger.warn('[Audio] operation failed', error);
    }
  }
}

async function defaultEdgeTtsLoader(): Promise<{ MsEdgeTTS: MsEdgeTTSModule }> {
  return await loadOptionalDependency<{ MsEdgeTTS: MsEdgeTTSModule }>(
    'msedge-tts',
    'media',
    'The optional TTS synthesizer is not installed on this host.',
  );
}
