import WebSocket, { type RawData } from 'ws';
import { z } from 'zod';
import { getEnv } from '../../../shared/config/env.js';
import type {
  MeetingTranscriptionProvider,
  MeetingTranscriptionProviderSession,
} from '../../../domain/meeting/MeetingAgentParticipationContract.js';
import type { MeetingParticipationReadiness } from '../../../domain/meeting/MeetingParticipationContract.js';
import { configuredMeetingProviderReadiness } from '../../../domain/meeting/MeetingProviderReadiness.js';
import type { MeetingRealtimeWebSocketFactory } from './OpenAiMeetingRealtimeProvider.js';

const DEFAULT_MODEL = 'gpt-4o-mini-transcribe';
const MAX_BUFFERED_INPUT_BYTES = 1_000_000;

const configSchema = z.object({
  apiKey: z.string().trim().min(1).max(512).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  transcriptionModel: z.string().trim().min(1).max(200).optional(),
  language: z.string().trim().min(1).max(40).optional(),
  prompt: z.string().trim().min(1).max(4_096).optional(),
  silenceDurationMs: z.number().int().min(100).max(5_000).optional(),
  vadThreshold: z.number().min(0).max(1).optional(),
  connectTimeoutMs: z.number().int().min(1_000).max(60_000).optional(),
}).passthrough();

export class OpenAiMeetingTranscriptionProvider implements MeetingTranscriptionProvider {
  readonly id = 'openai-compatible-whisper';
  readonly aliases = ['openai', 'openai-realtime-transcription'];

  constructor(private readonly options: {
    readonly environment?: Readonly<Record<string, string | undefined>>;
    readonly webSocketFactory?: MeetingRealtimeWebSocketFactory;
  } = {}) {}

  readiness(config: Readonly<Record<string, unknown>>): MeetingParticipationReadiness {
    return configuredMeetingProviderReadiness(this, config);
  }

  hasCredentials(config: Readonly<Record<string, unknown>>): boolean {
    return Boolean(this.apiKey(config));
  }

  validateConfig(config: Readonly<Record<string, unknown>>): string | undefined {
    return configSchema.safeParse(config).success
      ? undefined
      : 'OpenAI realtime transcription configuration is invalid.';
  }

  async connect(
    request: Parameters<MeetingTranscriptionProvider['connect']>[0],
  ): Promise<MeetingTranscriptionProviderSession> {
    const parsed = configSchema.safeParse(request.config);
    if (!parsed.success) throw new Error('OpenAI realtime transcription configuration is invalid.');
    const config = parsed.data;
    const apiKey = this.apiKey(request.config);
    if (!apiKey) throw new Error('OpenAI realtime transcription credentials are required.');
    const factory = this.options.webSocketFactory || ((target, headers) => new WebSocket(target, { headers }));
    const socket = factory('wss://api.openai.com/v1/realtime?intent=transcription', {
      Authorization: `Bearer ${apiKey}`,
    });

    return await new Promise<MeetingTranscriptionProviderSession>((resolve, reject) => {
      let ready = false;
      let settled = false;
      let manuallyClosing = false;
      const timeout = setTimeout(() => {
        fail(new Error('OpenAI realtime transcription did not confirm the session before the connection timeout.'));
        socket.close();
      }, config.connectTimeoutMs || 20_000);
      timeout.unref();

      const session: MeetingTranscriptionProviderSession = {
        isConnected: () => ready && !manuallyClosing && socket.readyState === WebSocket.OPEN,
        sendInput: (audio) => {
          if (!session.isConnected()) throw new Error('OpenAI realtime transcription is not connected.');
          if (!audio.byteLength || audio.byteLength % 2 !== 0) {
            throw new Error('OpenAI realtime transcription input must be non-empty PCM16 audio.');
          }
          if (socket.bufferedAmount > MAX_BUFFERED_INPUT_BYTES) {
            throw new Error('OpenAI realtime transcription input backpressure exceeded the bounded queue.');
          }
          sendEvent({ type: 'input_audio_buffer.append', audio: audio.toString('base64') });
        },
        close: async () => {
          manuallyClosing = true;
          ready = false;
          clearTimeout(timeout);
          await closeSocket(socket);
        },
      };

      const sendEvent = (event: Record<string, unknown>): void => {
        if (socket.readyState !== WebSocket.OPEN || manuallyClosing) {
          throw new Error('OpenAI realtime transcription WebSocket is not open.');
        }
        socket.send(JSON.stringify(event));
      };
      const fail = (error: Error): void => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(error);
        } else if (ready && !manuallyClosing) {
          request.events.onError(error);
        }
      };

      socket.on('open', () => {
        try {
          sendEvent({
            type: 'session.update',
            session: {
              type: 'transcription',
              audio: {
                input: {
                  format: { type: 'audio/pcm', rate: 24_000 },
                  transcription: {
                    model: config.transcriptionModel || config.model || DEFAULT_MODEL,
                    ...(config.language ? { language: config.language } : {}),
                    ...(config.prompt ? { prompt: config.prompt } : {}),
                  },
                  turn_detection: {
                    type: 'server_vad',
                    threshold: config.vadThreshold ?? 0.5,
                    prefix_padding_ms: 300,
                    silence_duration_ms: config.silenceDurationMs || 800,
                  },
                },
              },
            },
          });
        } catch (error) {
          fail(error instanceof Error ? error : new Error(String(error)));
        }
      });
      socket.on('message', (raw: RawData) => {
        try {
          const event = parseEvent(raw);
          if (event.type === 'session.updated' || event.type === 'transcription_session.updated') {
            if (!settled) {
              ready = true;
              settled = true;
              clearTimeout(timeout);
              resolve(session);
            }
            return;
          }
          if (event.type === 'conversation.item.input_audio_transcription.completed') {
            const text = cleanTranscript(event.transcript);
            if (text) request.events.onTranscript(text);
            return;
          }
          if (event.type === 'input_audio_buffer.speech_started') {
            request.events.onSpeechStart?.();
            return;
          }
          if (event.type === 'error') {
            const providerError = isRecord(event.error) ? event.error : undefined;
            throw new Error(typeof providerError?.message === 'string'
              ? `OpenAI realtime transcription error: ${providerError.message}`
              : 'OpenAI realtime transcription reported an unspecified provider error.');
          }
        } catch (error) {
          fail(error instanceof Error ? error : new Error(String(error)));
          if (socket.readyState === WebSocket.OPEN) socket.close();
        }
      });
      socket.on('error', (error) => {
        fail(new Error(`OpenAI realtime transcription WebSocket failed: ${error.message}`, { cause: error }));
      });
      socket.on('close', (code, reason) => {
        ready = false;
        clearTimeout(timeout);
        const detail = reason.toString().trim();
        if (!settled) {
          settled = true;
          reject(new Error(`OpenAI realtime transcription closed before readiness (${code})${detail ? `: ${detail}` : '.'}`));
        } else if (!manuallyClosing) {
          request.events.onClose(`OpenAI realtime transcription closed (${code})${detail ? `: ${detail}` : '.'}`);
        }
      });
    });
  }

  private apiKey(config: Readonly<Record<string, unknown>>): string | undefined {
    if (typeof config.apiKey === 'string' && config.apiKey.trim()) return config.apiKey.trim();
    const configured = this.options.environment
      ? this.options.environment.OPENAI_API_KEY
      : getEnv().OPENAI_API_KEY;
    return typeof configured === 'string' && configured.trim() ? configured.trim() : undefined;
  }
}

function parseEvent(raw: RawData): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw.toString());
  if (!isRecord(parsed) || typeof parsed.type !== 'string') {
    throw new Error('OpenAI realtime transcription emitted an invalid event.');
  }
  return parsed;
}

function cleanTranscript(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() && value.length <= 16_384 ? value.trim() : undefined;
}

async function closeSocket(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.CLOSED) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve();
    };
    const timeout = setTimeout(() => {
      socket.terminate();
      finish();
    }, 2_000);
    timeout.unref();
    socket.once('close', finish);
    try {
      socket.close();
    } catch {
      socket.terminate();
      finish();
    }
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
