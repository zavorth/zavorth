/**
 * HTTP speech-to-speech adapter for user-configured endpoints.
 *
 * Agnostic by design — every server that accepts an audio upload and answers
 * with reply audio works. The endpoint, model, headers and audio format are
 * operator configuration (env/preference), never hardcoded — the default
 * state is honestly unconfigured, mirroring the voice preference contract.
 */

import { emptySpeechToSpeechResult, type SpeechToSpeechInput, type SpeechToSpeechProvider, type SpeechToSpeechResult } from './SpeechToSpeechProvider.js';

export const LOCAL_S2S_ADAPTER_VERSION = 'local-s2s-adapter/v1' as const;

export type LocalSpeechToSpeechConfig = {
  /** POST endpoint that receives the user audio and returns reply audio. */
  endpoint: string;
  /** Optional model id the endpoint expects (form field "model"). */
  model?: string | null;
  /** Optional extra headers (e.g. Authorization) — operator provided. */
  headers?: Record<string, string> | null;
  /** MimeType the endpoint expects for the input audio. */
  inputMimeType?: string;
  /** MimeType the endpoint returns for reply audio (default from response). */
  replyMimeType?: string;
  /** Request style: multipart upload (default) or raw body POST. */
  requestStyle?: 'multipart' | 'raw';
  /** Optional API key; stored as env reference, never logged. */
  apiKey?: string | null;
};

export const S2S_ENDPOINT_ENV_KEYS = [
  'ZAVORTH_S2S_ENDPOINT',
  'ZAVORTH_SPEECH_TO_SPEECH_ENDPOINT',
] as const;

export const S2S_MODEL_ENV_KEYS = ['ZAVORTH_S2S_MODEL'] as const;
export const S2S_API_KEY_ENV_KEYS = ['ZAVORTH_S2S_API_KEY'] as const;

export type LocalSpeechToSpeechAdapterOptions = {
  config?: Partial<LocalSpeechToSpeechConfig> | null;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

export class LocalSpeechToSpeechAdapter implements SpeechToSpeechProvider {
  public readonly id = 'local-s2s';
  public readonly label = 'Local/custom speech-to-speech endpoint';

  private readonly config: LocalSpeechToSpeechConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(options: LocalSpeechToSpeechAdapterOptions = {}) {
    const env = options.env || process.env;
    const endpoint = options.config?.endpoint
      || firstEnv(env, S2S_ENDPOINT_ENV_KEYS)
      || '';
    const model = options.config?.model !== undefined
      ? options.config.model
      : (firstEnv(env, S2S_MODEL_ENV_KEYS) || null);
    const apiKey = options.config?.apiKey !== undefined
      ? options.config.apiKey
      : (firstEnv(env, S2S_API_KEY_ENV_KEYS) || null);
    this.config = {
      endpoint,
      model,
      headers: options.config?.headers || null,
      inputMimeType: options.config?.inputMimeType || 'audio/wav',
      replyMimeType: options.config?.replyMimeType || 'audio/mpeg',
      requestStyle: options.config?.requestStyle || 'multipart',
      apiKey,
    };
    this.fetchImpl = options.fetchImpl || fetch;
    this.now = options.now || (() => Date.now());
  }

  public isConfigured(): boolean {
    try {
      const url = new URL(this.config.endpoint);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }

  public async synthesizeReply(input: SpeechToSpeechInput): Promise<SpeechToSpeechResult> {
    const startedAt = this.now();
    const provider = this.id;
    if (!this.isConfigured()) {
      return emptySpeechToSpeechResult(
        provider,
        'Speech-to-speech endpoint is not configured. Set ZAVORTH_S2S_ENDPOINT or the voice preference.',
        this.now() - startedAt,
      );
    }
    if (input.signal?.aborted) {
      return emptySpeechToSpeechResult(provider, 'Speech-to-speech turn aborted (barge-in).', this.now() - startedAt);
    }

    try {
      const headers: Record<string, string> = { ...(this.config.headers || {}) };
      if (this.config.apiKey) {
        headers.Authorization = `Bearer ${this.config.apiKey}`;
      }

      let response: Response;
      if (this.config.requestStyle === 'raw') {
        headers['Content-Type'] = input.mimeType || this.config.inputMimeType || 'audio/wav';
        response = await this.fetchImpl(this.config.endpoint, {
          method: 'POST',
          headers,
          body: new Uint8Array(input.audio),
          signal: input.signal,
        });
      } else {
        const form = new FormData();
        form.append('audio', new Blob([new Uint8Array(input.audio)], { type: input.mimeType || this.config.inputMimeType || 'audio/wav' }), 'utterance.wav');
        if (this.config.model) {
          form.append('model', this.config.model);
        }
        if (input.language) {
          form.append('language', input.language);
        }
        response = await this.fetchImpl(this.config.endpoint, {
          method: 'POST',
          headers,
          body: form,
          signal: input.signal,
        });
      }

      if (!response.ok) {
        return emptySpeechToSpeechResult(
          provider,
          `Speech-to-speech endpoint answered ${response.status}.`,
          this.now() - startedAt,
        );
      }

      const replyMimeType = response.headers.get('content-type') || this.config.replyMimeType || 'audio/mpeg';
      const replyAudio = Buffer.from(await response.arrayBuffer());
      if (replyAudio.length === 0) {
        return emptySpeechToSpeechResult(provider, 'Speech-to-speech endpoint returned empty audio.', this.now() - startedAt);
      }

      const result: SpeechToSpeechResult = {
        ok: true,
        replyAudio,
        replyMimeType,
        // Optional transcript headers — endpoints may provide them for receipts.
        replyTranscript: response.headers.get('x-reply-transcript') || null,
        inputTranscript: response.headers.get('x-input-transcript') || null,
        provider,
        model: this.config.model || null,
        latencyMs: this.now() - startedAt,
        error: null,
      };
      return result;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return emptySpeechToSpeechResult(provider, `Speech-to-speech request failed: ${message}`, this.now() - startedAt);
    }
  }
}

function firstEnv(env: NodeJS.ProcessEnv, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = String(env[key] || '').trim();
    if (value) return value;
  }
  return null;
}

let defaultAdapter: LocalSpeechToSpeechAdapter | null = null;

export function getLocalSpeechToSpeechAdapter(options?: LocalSpeechToSpeechAdapterOptions): LocalSpeechToSpeechAdapter {
  if (!defaultAdapter) {
    defaultAdapter = new LocalSpeechToSpeechAdapter(options);
  }
  return defaultAdapter;
}

export function resetLocalSpeechToSpeechAdapterForTests(): void {
  defaultAdapter = null;
}
