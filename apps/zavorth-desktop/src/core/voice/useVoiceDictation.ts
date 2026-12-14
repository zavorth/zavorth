import { useCallback, useEffect, useRef, useState } from 'react';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { audioMimeType, toWavBlob } from '@/app/companion/companion-audio';
import { rendererLogger } from '../logging/rendererLogger.js';

export interface UseVoiceDictationOptions {
  readonly onTranscript: (text: string) => void;
  readonly onError?: (message: string) => void;
}

export interface VoiceDictationController {
  readonly isRecording: boolean;
  readonly isTranscribing: boolean;
  readonly error: string | null;
  readonly toggle: () => Promise<void>;
  readonly stop: () => void;
  /** Normalized RMS of the live microphone, 0..1. Zero when not recording. */
  readonly readLevel: () => number;
}

interface BrowserSpeechRecognitionEvent {
  readonly results: {
    readonly length: number;
    readonly [index: number]: {
      readonly isFinal: boolean;
      readonly [alt: number]: { readonly transcript: string };
    };
  };
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { readonly error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode audio blob.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Shared real voice dictation hook wired to Zavorth's Gateway STT backend
 * (`voice.transcribe` -> `ZavorthSpeechToTextBridge` -> `SttBackendRegistry`).
 * Gracefully degrades to Web Speech API only when the Gateway client is offline.
 */
export function useVoiceDictation(options: UseVoiceDictationOptions): VoiceDictationController {
  const { onTranscript, onError } = options;
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sampleBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  const onErrorRef = useRef(onError);

  onTranscriptRef.current = onTranscript;
  onErrorRef.current = onError;

  const cleanupMedia = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    void audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
    analyserRef.current = null;
    sampleBufferRef.current = null;
    mediaRecorderRef.current = null;
    chunksRef.current = [];
  }, []);

  const readLevel = useCallback((): number => {
    const analyser = analyserRef.current;
    const buffer = sampleBufferRef.current;
    if (!analyser || !buffer) return 0;
    analyser.getByteTimeDomainData(buffer);
    let sum = 0;
    for (let index = 0; index < buffer.length; index += 1) {
      const centered = (buffer[index] ?? 128) - 128;
      sum += centered * centered;
    }
    return Math.min(1, Math.sqrt(sum / buffer.length) / 128);
  }, []);

  const stop = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch (err: unknown) {
        rendererLogger.warn('[useVoiceDictation] Failed to stop Web Speech recognition:', err);
      }
      speechRecRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch (err: unknown) {
        rendererLogger.warn('[useVoiceDictation] Failed to stop MediaRecorder:', err);
        cleanupMedia();
      }
    }
    setIsRecording(false);
  }, [cleanupMedia]);

  useEffect(() => () => {
    stop();
    cleanupMedia();
  }, [cleanupMedia, stop]);

  const startWebSpeechFallback = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      const msg = 'Voice transcription requires a connected Gateway or browser speech support.';
      setError(msg);
      onErrorRef.current?.(msg);
      return;
    }
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = navigator.language || 'en';
    rec.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        const item = event.results[i];
        if (item?.isFinal && item[0]?.transcript) {
          parts.push(item[0].transcript.trim());
        }
      }
      const joined = parts.join(' ').trim();
      if (joined) onTranscriptRef.current(joined);
    };
    rec.onerror = (ev) => {
      const msg = `Voice recognition failed (${ev.error}).`;
      setError(msg);
      onErrorRef.current?.(msg);
      setIsRecording(false);
    };
    rec.onend = () => {
      speechRecRef.current = null;
      setIsRecording(false);
    };
    speechRecRef.current = rec;
    setIsRecording(true);
    rec.start();
  }, []);

  const toggle = useCallback(async () => {
    if (isTranscribing) return;
    if (isRecording) {
      stop();
      return;
    }

    setError(null);
    const client = getRendererGatewayClient();
    const canUseGatewayStt =
      Boolean(client && typeof client.transcribeVoice === 'function') &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!canUseGatewayStt) {
      startWebSpeechFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      try {
        const AudioCtxCtor =
          typeof window !== 'undefined'
            ? window.AudioContext ||
              (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
            : undefined;
        if (AudioCtxCtor) {
          const context = new AudioCtxCtor();
          const source = context.createMediaStreamSource(stream);
          const analyser = context.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          audioContextRef.current = context;
          analyserRef.current = analyser;
          sampleBufferRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        }
      } catch (meterError: unknown) {
        rendererLogger.debug('[useVoiceDictation] Microphone meter unavailable:', meterError);
      }
      const mime = audioMimeType();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const recordedType = recorder.mimeType || mime || 'audio/webm';
        const rawBlob = new Blob(chunksRef.current, { type: recordedType });
        cleanupMedia();
        setIsRecording(false);

        if (rawBlob.size === 0) return;

        setIsTranscribing(true);
        void (async () => {
          try {
            let payloadBlob = rawBlob;
            let payloadMime = recordedType;
            try {
              payloadBlob = await toWavBlob(rawBlob);
              payloadMime = 'audio/wav';
            } catch (convErr: unknown) {
              rendererLogger.warn('[useVoiceDictation] WAV conversion skipped, sending raw recording:', convErr);
            }
            const audioBase64 = await blobToBase64(payloadBlob);
            const activeClient = getRendererGatewayClient();
            if (!activeClient || typeof activeClient.transcribeVoice !== 'function') {
              throw new Error('Gateway STT client disconnected before transcription.');
            }
            const result = await activeClient.transcribeVoice({
              audioBase64,
              mimeType: payloadMime,
            });
            const text = (result?.text ?? '').trim();
            if (text) {
              onTranscriptRef.current(text);
            }
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            setError(msg);
            onErrorRef.current?.(msg);
          } finally {
            setIsTranscribing(false);
          }
        })();
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch (err: unknown) {
      cleanupMedia();
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      onErrorRef.current?.(msg);
    }
  }, [cleanupMedia, isRecording, isTranscribing, startWebSpeechFallback, stop]);

  return {
    isRecording,
    isTranscribing,
    error,
    toggle,
    stop,
    readLevel,
  };
}
