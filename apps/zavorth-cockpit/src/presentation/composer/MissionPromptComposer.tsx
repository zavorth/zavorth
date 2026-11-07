import React, { useState, useRef, useEffect } from 'react';
import {
  IconSend,
  IconPaperclip,
  IconMicrophone,
  IconShieldCheck,
  IconCpu,
  IconChevronDown,
  IconPlayerStop,
} from '@tabler/icons-react';
import { SOVEREIGN_MODEL_CATALOG } from '../../domain/provider/ModelDescriptor';

interface MissionPromptComposerProps {
  readonly onDispatch: (prompt: string, modelId: string) => Promise<void>;
  readonly isStreaming: boolean;
  readonly activeModelId: string;
  readonly onSelectModel: (modelId: string) => void;
  readonly onInterrupt?: () => void;
}

export const MissionPromptComposer: React.FC<MissionPromptComposerProps> = ({
  onDispatch,
  isStreaming,
  activeModelId,
  onSelectModel,
  onInterrupt,
}) => {
  const [prompt, setPrompt] = useState('');
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea height
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  }, [prompt]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleSend = async () => {
    const clean = prompt.trim();
    if (!clean || isStreaming) return;
    setPrompt('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    await onDispatch(clean, activeModelId);
  };

  const activeModel = SOVEREIGN_MODEL_CATALOG.find((m) => m.id === activeModelId) ?? SOVEREIGN_MODEL_CATALOG[0];

  return (
    <div className="w-full max-w-4xl mx-auto px-4 pb-4 select-none">
      <div className="relative rounded-2xl bg-[#0c1017]/90 border border-white/8 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur-md p-3 transition-all focus-within:border-emerald-500/40 focus-within:shadow-[0_10px_35px_rgba(16,185,129,0.12)]">
        {/* Multiline Prompt Textarea */}
        <textarea
          ref={textareaRef}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Direct the sovereign agent... (Enter to send, Shift+Enter for newline)"
          rows={1}
          disabled={isStreaming}
          className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 resize-none focus:outline-none custom-scrollbar leading-relaxed max-h-44 disabled:opacity-50"
        />

        {/* Control Dock Bottom Bar */}
        <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
          {/* Left Controls: Attachments, Model Selector, Security Badge */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Attachment Button */}
            <button
              type="button"
              title="Attach File or Context"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors"
            >
              <IconPaperclip size={16} />
            </button>

            {/* Voice Input Button */}
            <button
              type="button"
              title="Voice Input (STT)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-white/5 transition-colors"
            >
              <IconMicrophone size={16} />
            </button>

            {/* Model Selector Pill Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsModelMenuOpen((prev) => !prev)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-white/4 hover:bg-white/8 border border-white/6 text-slate-300 transition-colors"
              >
                <IconCpu size={14} className="text-emerald-400" />
                <span className="truncate max-w-[140px] sm:max-w-none">{activeModel.name}</span>
                <IconChevronDown size={12} className="text-slate-400" />
              </button>

              {isModelMenuOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-72 bg-[#0c1017] border border-white/10 rounded-xl shadow-2xl p-1.5 z-50 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Sovereign Cognitive Mesh
                  </div>
                  {SOVEREIGN_MODEL_CATALOG.map((model) => (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => {
                        onSelectModel(model.id);
                        setIsModelMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors ${
                        model.id === activeModelId
                          ? 'bg-emerald-500/15 text-emerald-300 font-medium'
                          : 'text-slate-300 hover:bg-white/5 hover:text-slate-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{model.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">{model.provider}</div>
                      </div>
                      {model.supportsReasoning && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-mono">
                          Reasoning
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Security Badge */}
            <div className="hidden sm:flex items-center gap-1 text-[11px] text-emerald-400/90 font-medium px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20">
              <IconShieldCheck size={13} />
              <span>Governed Sandbox</span>
            </div>
          </div>

          {/* Right Action: Circular Dispatch Button */}
          <div>
            {isStreaming ? (
              <button
                type="button"
                onClick={onInterrupt}
                title="Interrupt Sovereign Mission Stream"
                className="w-9 h-9 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/40 flex items-center justify-center transition-all animate-pulse"
              >
                <IconPlayerStop size={17} stroke={2.5} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!prompt.trim()}
                title="Dispatch Sovereign Instruction"
                className="w-9 h-9 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 flex items-center justify-center transition-all shadow-[0_0_15px_rgba(16,185,129,0.4)] disabled:opacity-40 disabled:pointer-events-none disabled:shadow-none"
              >
                <IconSend size={16} stroke={2.5} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
