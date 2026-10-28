/**
 * TwilioEngineVoicePort — the shipped implementation of the voice duplex
 * port, composed from the shared engine's public services (the same
 * singletons the desktop duplex route drives — never a private seam):
 *
 *   VoiceRealtimeDuplexSessionService  — the governed turn machine
 *   VoiceMediaStreamDuplexService      — chunk ingest (STT + utterance + agent)
 *   VoiceDuplexEventBus                — reply-audio push (TTS snapshots)
 *   VoicePcmWav                        — the engine's PCM16 → WAV container
 *
 * The agent handler is injected by the composition root (the layer that
 * owns the experience core); with it, a telephone call becomes a governed
 * duplex session — the allowlist already admitted the caller through the
 * channel's approval spine before the stream ever connected.
 */

import {
  getVoiceRealtimeDuplexSessionService,
  type VoiceDuplexAgentHandler,
  type VoiceDuplexSessionSnapshot,
  type VoiceDuplexSpeakHandler,
  type VoiceRealtimeDuplexSessionService,
} from '../../../voice/VoiceRealtimeDuplexSession.js';
import {
  getVoiceMediaStreamDuplexService,
  type VoiceMediaStreamDuplexService,
} from '../../../voice/VoiceMediaStreamDuplex.js';
import { subscribe } from '../../../voice/VoiceDuplexEventBus.js';
import { recordVoiceMetric } from '../../../voice/VoiceMetricsService.js';
import { pcmInt16ToWav } from '../../../voice/VoicePcmWav.js';
import { extractPcm16Mono8kFromWav } from './twilioAudio.js';
import type { TwilioVoiceDuplexHandle, TwilioVoiceDuplexPort } from './TwilioVoiceDuplexPort.js';

export interface TwilioEngineVoicePortDeps {
  /** The engine's duplex session service (defaults to the singleton). */
  duplex?: VoiceRealtimeDuplexSessionService;
  /** The engine's chunked media ingest (defaults to the singleton). */
  media?: VoiceMediaStreamDuplexService;
  /** The governed agent turn handler — supplied by the composition root. */
  agentHandler: VoiceDuplexAgentHandler;
  /** Optional backend TTS handler (engine speak path). */
  speakHandler?: VoiceDuplexSpeakHandler | null;
}

/**
 * Build the engine-backed voice port. The caller MUST own the agent
 * handler (composition root privilege); everything else resolves from
 * the shared engine.
 */
export function createTwilioEngineVoicePort(deps: TwilioEngineVoicePortDeps): TwilioVoiceDuplexPort {
  const duplex = deps.duplex ?? getVoiceRealtimeDuplexSessionService();
  const media = deps.media ?? getVoiceMediaStreamDuplexService();

  return {
    openSession: async (input) => {
      const snapshot = duplex.start({
        surface: 'twilio',
        agentHandler: deps.agentHandler,
        speakHandler: deps.speakHandler ?? null,
        ownerUserId: input.from,
      });

      const duplexSessionId = snapshot.sessionId;
      const unsubscribe = subscribe(duplexSessionId, (event) => {
        const session = event.session as VoiceDuplexSessionSnapshot | undefined;
        const replyAudio = session?.lastTtsAudio ?? null;
        if (!replyAudio) {
          return;
        }
        if (replyAudio.mimeType !== 'audio/wav') {
          // Only uncompressed WAV converts; anything else is refused with a
          // recorded metric — the transport never guesses at audio formats.
          recordVoiceMetric({
            kind: 'duplex',
            ok: false,
            code: 'twilio_tts_unsupported_format',
            message: `Engine TTS mime type ${replyAudio.mimeType} cannot reach the 8 kHz stream.`,
            surface: 'twilio',
            source: 'twilio_media_stream',
          });
          return;
        }
        const wav = Buffer.from(replyAudio.audioBase64, 'base64');
        const pcm16 = extractPcm16Mono8kFromWav(wav);
        if (!pcm16) {
          recordVoiceMetric({
            kind: 'duplex',
            ok: false,
            code: 'twilio_tts_unconvertible_wav',
            message: 'Engine TTS WAV payload was not linear PCM16.',
            surface: 'twilio',
            source: 'twilio_media_stream',
          });
          return;
        }
        input.onReplyPcm16(Buffer.from(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength));
      });

      const handle: TwilioVoiceDuplexHandle = {
        duplexSessionId,
        ingestPcm16Chunk: async (pcm16Le) => {
          // 8 kHz mono PCM16 in the engine's WAV container — the format STT
          // providers accept; the engine keeps VAD, assembly, and agent turns.
          const wav = pcmInt16ToWav(pcm16Le, { sampleRate: 8000 });
          const result = await media.ingestAudioChunk({
            sessionId: duplexSessionId,
            audioBase64: wav.toString('base64'),
            mimeType: 'audio/wav',
            fileName: 'twilio-call.wav',
          });
          recordVoiceMetric({
            kind: 'duplex',
            ok: result.ok,
            code: result.ok ? 'twilio_media_ingest' : 'twilio_media_ingest_failed',
            message: result.ok ? undefined : String(result.error ?? 'chunk ingest failed'),
            surface: 'twilio',
            source: 'twilio_media_stream',
          });
        },
        end: async () => {
          unsubscribe();
          duplex.end(duplexSessionId);
        },
      };
      return handle;
    },
  };
}
