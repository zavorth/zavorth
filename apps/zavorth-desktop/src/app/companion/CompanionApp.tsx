import {
  type ChangeEvent,
  type ClipboardEvent,
  type CSSProperties,
  type DragEvent,
  type FC,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  IconArrowUp,
  IconArrowUpRight,
  IconCheck,
  IconCopy,
  IconCornerUpLeft,
  IconDeviceDesktop,
  IconExternalLink,
  IconFileText,
  IconMicrophone,
  IconPhoto,
  IconSquare,
  IconTerminal2,
  IconVolume,
  IconVolumeOff,
  IconX,
} from '@tabler/icons-react';
import {
  useTheme,
  useTranslator,
  type MessageKey,
} from '@zavorth/ui';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { CompactMarkdown, isComplexCompanionResponse } from './CompactMarkdown';
import { audioMimeType, toWavBlob } from './companion-audio';
import './companion.css';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export type CompanionPhase = 'listening' | 'thinking' | 'action' | 'response' | 'composer';

export interface CompanionAttachmentItem {
  readonly id: string;
  readonly name: string;
  readonly thumbnailDataUrl?: string;
  readonly byteSize?: number;
  readonly mimeType?: string;
  readonly dataUrl?: string;
  readonly captureId?: string;
  readonly kind?: 'image' | 'audio' | 'video' | 'file';
  readonly durationMs?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface CompanionActionInfo {
  readonly kind: 'app' | 'project';
  readonly label: string;
  readonly done: boolean;
}

export interface CompanionAppProps {
  readonly initialPhase?: CompanionPhase;
  readonly onDismiss?: () => void;
  readonly onDispatchPrompt?: (
    prompt: string,
    attachments: readonly CompanionAttachmentItem[],
  ) => Promise<void> | void;
  readonly onCaptureScreen?: () => Promise<CompanionAttachmentItem | null>;
  readonly onCancel?: () => Promise<void> | void;
  /** False for the in-app fallback, which must not resize the native card. */
  readonly manageWindowSize?: boolean;
  /**
   * True only for the dedicated Companion window. That window is frameless, so
   * its header strip opts into Electron's app-region drag. The in-app fallback
   * must never claim a drag region: it lives inside the main window, where a
   * drag region would move the whole app instead of the card.
   */
  readonly standalone?: boolean;
}

interface CompanionEventPayload {
  readonly type?: string;
  readonly token?: string;
  readonly text?: string;
  readonly message?: string;
  readonly phase?: CompanionPhase;
  readonly label?: string;
  readonly kind?: 'app' | 'project';
  readonly done?: boolean;
}

interface PendingCompanionSubmission {
  readonly prompt: string;
  readonly quote: string | null;
  readonly attachments: readonly CompanionAttachmentItem[];
}

const DRAG_STYLE = { WebkitAppRegion: 'drag' } as unknown as CSSProperties;
const NO_DRAG_STYLE = { WebkitAppRegion: 'no-drag' } as unknown as CSSProperties;
const WAVE_WEIGHTS = [0.55, 0.9, 1.0, 0.85, 0.5] as const;
const WAVE_OFFSETS = [0.0, 1.1, 2.2, 3.3, 4.4] as const;
const MAX_RECORDING_MS = 60_000;
const MIN_RECORDING_MS = 350;
const MIN_RECORDING_BYTES = 1_200;
const MAX_ATTACHMENT_BYTES = 32 * 1024 * 1024;
const SHADOW_PADDING_X = 32;
const SHADOW_PADDING_Y = 36;
const KNOWN_ERROR_PREFIXES = ['companion.', 'surface.', 'settings.', 'capture.'] as const;

function isKnownErrorKey(value: string): value is MessageKey {
  return KNOWN_ERROR_PREFIXES.some((prefix) => value.startsWith(prefix));
}

export const CompanionApp: FC<CompanionAppProps> = ({
  initialPhase = 'composer',
  onDismiss,
  onDispatchPrompt,
  onCaptureScreen,
  onCancel,
  manageWindowSize = true,
  standalone = false,
}) => {
  const t = useTranslator();
  const { resolvedMode } = useTheme();
  const isLight = resolvedMode === 'light';

  // App-regions are a native-window concern only. The in-app fallback renders
  // the very same markup inside the main window, so it stays completely
  // region-free instead of stealing the main window's own drag behaviour.
  const dragStyle = standalone ? DRAG_STYLE : undefined;
  const noDragStyle = standalone ? NO_DRAG_STYLE : undefined;

  const [phase, setPhase] = useState<CompanionPhase>(initialPhase);
  const [prompt, setPrompt] = useState<string>('');
  const [followUpPrompt, setFollowUpPrompt] = useState<string>('');
  const [isFollowUpOpen, setIsFollowUpOpen] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string>('');
  const [responseText, setResponseText] = useState<string>('');
  const [actionInfo, setActionInfo] = useState<CompanionActionInfo | null>(null);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [duplexVoiceActive, setDuplexVoiceActive] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<CompanionAttachmentItem[]>([]);
  const [contextQuote, setContextQuote] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const [customSize, setCustomSize] = useState<{
    readonly width: number | null;
    readonly height: number | null;
  }>({ width: null, height: null });
  const [modalTarget, setModalTarget] = useState<
    | { readonly kind: 'quote'; readonly text: string }
    | { readonly kind: 'attachment'; readonly item: CompanionAttachmentItem }
    | null
  >(null);

  const glassRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const followUpInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const responseBodyRef = useRef<HTMLDivElement>(null);
  const transcriptWrapRef = useRef<HTMLDivElement>(null);
  const transcriptSpanRef = useRef<HTMLSpanElement>(null);
  const waveBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const userScrolledUpRef = useRef<boolean>(false);
  const pendingSubmissionRef = useRef<PendingCompanionSubmission | null>(null);
  const dispatchInFlightRef = useRef<number | null>(null);
  const nextDispatchTokenRef = useRef<number>(0);
  const cancelRestoredRef = useRef<boolean>(false);
  const submitVoiceRef = useRef<((audio: CompanionAttachmentItem) => void) | null>(null);
  const discardRecordingRef = useRef<boolean>(false);
  const phaseRef = useRef<CompanionPhase>(phase);
  const isMountedRef = useRef<boolean>(true);

  useLayoutEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const translateError = useCallback(
    (value: string | null): string | null => {
      if (!value) return null;
      const clean = value.trim();
      if (!clean) return null;
      return isKnownErrorKey(clean) ? t(clean) : clean;
    },
    [t],
  );

  const handleDismiss = useCallback(() => {
    discardRecordingRef.current = true;
    // Hiding the card does not unmount it; leave the listening phase so the
    // microphone track and MediaRecorder are actually stopped.
    setPhase((current) => (current === 'listening' ? 'composer' : current));
    setModalTarget(null);
    setIsFollowUpOpen(false);
    if (onDismiss) {
      onDismiss();
    } else {
      void getSurfaceDesktopApi()?.companion?.dismiss?.();
    }
  }, [onDismiss]);

  // Apply custom size imperatively so ResizeObserver & CSS morph transitions stay in sync
  useLayoutEffect(() => {
    const el = glassRef.current;
    if (!el) return;

    const isCardPhase = phase === 'composer' || phase === 'response';
    if (isCardPhase && customSize.width !== null) {
      el.style.width = `${customSize.width}px`;
    } else {
      el.style.width = '';
    }
    if (isCardPhase && customSize.height !== null) {
      el.style.height = `${customSize.height}px`;
    } else {
      el.style.height = '';
    }
  }, [phase, customSize]);

  // Notify Electron BrowserWindow of the glass card's dimensions + shadow margin.
  // The observer is the single source of resize: adding content to the deps
  // would re-run the effect and ask the window to resize on every token.
  useEffect(() => {
    if (!manageWindowSize) return;
    const el = glassRef.current;
    if (!el) return;

    const notifyResize = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (width > 0 && height > 0) {
        getSurfaceDesktopApi()?.companion?.resize?.({
          width: width + SHADOW_PADDING_X,
          height: height + SHADOW_PADDING_Y,
        });
      }
    };

    notifyResize();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(() => notifyResize());
    observer.observe(el);
    return () => observer.disconnect();
  }, [manageWindowSize]);

  // Real microphone-reactive wave plus an actual MediaRecorder capture. The
  // recording is sent as an audio attachment to the connected model; it never
  // pretends to transcribe locally.
  useEffect(() => {
    if (phase !== 'listening') return;

    let rafId: number | null = null;
    let micStream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let freqData: Uint8Array<ArrayBuffer> | null = null;
    let recorder: MediaRecorder | null = null;
    let maxTimer: number | null = null;
    let cancelled = false;
    const chunks: Blob[] = [];
    const startedAt = performance.now();

    const discardIfRequested = () => discardRecordingRef.current;

    const fail = (key: MessageKey) => {
      // The effect may have been cleaned up while getUserMedia was still
      // pending (the operator pressed Esc or moved on). A late denial must not
      // overwrite the phase of the turn they already submitted.
      if (cancelled || !isMountedRef.current) return;
      setErrorText(t(key));
      setIsStreaming(false);
      setPhase('composer');
    };

    const startMic = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        fail('companion.microphoneUnavailable');
        return;
      }
      try {
        const requestAccess = getSurfaceDesktopApi()?.requestMicrophoneAccess;
        if (requestAccess) {
          const granted = await requestAccess();
          if (!granted) {
            fail('companion.microphoneUnavailable');
            return;
          }
        }
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        micStream = stream;

        if (typeof MediaRecorder === 'function') {
          try {
            recorder = new MediaRecorder(stream, { mimeType: audioMimeType() });
            recorder.addEventListener('dataavailable', (event) => {
              if (event.data.size > 0) chunks.push(event.data);
            });
            recorder.addEventListener('stop', () => {
              const durationMs = Math.round(performance.now() - startedAt);
              const mimeType = recorder?.mimeType || 'audio/webm';
              const blob = new Blob(chunks, { type: mimeType });
              if (discardIfRequested() || !isMountedRef.current) return;
              // A newer turn (for example, the operator typed and sent before
              // the recorder finalized) owns the card now; do not append a
              // second voice turn behind it.
              if (phaseRef.current !== 'composer') return;
              if (durationMs < MIN_RECORDING_MS || blob.size < MIN_RECORDING_BYTES) {
                return;
              }
              void (async () => {
                const audioBlob = await toWavBlob(blob).catch(() => blob);
                if (discardIfRequested() || !isMountedRef.current) return;
                if (phaseRef.current !== 'composer') return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (discardIfRequested() || !isMountedRef.current) return;
                  if (phaseRef.current !== 'composer') return;
                  const dataUrl = typeof reader.result === 'string' ? reader.result : null;
                  if (!dataUrl) {
                    setErrorText(t('companion.attachmentReadFailed'));
                    return;
                  }
                  const item: CompanionAttachmentItem = {
                    id: crypto.randomUUID(),
                    name: t('companion.voiceAttachmentName'),
                    byteSize: audioBlob.size,
                    mimeType: audioBlob.type || mimeType,
                    dataUrl,
                    kind: 'audio',
                    durationMs,
                  };
                  setAttachments((prev) => [...prev, item]);
                  submitVoiceRef.current?.(item);
                };
                reader.readAsDataURL(audioBlob);
              })();
            });
            recorder.start();
            maxTimer = window.setTimeout(() => {
              if (isMountedRef.current) setPhase('composer');
            }, MAX_RECORDING_MS);
          } catch {
            fail('companion.audioRecordingFailed');
            return;
          }
        } else {
          fail('companion.audioRecordingFailed');
          return;
        }

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { readonly webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        fail('companion.microphoneUnavailable');
      }
    };

    void startMic();

    const tick = (now: number) => {
      if (cancelled) return;
      const tSec = (now - startedAt) / 1000;

      let micLevel = 0;
      if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        const bins = Math.min(12, freqData.length);
        for (let k = 0; k < bins; k += 1) {
          sum += freqData[k] ?? 0;
        }
        micLevel = bins > 0 ? Math.min(1, (sum / (bins * 255)) * 2.6) : 0;
      }

      waveBarRefs.current.forEach((bar, idx) => {
        if (!bar) return;
        const w = WAVE_WEIGHTS[idx % WAVE_WEIGHTS.length] ?? 0.7;
        const p = WAVE_OFFSETS[idx % WAVE_OFFSETS.length] ?? 0;
        const rawWave =
          micLevel > 0.06
            ? 0.28 +
              Math.max(
                micLevel,
                Math.abs(Math.sin(tSec * 7.2 + p) * 0.55 + Math.cos(tSec * 11.4 - p) * 0.25),
              ) *
                w
            : 0.24 + (0.5 + 0.5 * Math.sin(tSec * 2.6 + p)) * 0.34 * w;
        const scale = Math.min(1, Math.max(0.18, rawWave));
        const alpha = 0.42 + scale * 0.52;
        bar.style.transform = `scaleY(${scale.toFixed(3)})`;
        bar.style.opacity = alpha.toFixed(2);
      });

      rafId = window.requestAnimationFrame(tick);
    };

    if (typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      if (maxTimer !== null) window.clearTimeout(maxTimer);
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch (error) { rendererLogger.debug('The recorder can already be inactive if the track ended first.', error); }
      }
      if (micStream) {
        micStream.getTracks().forEach((track) => track.stop());
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
      }
    };
  }, [phase, t]);

  // Detect live transcript horizontal overflow for left-edge mask
  useEffect(() => {
    const wrap = transcriptWrapRef.current;
    const span = transcriptSpanRef.current;
    if (!wrap || !span) return;
    wrap.classList.toggle('is-overflowing', span.scrollWidth > wrap.clientWidth);
  }, [transcript, phase]);

  // Auto-scroll streamed response unless user scrolled up
  useEffect(() => {
    const body = responseBodyRef.current;
    if (!body || userScrolledUpRef.current) return;
    body.scrollTop = body.scrollHeight;
  }, [responseText, phase]);

  // Global keyboard shortcuts (Escape, Enter to open follow-up in response)
  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (modalTarget) {
          setModalTarget(null);
          return;
        }
        if (isFollowUpOpen) {
          setIsFollowUpOpen(false);
          return;
        }
        handleDismiss();
        return;
      }

      if (
        e.key === 'Enter' &&
        phase === 'response' &&
        !isFollowUpOpen &&
        !modalTarget &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        e.preventDefault();
        setIsFollowUpOpen(true);
        window.setTimeout(() => followUpInputRef.current?.focus(), 40);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDismiss, isFollowUpOpen, modalTarget, phase]);

  // Subscribe to real backend Companion stream events
  useEffect(() => {
    const unsubscribe = getSurfaceDesktopApi()?.companion?.onEvent?.((event: unknown) => {
      if (!event || typeof event !== 'object') return;
      const payload = event as CompanionEventPayload;

      if (payload.type === 'token' && typeof payload.token === 'string') {
        setPhase('response');
        setIsStreaming(true);
        setErrorText(null);
        setResponseText((prev) => prev + payload.token);
      } else if (payload.type === 'transcript' && typeof payload.text === 'string') {
        setTranscript(payload.text);
      } else if (payload.type === 'thinking') {
        setPhase('thinking');
        setIsStreaming(true);
      } else if (payload.type === 'action' && typeof payload.label === 'string') {
        setActionInfo({
          kind: payload.kind === 'project' ? 'project' : 'app',
          label: payload.label,
          done: Boolean(payload.done),
        });
        setPhase('action');
      } else if (payload.type === 'completed') {
        setIsStreaming(false);
        setDuplexVoiceActive(false);
        pendingSubmissionRef.current = null;
      } else if (payload.type === 'reset') {
        setIsStreaming(false);
        setDuplexVoiceActive(false);
        setResponseText('');
        setActionInfo(null);
        setErrorText(null);
        setPhase('composer');
      } else if (payload.type === 'error') {
        setIsStreaming(false);
        setDuplexVoiceActive(false);
        setResponseText('');
        setActionInfo(null);
        setPhase('composer');
        const message = typeof payload.message === 'string' ? payload.message : null;
        setErrorText(translateError(message));
        restorePendingSubmission();
      } else if (payload.type === 'duplex-speaking') {
        setDuplexVoiceActive(true);
      }
    });

    return () => {
      unsubscribe?.();
    };
  }, []);

  // Subscribe to summon context (selected text from OS / active editor)
  useEffect(() => {
    const unsubscribe = getSurfaceDesktopApi()?.companion?.onContext?.((payload) => {
      const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
      // The window is hidden, not destroyed, so every summon delivers its
      // context (empty included) and clears any quote from a previous summon.
      setContextQuote(text || null);
      setPhase('composer');
      setIsStreaming(false);
      setIsFollowUpOpen(false);
      setActionInfo(null);
      setErrorText(null);
      setResponseText('');
      userScrolledUpRef.current = false;
      window.setTimeout(() => textareaRef.current?.focus(), 0);
    });

    return () => {
      unsubscribe?.();
    };
  }, []);

  // Persisted mute state belongs to the main process; keep the card in sync
  // with the settings file and with mute changes requested by either window.
  useEffect(() => {
    const api = getSurfaceDesktopApi()?.companion;
    let cancelled = false;

    const settingsPromise = api?.getSettings?.();
    if (settingsPromise) {
      void settingsPromise
        .then((settings) => {
          if (!cancelled && settings) setIsMuted(settings.voiceMuted === true);
        })
        .catch(() => {});
    }

    const unsubscribe = api?.onVoiceMuted?.((payload) => {
      setIsMuted(Boolean(payload?.muted));
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const readAttachmentFiles = useCallback(
    (files: readonly File[]) => {
      files.forEach((file) => {
        if (file.size > MAX_ATTACHMENT_BYTES) {
          setErrorText(t('companion.attachmentTooLarge'));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (!isMountedRef.current) return;
          const dataUrl = typeof reader.result === 'string' ? reader.result : null;
          if (!dataUrl) {
            setErrorText(t('companion.attachmentReadFailed'));
            return;
          }
          const kind: CompanionAttachmentItem['kind'] = file.type.startsWith('image/')
            ? 'image'
            : file.type.startsWith('audio/')
              ? 'audio'
              : file.type.startsWith('video/')
                ? 'video'
                : 'file';
          const item: CompanionAttachmentItem = {
            id: crypto.randomUUID(),
            name: file.name || t('companion.fileAttachmentName'),
            thumbnailDataUrl: kind === 'image' ? dataUrl : undefined,
            byteSize: file.size,
            mimeType: file.type || 'application/octet-stream',
            dataUrl,
            kind,
          };
          setAttachments((prev) => [...prev, item]);
          setErrorText(null);
        };
        reader.onerror = () => {
          if (isMountedRef.current) setErrorText(t('companion.attachmentReadFailed'));
        };
        reader.readAsDataURL(file);
      });
    },
    [t],
  );

  // Global clipboard paste (images, audio and files)
  useEffect(() => {
    const handlePaste = (e: globalThis.ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const files: File[] = [];
      for (const item of items) {
        if (item.kind !== 'file') continue;
        const file = item.getAsFile();
        if (file) files.push(file);
      }
      if (files.length > 0) {
        readAttachmentFiles(files);
        setPhase((current) => (current === 'listening' ? 'composer' : current));
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [readAttachmentFiles]);

  const restorePendingSubmission = useCallback(() => {
    const pending = pendingSubmissionRef.current;
    if (!pending) return;
    pendingSubmissionRef.current = null;
    if (pending.prompt) setPrompt(pending.prompt);
    if (pending.quote) setContextQuote(pending.quote);
    if (pending.attachments.length > 0) setAttachments([...pending.attachments]);
  }, []);

  const dispatchSubmission = useCallback(
    async (
      rawPrompt: string,
      items: readonly CompanionAttachmentItem[],
      includeQuote: boolean,
    ) => {
      const cleanPrompt = rawPrompt.trim();
      if (!cleanPrompt && items.length === 0) {
        setErrorText(t('companion.empty'));
        return;
      }
      // A voice recording can finalize a moment after the operator submits
      // text. Only one dispatch may own the card, otherwise the later one
      // overwrites the draft/attachments of the turn already in flight.
      if (dispatchInFlightRef.current !== null) return;
      const dispatchToken = nextDispatchTokenRef.current + 1;
      nextDispatchTokenRef.current = dispatchToken;
      dispatchInFlightRef.current = dispatchToken;
      cancelRestoredRef.current = false;

      const quote = includeQuote ? contextQuote : null;
      const composedPrompt = quote
        ? `[Context: Selected Text]\n"${quote}"\n\n${cleanPrompt}`.trim()
        : cleanPrompt;
      const snapshot: PendingCompanionSubmission = {
        prompt: cleanPrompt,
        quote,
        attachments: [...items],
      };
      pendingSubmissionRef.current = snapshot;

      setErrorText(null);
      setPhase('thinking');
      setIsStreaming(true);
      setResponseText('');
      setActionInfo(null);
      userScrolledUpRef.current = false;

      try {
        if (onDispatchPrompt) {
          await onDispatchPrompt(composedPrompt, items);
        } else {
          const api = getSurfaceDesktopApi()?.companion;
          if (!api?.dispatchPrompt) {
            throw new Error('companion.noDispatcher');
          }
          const result = await api.dispatchPrompt({
            prompt: composedPrompt,
            attachmentIds: items.map((item) => item.id),
            attachments: items,
          });
          if (result && typeof result === 'object' && result.ok === false) {
            throw new Error(result.error || 'surface.error.promptRejected');
          }
        }

        // A fast local provider can emit `completed` before this ack
        // resolves, which clears `pendingSubmissionRef`. The draft still
        // belongs to this accepted turn, so clear it unless the operator
        // cancelled, restored the draft for a retry, or sent a newer turn.
        const isLatestDispatch = nextDispatchTokenRef.current === dispatchToken;
        if (
          isLatestDispatch &&
          (pendingSubmissionRef.current === snapshot || !cancelRestoredRef.current)
        ) {
          setPrompt('');
          setFollowUpPrompt('');
          setIsFollowUpOpen(false);
          if (quote) setContextQuote(null);
          setAttachments([]);
        }
      } catch (error) {
        if (pendingSubmissionRef.current === snapshot) {
          pendingSubmissionRef.current = null;
        }
        if (cancelRestoredRef.current || nextDispatchTokenRef.current !== dispatchToken) {
          return;
        }
        setIsStreaming(false);
        setPhase('composer');
        const message = error instanceof Error ? error.message.trim() : '';
        setErrorText(translateError(message || 'surface.error.promptRejected'));
      } finally {
        if (dispatchInFlightRef.current === dispatchToken) {
          dispatchInFlightRef.current = null;
        }
      }
    },
    [contextQuote, onDispatchPrompt, t, translateError],
  );

  const submitText = useCallback(
    (rawText: string, includeQuote: boolean) => {
      void dispatchSubmission(rawText, attachments, includeQuote);
    },
    [attachments, dispatchSubmission],
  );

  const submitVoice = useCallback(
    (audio: CompanionAttachmentItem) => {
      const items = [...attachments, audio];
      const currentPrompt = prompt.trim();
      void dispatchSubmission(currentPrompt, items, true);
    },
    [attachments, dispatchSubmission, prompt],
  );

  useEffect(() => {
    submitVoiceRef.current = submitVoice;
    return () => {
      submitVoiceRef.current = null;
    };
  }, [submitVoice]);

  const handleCancel = useCallback(() => {
    discardRecordingRef.current = true;
    cancelRestoredRef.current = true;
    dispatchInFlightRef.current = null;
    setIsStreaming(false);
    setPhase('composer');
    setErrorText(null);
    restorePendingSubmission();

    if (onCancel) {
      void onCancel();
      return;
    }
    void getSurfaceDesktopApi()?.companion?.cancel?.();
  }, [onCancel, restorePendingSubmission]);

  const startListening = useCallback(() => {
    discardRecordingRef.current = false;
    setErrorText(null);
    setIsFollowUpOpen(false);
    setPhase('listening');
  }, []);

  const stopListeningAndSend = useCallback(() => {
    setPhase((current) => (current === 'listening' ? 'composer' : current));
  }, []);

  const handleMuteToggle = useCallback(() => {
    const next = !isMuted;
    setIsMuted(next);
    const api = getSurfaceDesktopApi()?.companion;
    if (!api?.setVoiceMuted) return;
    void api
      .setVoiceMuted(next)
      .then((result) => {
        if (result?.settings) {
          setIsMuted(result.settings.voiceMuted === true);
        } else if (result && result.ok === false) {
          setIsMuted(!next);
        }
      })
      .catch(() => setIsMuted(!next));
  }, [isMuted]);

  const handleTextareaChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setPrompt(e.target.value);
    if (customSize.height === null) {
      e.target.style.height = 'auto';
      e.target.style.height = `${Math.min(82, e.target.scrollHeight)}px`;
    }
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitText(prompt, true);
    }
  };

  const handleFollowUpKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitText(followUpPrompt, false);
    }
  };

  const handleCaptureScreen = async () => {
    try {
      if (onCaptureScreen) {
        const item = await onCaptureScreen();
        if (item) setAttachments((prev) => [...prev, item]);
        return;
      }
      const res = await getSurfaceDesktopApi()?.companion?.captureScreen?.();
      if (res && typeof res === 'object' && 'ok' in res && (res as { ok: boolean }).ok) {
        const data = (
          res as {
            data?: {
              captureId?: string;
              thumbnailDataUrl?: string;
              byteSize?: number;
              width?: number;
              height?: number;
            };
          }
        ).data;
        if (!data?.captureId) {
          setErrorText(t('companion.captureFailed'));
          return;
        }
        setAttachments((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            name: t('companion.screenCaptureName'),
            thumbnailDataUrl: data.thumbnailDataUrl,
            byteSize: data.byteSize,
            mimeType: 'image/png',
            captureId: data.captureId,
            kind: 'image',
            width: data.width,
            height: data.height,
          },
        ]);
        setErrorText(null);
      } else {
        const errorValue =
          res && typeof res === 'object' && 'error' in res
            ? (res as { readonly error?: unknown }).error
            : null;
        setErrorText(
          translateError(typeof errorValue === 'string' ? errorValue : 'companion.captureFailed'),
        );
      }
    } catch {
      setErrorText(t('companion.captureFailed'));
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) readAttachmentFiles(files);
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      readAttachmentFiles(files);
      if (phase === 'listening') setPhase('composer');
    }
  };

  const handleCopyResponse = async () => {
    if (!responseText) return;
    await navigator.clipboard?.writeText?.(responseText);
    setIsCopied(true);
    window.setTimeout(() => setIsCopied(false), 1800);
  };

  const startResize = (
    mode: 'right' | 'bottom' | 'corner',
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const el = glassRef.current;
    if (!el) return;

    setIsResizing(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = el.offsetWidth;
    const startH = el.offsetHeight;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      setCustomSize((prev) => ({
        width:
          mode === 'right' || mode === 'corner'
            ? Math.min(540, Math.max(220, startW + dx))
            : prev.width,
        height:
          mode === 'bottom' || mode === 'corner'
            ? Math.min(520, Math.max(96, startH + dy))
            : prev.height,
      }));
    };

    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResetResize = () => {
    setCustomSize({ width: null, height: null });
  };

  const hasAttachments = attachments.length > 0 || Boolean(contextQuote);
  const isSpeaking = phase === 'listening' && transcript.trim().length > 0;
  const canSubmit = Boolean(prompt.trim() || attachments.length > 0 || contextQuote);

  const renderAttachmentStrip = () => {
    if (!hasAttachments) return null;
    return (
      <div className="zv-companion-att-strip" style={noDragStyle}>
        {contextQuote && (
          <div
            data-testid="companion-context-chip"
            className="zv-companion-att-text"
            onClick={() => setModalTarget({ kind: 'quote', text: contextQuote })}
            title={contextQuote}
          >
            <IconFileText size={11} className="shrink-0 opacity-65" />
            <span className="truncate">{contextQuote}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setContextQuote(null);
              }}
              aria-label={t('action.close')}
              className="zv-companion-icon-btn w-4 h-4"
            >
              <IconX size={9} />
            </button>
          </div>
        )}
        {attachments.map((att) => (
          <div
            key={att.id}
            className="zv-companion-att-img"
            data-kind={att.kind ?? 'image'}
            onClick={() => setModalTarget({ kind: 'attachment', item: att })}
            title={att.name}
          >
            {att.thumbnailDataUrl && att.kind !== 'audio' ? (
              <img src={att.thumbnailDataUrl} alt={att.name} />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-white/10">
                {att.kind === 'audio' ? <IconMicrophone size={12} /> : <IconFileText size={12} />}
              </div>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAttachments((prev) => prev.filter((a) => a.id !== att.id));
              }}
              aria-label={t('action.close')}
              className="zv-companion-att-img-x"
            >
              <IconX size={8} />
            </button>
          </div>
        ))}
      </div>
    );
  };

  const renderWaveBars = () => (
    <span className="zv-companion-wave" aria-hidden="true">
      {WAVE_WEIGHTS.map((_, idx) => (
        <span
          key={idx}
          ref={(el) => {
            waveBarRefs.current[idx] = el;
          }}
          className="zv-companion-wave-bar"
        />
      ))}
    </span>
  );

  const renderResizeHandles = () => (
    <>
      <div
        className="zv-companion-resize-right"
        style={noDragStyle}
        onPointerDown={(e) => startResize('right', e)}
      />
      <div
        className="zv-companion-resize-bottom"
        style={noDragStyle}
        onPointerDown={(e) => startResize('bottom', e)}
      />
      <div
        className="zv-companion-resize-corner"
        style={noDragStyle}
        onPointerDown={(e) => startResize('corner', e)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          handleResetResize();
        }}
      />
    </>
  );

  return (
    <div className={`zv-companion-viewport ${isLight ? 'is-light' : ''}`}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFileInputChange}
      />

      <div
        ref={glassRef}
        data-testid="companion-legacy-surface"
        data-phase={phase}
        data-has-att={hasAttachments ? 'true' : 'false'}
        data-speaking={isSpeaking ? 'true' : 'false'}
        data-action-done={actionInfo?.done ? 'true' : 'false'}
        className={`zv-companion-glass font-sans antialiased ${isDragOver ? 'is-drag-over' : ''} ${
          isResizing ? 'is-resizing' : ''
        } ${customSize.height !== null ? 'is-custom-height' : ''}`}
        style={dragStyle}
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="zv-companion-inner">
          {phase === 'listening' && (
            <div
              data-testid="companion-listening"
              className="h-[34px] px-3.5 flex items-center justify-center gap-2 zv-companion-stage-enter"
              style={noDragStyle}
              title={t('companion.stopAndSend')}
              onClick={stopListeningAndSend}
            >
              {renderWaveBars()}
              {isSpeaking ? (
                <div ref={transcriptWrapRef} className="zv-companion-transcript-wrap">
                  <span ref={transcriptSpanRef} className="text-[12px] leading-none font-normal">
                    {transcript}
                  </span>
                </div>
              ) : (
                <span className="text-[11.5px] leading-none font-medium opacity-80">
                  {t('companion.recording')}
                </span>
              )}
              <button
                type="button"
                className="zv-companion-icon-btn w-4 h-4 ml-1"
                title={t('companion.stopAndSend')}
                aria-label={t('companion.stopAndSend')}
                onClick={(e) => {
                  e.stopPropagation();
                  stopListeningAndSend();
                }}
              >
                <IconSquare size={8} />
              </button>
            </div>
          )}

          {phase === 'thinking' && (
            <div
              data-testid="companion-thinking"
              className="h-[34px] px-3.5 flex items-center justify-center gap-2 zv-companion-stage-enter"
              style={noDragStyle}
              title={t('action.cancel')}
              onClick={handleCancel}
            >
              <span className="zv-companion-thinking-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span className="text-[12px] leading-none font-medium tracking-[-0.01em] opacity-90">
                {t('companion.thinking')}
              </span>
            </div>
          )}

          {phase === 'action' && actionInfo && (
            <div
              data-testid="companion-action"
              className="h-[34px] px-3.5 flex items-center justify-center gap-2 cursor-pointer zv-companion-stage-enter"
              style={noDragStyle}
              title={t('companion.openInZavorth')}
              onClick={() => {
                void getSurfaceDesktopApi()?.companion?.openInZavorth?.();
                handleDismiss();
              }}
            >
              {actionInfo.done ? (
                <IconCheck size={12} className="text-zv-success shrink-0" />
              ) : actionInfo.kind === 'project' ? (
                <IconTerminal2 size={12} className="shrink-0 opacity-85 animate-pulse" />
              ) : (
                <IconArrowUpRight size={12} className="shrink-0 opacity-85" />
              )}
              <span className="text-[12px] leading-none font-medium tracking-[-0.01em] truncate">
                {actionInfo.label}
              </span>
            </div>
          )}

          {phase === 'composer' && (
            <>
              <div
                data-testid="companion-composer"
                className="relative px-3 pt-2.5 pb-2 flex-1 flex flex-col justify-between gap-1.5 zv-companion-stage-enter"
                style={noDragStyle}
              >
                <div className="zv-companion-drag-zone" style={dragStyle}>
                  <span className="zv-companion-drag-grip" aria-hidden="true" />
                </div>

                <button
                  type="button"
                  style={noDragStyle}
                  className="zv-companion-close-float"
                  title={t('action.close')}
                  aria-label={t('action.close')}
                  onClick={handleDismiss}
                >
                  <IconX size={11} />
                </button>

                <div className="flex flex-col gap-1.5 flex-1 min-h-0 pr-5">
                  {errorText && (
                    <div className="zv-companion-error" role="alert">
                      {errorText}
                    </div>
                  )}
                  {renderAttachmentStrip()}
                  <textarea
                    ref={textareaRef}
                    data-testid="companion-input"
                    rows={1}
                    value={prompt}
                    onChange={handleTextareaChange}
                    onKeyDown={handleTextareaKeyDown}
                    placeholder={t('companion.placeholder')}
                    className="zv-companion-textarea px-0.5 flex-1 min-h-[24px]"
                  />
                </div>

                <div className="flex items-center justify-between pt-0.5 shrink-0">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      data-testid="companion-attach-trigger"
                      className="zv-companion-icon-btn w-6 h-6"
                      title={t('companion.attachFile')}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <IconPhoto size={13} />
                    </button>
                    <button
                      type="button"
                      data-testid="companion-capture-screen"
                      className="zv-companion-icon-btn w-6 h-6"
                      title={t('companion.attachScreen')}
                      onClick={() => void handleCaptureScreen()}
                    >
                      <IconDeviceDesktop size={13} />
                    </button>
                    <button
                      type="button"
                      data-testid="companion-voice-toggle"
                      className="zv-companion-icon-btn w-6 h-6"
                      title={t('companion.voiceMode')}
                      onClick={startListening}
                    >
                      <IconMicrophone size={13} />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="companion-submit"
                      disabled={!isStreaming && !canSubmit}
                      className={`zv-companion-send-btn ${isStreaming ? 'zv-companion-stop-btn' : ''}`}
                      title={isStreaming ? t('action.cancel') : t('companion.enterReply')}
                      onClick={
                        isStreaming ? handleCancel : () => void submitText(prompt, true)
                      }
                    >
                      {isStreaming ? <IconSquare size={9} /> : <IconArrowUp size={13} />}
                    </button>
                  </div>
                </div>
              </div>
              {renderResizeHandles()}
            </>
          )}

          {phase === 'response' && (
            <>
              <div
                className="relative flex-1 min-h-0 flex flex-col zv-companion-stage-enter"
                style={noDragStyle}
              >
                <div className="zv-companion-drag-zone" style={dragStyle}>
                  <span className="zv-companion-drag-grip" aria-hidden="true" />
                </div>

                <button
                  type="button"
                  style={noDragStyle}
                  className="zv-companion-close-float"
                  title={t('action.close')}
                  aria-label={t('action.close')}
                  onClick={handleDismiss}
                >
                  <IconX size={11} />
                </button>

                {duplexVoiceActive && (
                  <div className="flex items-center justify-between px-3.5 pt-3 pb-1.5">
                    <div className="flex items-center gap-2">
                      {renderWaveBars()}
                      <span className="text-[10.5px] opacity-60">
                        {t('companion.speaking')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleMuteToggle}
                      className="zv-companion-icon-btn w-auto px-1.5 gap-1 text-[10.5px]"
                      title={isMuted ? t('companion.unmute') : t('companion.mute')}
                    >
                      {isMuted ? <IconVolumeOff size={12} /> : <IconVolume size={12} />}
                    </button>
                  </div>
                )}

                {errorText && (
                  <div className="zv-companion-error mx-3.5 mt-2.5" role="alert">
                    {errorText}
                  </div>
                )}

                {hasAttachments && (
                  <div className="px-3.5 pt-3 pb-0.5 shrink-0">{renderAttachmentStrip()}</div>
                )}

                <div
                  ref={responseBodyRef}
                  data-testid="companion-response-body"
                  className="zv-companion-response-text"
                  onScroll={(e) => {
                    const target = e.currentTarget;
                    const dist = target.scrollHeight - target.scrollTop - target.clientHeight;
                    userScrolledUpRef.current = dist > 18;
                  }}
                >
                  <CompactMarkdown text={responseText || t('companion.thinking')} />
                  {isStreaming && (
                    <span
                      className="zv-companion-stream-cursor"
                      aria-hidden="true"
                    />
                  )}
                  {isComplexCompanionResponse(responseText) &&
                    !responseText.replace(/```[\w-]*\n?([\s\S]*?)```/g, '').trim() && (
                      <p className="m-0 opacity-85">{t('companion.complexSummaryFallback')}</p>
                    )}
                </div>

                {isFollowUpOpen ? (
                  <div className="zv-companion-followup-bar shrink-0 pr-5">
                    <input
                      ref={followUpInputRef}
                      type="text"
                      className="zv-companion-followup-input"
                      value={followUpPrompt}
                      onChange={(e) => setFollowUpPrompt(e.target.value)}
                      onKeyDown={handleFollowUpKeyDown}
                      placeholder={t('companion.placeholder')}
                    />
                    <button
                      type="button"
                      disabled={!followUpPrompt.trim()}
                      className="zv-companion-send-btn w-5 h-5"
                      title={t('companion.enterReply')}
                      onClick={() => void submitText(followUpPrompt, false)}
                    >
                      <IconArrowUp size={11} />
                    </button>
                  </div>
                ) : (
                  <div className="zv-companion-response-footer shrink-0 pr-5">
                    <button
                      type="button"
                      className="bg-transparent border-0 p-0 text-inherit font-inherit cursor-pointer hover:opacity-100 transition-opacity"
                      onClick={handleDismiss}
                    >
                      {t('companion.escDismiss')}
                    </button>

                    <div className="zv-companion-footer-actions">
                      <button
                        type="button"
                        data-testid="companion-open-in-zavorth"
                        className="zv-companion-icon-btn w-5 h-5"
                        title={t('companion.openInZavorth')}
                        aria-label={t('companion.openInZavorth')}
                        onClick={() => {
                          void getSurfaceDesktopApi()?.companion?.openInZavorth?.();
                          handleDismiss();
                        }}
                      >
                        <IconExternalLink size={11} />
                      </button>
                      {isStreaming && (
                        <button
                          type="button"
                          className="zv-companion-icon-btn w-5 h-5 text-zv-danger"
                          title={t('action.cancel')}
                          onClick={handleCancel}
                        >
                          <IconSquare size={8} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="zv-companion-icon-btn w-5 h-5"
                        title={isMuted ? t('companion.unmute') : t('companion.mute')}
                        aria-label={isMuted ? t('companion.unmute') : t('companion.mute')}
                        onClick={handleMuteToggle}
                      >
                        {isMuted ? <IconVolumeOff size={11} /> : <IconVolume size={11} />}
                      </button>
                      <button
                        type="button"
                        className="zv-companion-icon-btn w-5 h-5"
                        title={t('companion.enterReply')}
                        onClick={() => {
                          setIsFollowUpOpen(true);
                          window.setTimeout(() => followUpInputRef.current?.focus(), 40);
                        }}
                      >
                        <IconCornerUpLeft size={11} />
                      </button>
                      <button
                        type="button"
                        className="zv-companion-icon-btn w-5 h-5"
                        title={t('companion.voiceMode')}
                        onClick={startListening}
                      >
                        <IconMicrophone size={11} />
                      </button>
                      <button
                        type="button"
                        className={`zv-companion-icon-btn w-5 h-5 ${isCopied ? 'text-zv-success' : ''}`}
                        title={isCopied ? t('action.copied') : t('action.copy')}
                        onClick={() => void handleCopyResponse()}
                      >
                        {isCopied ? <IconCheck size={11} /> : <IconCopy size={11} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {renderResizeHandles()}
            </>
          )}
        </div>
      </div>

      {modalTarget && (
        <div
          className="zv-companion-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalTarget(null)}
        >
          <div
            className="zv-companion-glass zv-companion-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="zv-companion-inner">
              <div className="px-4 py-2.5 flex items-center justify-between border-b border-white/10">
                <span className="text-[11.5px] font-medium truncate pr-2">
                  {modalTarget.kind === 'quote'
                    ? t('companion.title')
                    : modalTarget.item.name}
                </span>
                <button
                  type="button"
                  className="zv-companion-icon-btn"
                  title={t('action.close')}
                  onClick={() => setModalTarget(null)}
                >
                  <IconX size={12} />
                </button>
              </div>
              <div className="p-4 overflow-y-auto flex items-center justify-center">
                {modalTarget.kind === 'quote' ? (
                  <p className="text-[12.5px] leading-relaxed whitespace-pre-wrap w-full select-text m-0">
                    {modalTarget.text}
                  </p>
                ) : modalTarget.item.kind === 'audio' && modalTarget.item.dataUrl ? (
                  <audio controls src={modalTarget.item.dataUrl} className="w-full" />
                ) : modalTarget.item.thumbnailDataUrl ? (
                  <img
                    src={modalTarget.item.thumbnailDataUrl}
                    alt={modalTarget.item.name}
                    className="max-h-[60vh] w-auto rounded-xl object-contain"
                  />
                ) : (
                  <span className="text-[12px] opacity-70">{modalTarget.item.name}</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
