import {
  type ChangeEvent,
  type CSSProperties,
  type FC,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  IconArrowUp,
  IconCheck,
  IconCode,
  IconCopy,
  IconDeviceDesktop,
  IconPhoto,
  IconPlus,
  IconSquare,
  IconVolume,
  IconVolumeOff,
  IconWaveSine,
  IconX,
} from '@tabler/icons-react';
import { useTheme, useTranslator } from '@zavorth/ui';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { CompactMarkdown } from './CompactMarkdown';
import './companion.css';

export type CompanionPhase = 'listening' | 'thinking' | 'response' | 'composer';

export interface CompanionAttachmentItem {
  readonly id: string;
  readonly name: string;
  readonly thumbnailDataUrl?: string;
  readonly byteSize?: number;
}

export interface CompanionAppProps {
  readonly initialPhase?: CompanionPhase;
  readonly onDismiss?: () => void;
  readonly onDispatchPrompt?: (prompt: string, attachmentIds: string[]) => Promise<void> | void;
  readonly onCaptureScreen?: () => Promise<CompanionAttachmentItem | null>;
}

const DRAG_STYLE = { WebkitAppRegion: 'drag' } as unknown as CSSProperties;
const NO_DRAG_STYLE = { WebkitAppRegion: 'no-drag' } as unknown as CSSProperties;

export const CompanionApp: FC<CompanionAppProps> = ({
  initialPhase = 'composer',
  onDismiss,
  onDispatchPrompt,
  onCaptureScreen,
}) => {
  const t = useTranslator();
  const [phase, setPhase] = useState<CompanionPhase>(initialPhase);
  const [prompt, setPrompt] = useState<string>('');
  const [transcript, setTranscript] = useState<string>('');
  const [responseText, setResponseText] = useState<string>('');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [duplexVoiceActive, setDuplexVoiceActive] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState<boolean>(false);
  const [attachments, setAttachments] = useState<CompanionAttachmentItem[]>([]);
  const [contextQuote, setContextQuote] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDismiss = useCallback(() => {
    if (onDismiss) {
      onDismiss();
    } else {
      void getSurfaceDesktopApi()?.companion?.dismiss?.();
    }
  }, [onDismiss]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const notifyResize = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (width > 0 && height > 0) {
        getSurfaceDesktopApi()?.companion?.resize?.({ width, height });
      }
    };

    notifyResize();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(() => notifyResize());
    observer.observe(el);
    return () => observer.disconnect();
  }, [phase, responseText, attachments, contextQuote]);

  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDismiss]);

  useEffect(() => {
    const unsubscribe = getSurfaceDesktopApi()?.companion?.onEvent?.((event: unknown) => {
      if (!event || typeof event !== 'object') return;
      const payload = event as {
        type?: string;
        token?: string;
        text?: string;
        phase?: CompanionPhase;
      };

      if (payload.type === 'token' && typeof payload.token === 'string') {
        setPhase('response');
        setIsStreaming(true);
        setResponseText((prev) => prev + payload.token);
      } else if (payload.type === 'transcript' && typeof payload.text === 'string') {
        setTranscript(payload.text);
      } else if (payload.type === 'thinking') {
        setPhase('thinking');
        setIsStreaming(true);
      } else if (payload.type === 'completed') {
        setIsStreaming(false);
        setDuplexVoiceActive(false);
      } else if (payload.type === 'duplex-speaking') {
        setDuplexVoiceActive(true);
      }
    });

    return () => {
      unsubscribe?.();
    };
  }, []);

  const handleSubmit = useCallback(async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt && attachments.length === 0) return;

    setPhase('thinking');
    setIsStreaming(true);
    setResponseText('');

    const attachmentIds = attachments.map((a) => a.id);
    try {
      if (onDispatchPrompt) {
        await onDispatchPrompt(cleanPrompt, attachmentIds);
      } else {
        await getSurfaceDesktopApi()?.companion?.dispatchPrompt?.({
          prompt: cleanPrompt,
          attachmentIds,
        });
      }
    } catch {
      setIsStreaming(false);
      setPhase('composer');
    }
  }, [prompt, attachments, onDispatchPrompt]);

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleCaptureScreen = async () => {
    setIsAttachMenuOpen(false);
    try {
      if (onCaptureScreen) {
        const item = await onCaptureScreen();
        if (item) setAttachments((prev) => [...prev, item]);
      } else {
        const res = await getSurfaceDesktopApi()?.companion?.captureScreen?.();
        if (res && typeof res === 'object' && 'ok' in res && (res as { ok: boolean }).ok) {
          const data = (res as { data?: { thumbnailDataUrl?: string; byteSize?: number } }).data;
          const newItem: CompanionAttachmentItem = {
            id: crypto.randomUUID(),
            name: t('companion.screenCaptureName'),
            thumbnailDataUrl: data?.thumbnailDataUrl,
            byteSize: data?.byteSize,
          };
          setAttachments((prev) => [...prev, newItem]);
        }
      }
    } catch {
      // Screen capture fail-safe
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const newItem: CompanionAttachmentItem = {
        id: crypto.randomUUID(),
        name: file.name,
        thumbnailDataUrl: typeof reader.result === 'string' ? reader.result : undefined,
        byteSize: file.size,
      };
      setAttachments((prev) => [...prev, newItem]);
    };
    reader.readAsDataURL(file);
    setIsAttachMenuOpen(false);
    e.target.value = '';
  };

  const handleCopyResponse = async () => {
    if (!responseText) return;
    await navigator.clipboard.writeText(responseText);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const { resolvedMode } = useTheme();
  const isLight = resolvedMode === 'light';
  const isCardExpanded = phase === 'response';

  return (
    <div
      ref={containerRef}
      data-testid="companion-legacy-surface"
      className={`companion-surface ${isLight ? 'companion-surface-light text-zinc-900' : 'text-zinc-100'} ${isCardExpanded ? 'card-hud' : 'pill-hud'} w-[680px] select-none font-sans antialiased`}
      style={DRAG_STYLE}
    >
      {phase === 'listening' && (
        <div
          className="relative px-4 py-[9px] flex items-center gap-2.5 cursor-pointer overflow-hidden"
          onClick={() => setPhase('composer')}
          style={NO_DRAG_STYLE}
        >
          <div className="flex items-center gap-[2.5px] h-3 px-0.5 shrink-0">
            <span className="w-[2px] bg-white/90 rounded-full v-bar-1" />
            <span className="w-[2px] bg-white/90 rounded-full v-bar-2" />
            <span className="w-[2px] bg-white/90 rounded-full v-bar-3" />
            <span className="w-[2px] bg-white/90 rounded-full v-bar-4" />
          </div>
          <div className="min-w-0 max-w-[420px] overflow-hidden whitespace-nowrap flex items-center transcript-mask">
            <span className="text-[12.5px] leading-none font-medium tracking-tight">
              {transcript || t('companion.listening')}
            </span>
          </div>
        </div>
      )}

      {phase === 'thinking' && (
        <div
          className="px-4 py-[9px] flex items-center justify-between"
          style={NO_DRAG_STYLE}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-[2.5px] h-3 px-0.5 shrink-0">
              <span className="w-[2px] bg-zv-success-bright rounded-full v-bar-2" />
              <span className="w-[2px] bg-zv-success-bright rounded-full v-bar-4" />
            </div>
            <span className="text-[12.5px] leading-none font-medium text-zv-success-bright">
              {t('companion.thinking')}
            </span>
          </div>
          <button
            onClick={() => {
              setIsStreaming(false);
              setPhase('composer');
            }}
            className="w-5 h-5 rounded-full bg-zinc-700 hover:bg-zinc-600 flex items-center justify-center transition-colors"
            title={t('action.cancel')}
            type="button"
          >
            <IconX size={11} className="text-zinc-200" />
          </button>
        </div>
      )}

      {isCardExpanded && (
        <div
          className="px-4 pt-3.5 pb-2.5 flex flex-col"
          style={NO_DRAG_STYLE}
        >
          {duplexVoiceActive && (
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/[0.08] select-none">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-[2.5px] h-3 px-0.5">
                  <span className="w-[2px] bg-white/80 rounded-full v-bar-1" />
                  <span className="w-[2px] bg-white/80 rounded-full v-bar-2" />
                  <span className="w-[2px] bg-white/80 rounded-full v-bar-3" />
                  <span className="w-[2px] bg-white/80 rounded-full v-bar-4" />
                </div>
                <span className="text-[12px] font-medium tracking-tight text-white/85">
                  {t('companion.title')}
                </span>
                <span className="text-[11px] text-white/40 font-normal">
                  {`· ${t('companion.speaking')}`}
                </span>
              </div>
              <button
                onClick={() => setIsMuted((prev) => !prev)}
                className="flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-white/10 transition-colors text-[11px] text-white/50 hover:text-white"
                type="button"
              >
                {isMuted ? <IconVolumeOff size={12} /> : <IconVolume size={12} />}
                <span>{isMuted ? t('companion.unmute') : t('companion.mute')}</span>
              </button>
            </div>
          )}

          <div className="text-[13px] leading-[1.62] font-normal select-text max-h-[320px] overflow-y-auto companion-custom-scroll pr-1">
            <CompactMarkdown text={responseText || t('companion.thinking')} />
          </div>

          <div className="mt-2 pt-1 flex items-center justify-between text-[10.5px] font-mono select-none opacity-65 border-t border-white/[0.06]">
            <div className="flex items-center gap-2">
              <span
                className="hover:opacity-100 cursor-pointer transition-opacity"
                onClick={handleDismiss}
              >
                {t('companion.escDismiss')}
              </span>
              <span className="opacity-40">·</span>
              <span
                className="hover:opacity-100 cursor-pointer transition-opacity"
                onClick={() => setPhase('composer')}
              >
                {t('companion.enterReply')}
              </span>
            </div>
            <button
              onClick={() => void handleCopyResponse()}
              className="hover:opacity-100 flex items-center gap-1 text-[10.5px] transition-opacity"
              title={t('action.copy')}
              type="button"
            >
              {isCopied ? <IconCheck size={12} className="text-zv-success-bright" /> : <IconCopy size={12} />}
            </button>
          </div>
        </div>
      )}

      {phase === 'composer' && (
        <div
          className="px-3.5 py-2 flex flex-col gap-1.5"
          style={NO_DRAG_STYLE}
        >
          {contextQuote && (
            <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-xs text-zinc-300">
              <div className="flex items-center gap-1.5 min-w-0">
                <IconCode size={11} className="text-zinc-400 shrink-0" />
                <span className="font-mono text-[10.5px] truncate text-zinc-300">
                  {contextQuote}
                </span>
              </div>
              <button
                onClick={() => setContextQuote(null)}
                className="shrink-0 w-3.5 h-3.5 rounded-full flex items-center justify-center text-zinc-400 hover:text-white"
                type="button"
              >
                <IconX size={9} />
              </button>
            </div>
          )}

          {attachments.length > 0 && (
            <div className="flex items-center gap-1.5 pt-0.5 overflow-x-auto">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/10 text-[10.5px] text-zinc-300"
                >
                  {att.thumbnailDataUrl ? (
                    <img
                      src={att.thumbnailDataUrl}
                      alt=""
                      className="w-4 h-4 rounded object-cover"
                    />
                  ) : (
                    <IconPhoto size={11} className="text-zinc-400" />
                  )}
                  <span className="truncate max-w-[120px]">{att.name}</span>
                  <button
                    onClick={() =>
                      setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                    }
                    className="hover:text-white ml-0.5"
                    type="button"
                  >
                    <IconX size={9} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <div className="relative shrink-0">
              <button
                onClick={() => setIsAttachMenuOpen((prev) => !prev)}
                className="w-5 h-5 rounded hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-zinc-200 transition-colors"
                title={t('companion.attachImage')}
                type="button"
              >
                <IconPlus size={11} />
              </button>

              {isAttachMenuOpen && (
                <div className="absolute bottom-8 left-0 w-36 bg-zinc-900/95 backdrop-blur-2xl border border-white/10 rounded-xl p-1 z-50 text-[11.5px] shadow-2xl">
                  <button
                    onClick={() => void handleCaptureScreen()}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-zinc-300 hover:bg-white/10 transition-colors text-left"
                    type="button"
                  >
                    <IconDeviceDesktop size={12} />
                    <span>{t('companion.attachScreen')}</span>
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-zinc-300 hover:bg-white/10 transition-colors text-left"
                    type="button"
                  >
                    <IconPhoto size={12} />
                    <span>{t('companion.attachImage')}</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={handleFileInputChange}
                  />
                </div>
              )}
            </div>

            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder={t('companion.placeholder')}
              className="flex-1 bg-transparent text-[12.5px] leading-[1.4] outline-none placeholder:text-zinc-500 font-normal min-w-0 resize-none max-h-24 companion-custom-scroll py-0.5 text-zinc-100"
              style={{ height: '22px' }}
            />

            <button
              onClick={() => setPhase('listening')}
              className="w-5 h-5 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-200 flex items-center justify-center transition-colors shrink-0"
              title={t('companion.voiceMode')}
              type="button"
            >
              <IconWaveSine size={11} />
            </button>

            <button
              onClick={isStreaming ? () => setIsStreaming(false) : () => void handleSubmit()}
              className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors shrink-0 shadow-sm ${
                isStreaming
                  ? 'btn-stop-streaming'
                  : 'bg-white text-zinc-950 hover:bg-zinc-200'
              }`}
              title={isStreaming ? t('action.cancel') : t('companion.enterReply')}
              type="button"
            >
              {isStreaming ? <IconSquare size={9} /> : <IconArrowUp size={10} />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
