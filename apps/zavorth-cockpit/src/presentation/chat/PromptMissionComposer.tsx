import React, { useState, useRef, useEffect } from 'react';
import { ModelOption } from '../../domain/provider/ModelCatalog';
import {
  IconPlus,
  IconShield,
  IconCpu,
  IconChevronDown,
} from '@tabler/icons-react';
import { IconVoiceMic, IconSendArrow } from '../components/CockpitIcons';

export interface PromptMissionComposerProps {
  readonly selectedModel: ModelOption;
  readonly securityClearance: string;
  readonly isStreaming: boolean;
  readonly onSubmitPrompt: (prompt: string) => Promise<void>;
  readonly onOpenModelConfig: () => void;
  readonly onToggleSecurityClearance?: () => void;
}

export const PromptMissionComposer: React.FC<PromptMissionComposerProps> = ({
  selectedModel,
  securityClearance,
  isStreaming,
  onSubmitPrompt,
  onOpenModelConfig,
  onToggleSecurityClearance,
}) => {
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea height
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        180,
      )}px`;
    }
  }, [inputText]);

  const handleSubmit = async () => {
    if (!inputText.trim() || isStreaming) return;
    const textToSend = inputText.trim();
    setInputText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    await onSubmitPrompt(textToSend);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  // Microphone audio dictation
  const handleToggleDictation = () => {
    if (
      typeof window !== 'undefined' &&
      ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)
    ) {
      interface SpeechRecognitionEvent {
        resultIndex: number;
        results: {
          [index: number]: {
            [index: number]: {
              transcript: string;
            };
          };
        };
      }
      interface SpeechRecognitionInstance {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onstart: () => void;
        onresult: (event: SpeechRecognitionEvent) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      }
      type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

      const SpeechRec = (
        (window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionConstructor })
          .webkitSpeechRecognition
      );

      if (!SpeechRec) return;

      if (isRecording) {
        setIsRecording(false);
        return;
      }

      try {
        const recognition = new SpeechRec();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'pt-BR';

        recognition.onstart = () => setIsRecording(true);
        recognition.onresult = (event: SpeechRecognitionEvent) => {
          const transcript = event.results[0]?.[0]?.transcript;
          if (transcript) {
            setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
        };
        recognition.onerror = () => setIsRecording(false);
        recognition.onend = () => setIsRecording(false);
        recognition.start();
      } catch {
        setIsRecording(false);
      }
    } else {
      setIsRecording(!isRecording);
      setTimeout(() => setIsRecording(false), 2000);
    }
  };

  const hasContent = inputText.trim().length > 0;

  return (
    <div className="w-full max-w-4xl mx-auto px-4 pb-4 select-none">
      <div className="relative rounded-2xl border border-white/[0.08] bg-[#12161f]/95 backdrop-blur-md p-3 shadow-2xl transition-all focus-within:border-white/[0.16] focus-within:ring-1 focus-within:ring-white/[0.06]">
        {/* Main Composer Textarea */}
        <textarea
          ref={textareaRef}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Mensagem para Assistant"
          rows={1}
          className="w-full bg-transparent resize-none text-slate-100 placeholder-slate-500 text-[13.5px] leading-relaxed outline-none border-none py-1 px-1 custom-scrollbar"
        />

        {/* Bottom Action Controls Bar */}
        <div className="flex items-center justify-between pt-2 mt-1 border-t border-white/[0.04]">
          {/* Left Controls: Attachments & Security Badge */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="p-1 rounded-lg hover:bg-white/[0.06] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title="Adicionar anexo ou contexto (+)"
            >
              <IconPlus size={16} stroke={2} />
            </button>

            {/* Security Clearance Badge (Matches Red Shield from Image 1) */}
            <button
              type="button"
              onClick={onToggleSecurityClearance}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#d94a4a]/12 border border-[#d94a4a]/25 text-[#f87171] hover:bg-[#d94a4a]/20 transition-all cursor-pointer text-[11px] font-medium"
              title="Nível de Acesso e Governança"
            >
              <IconShield size={12} stroke={2.2} />
              <span>{securityClearance}</span>
            </button>
          </div>

          {/* Right Controls: Model Selector, Mic, Send Button */}
          <div className="flex items-center gap-2">
            {/* Model Selector Dropdown Button */}
            <button
              type="button"
              onClick={onOpenModelConfig}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-white/[0.06] text-slate-300 hover:text-white transition-all cursor-pointer text-[12px] font-medium"
              title="Trocar modelo / Configurações"
            >
              <IconCpu size={14} className="text-slate-400" stroke={1.7} />
              <span className="truncate max-w-[180px]">{selectedModel.displayName}</span>
              <IconChevronDown size={13} className="text-slate-500" stroke={2} />
            </button>

            {/* Audio Dictation (Microphone) */}
            <button
              type="button"
              onClick={handleToggleDictation}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                isRecording
                  ? 'bg-rose-500/20 text-rose-400 animate-pulse ring-1 ring-rose-500/50'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]'
              }`}
              title="Ditado por voz"
            >
              <IconVoiceMic size={16} stroke={1.8} />
            </button>

            {/* Submit / Stop Action Circle Button */}
            {isStreaming ? (
              <button
                type="button"
                className="w-7 h-7 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center transition-all cursor-pointer shadow-md"
                title="Interromper geração"
              >
                <div className="w-2.5 h-2.5 bg-white rounded-xs" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={!hasContent}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                  hasContent
                    ? 'bg-white text-black hover:bg-slate-200 cursor-pointer shadow-sm active:scale-95'
                    : 'bg-white/[0.08] text-slate-500 cursor-not-allowed'
                }`}
                title="Enviar mensagem (Enter)"
              >
                <IconSendArrow size={14} stroke={2.5} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
