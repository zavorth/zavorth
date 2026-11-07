import React, { useRef, useEffect } from 'react';
import { useConversationStore } from '../../application/state/useConversationStore';
import { PromptMissionComposer } from './PromptMissionComposer';
import { ModelConfigModal } from './ModelConfigModal';
import { ZavorthMascot } from '../mascot/ZavorthMascot';
import { IconChevronRight } from '@tabler/icons-react';
import {
  IconRetryArrow,
  IconPencilEdit,
  IconWarningCircle,
  IconSplitColumns,
  IconSidebarToggle,
} from '../components/CockpitIcons';

export interface ConversationViewportProps {
  readonly conversationStore: ReturnType<typeof useConversationStore>;
  readonly isSidebarCollapsed?: boolean;
  readonly onToggleSidebar?: () => void;
}

export const ConversationViewport: React.FC<ConversationViewportProps> = ({
  conversationStore,
  isSidebarCollapsed,
  onToggleSidebar,
}) => {
  const {
    activeSessionTitle,
    turns,
    selectedModel,
    securityClearance,
    isStreaming,
    streamingContent,
    isModelConfigModalOpen,
    submitPrompt,
    retryLastTurn,
    setSelectedModel,
    setSecurityClearance,
    openModelConfigModal,
    closeModelConfigModal,
    saveModelAccount,
  } = conversationStore;

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, streamingContent]);

  return (
    <div className="flex-1 flex flex-col h-full bg-[#0a0d14] overflow-hidden relative">
      {/* Top Session Header Bar (Matches Image 1) */}
      <header className="h-12 border-b border-white/[0.06] bg-[#0a0d14]/90 backdrop-blur-md px-4 flex items-center justify-between select-none shrink-0 z-10">
        <div className="flex items-center gap-3">
          {/* Breadcrumb Title */}
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className="text-slate-200 font-medium">Oi</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-200 font-semibold">{activeSessionTitle}</span>
            <span className="text-slate-600">···</span>
          </div>

          {/* Mode Pill Badge */}
          <div className="px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] text-slate-300 font-medium flex items-center gap-1">
            <span>Deep research</span>
          </div>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-2 text-slate-400">
          {/* Active Participants Button */}
          <button
            type="button"
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-white/[0.06] text-slate-300 hover:text-white transition-colors cursor-pointer text-xs"
          >
            <span>Pessoas</span>
            <IconChevronRight size={13} stroke={2} />
            <div className="w-4 h-4 rounded-full bg-teal-500 text-black font-bold text-[9px] flex items-center justify-center">
              G
            </div>
          </button>

          {/* Split Screen View Toggle */}
          <button
            type="button"
            className="p-1.5 rounded-lg hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            title="Dividir visualização"
          >
            <IconSplitColumns size={16} stroke={1.8} />
          </button>

          {/* Sidebar Toggle */}
          <button
            type="button"
            onClick={onToggleSidebar}
            className="p-1.5 rounded-lg hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            title="Alternar painel lateral"
          >
            <IconSidebarToggle size={16} stroke={1.8} />
          </button>
        </div>
      </header>

      {/* Main Message Stream Container */}
      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-6 custom-scrollbar">
        <div className="max-w-4xl mx-auto space-y-6">
          {turns.map((turn) => {
            const isUser = turn.role === 'user';

            if (isUser) {
              return (
                <div key={turn.id} className="flex justify-end items-start gap-2.5">
                  {/* User Message Bubble in Coral/Red (Exact Match to Image 1) */}
                  <div className="max-w-xl rounded-2xl px-4 py-2.5 bg-[#853232] text-white text-[13.5px] leading-relaxed shadow-sm font-normal">
                    {turn.content}
                  </div>

                  {/* User Avatar Circle */}
                  <div className="w-7 h-7 rounded-full bg-teal-500 text-black font-bold text-xs flex items-center justify-center shadow-sm shrink-0">
                    {turn.senderLabel ?? 'G'}
                  </div>
                </div>
              );
            }

            // Assistant Turn
            return (
              <div key={turn.id} className="flex flex-col items-start space-y-3">
                {/* Assistant Identity & Mode Chip */}
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                    <ZavorthMascot size={22} mood={turn.status === 'streaming' ? 'thinking' : 'idle'} />
                  </div>
                  {turn.modeBadge && (
                    <span className="text-[11px] text-slate-400 font-medium">
                      {turn.modeBadge}
                    </span>
                  )}
                </div>

                {/* Turn Error Banner (Matches Image 1 Red Action Bar) */}
                {turn.status === 'error' && (
                  <div className="w-full flex items-center justify-between p-3 rounded-xl bg-[#2a1313] border border-rose-500/30 text-rose-300 text-xs shadow-md">
                    <div className="flex items-center gap-2">
                      <IconWarningCircle size={16} className="text-rose-400 shrink-0" stroke={2} />
                      <span className="font-medium">
                        {turn.errorMessage ?? 'Não foi possível concluir esta resposta'}
                      </span>
                      <IconChevronRight size={13} className="text-rose-400/70" />
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          /* Edit message handler */
                        }}
                        className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 font-medium text-xs transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <IconPencilEdit size={13} />
                        <span>Editar mensagem</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void retryLastTurn()}
                        className="px-3 py-1.5 rounded-lg bg-[#d94a4a] hover:bg-[#ff5252] text-white font-medium text-xs transition-all shadow-sm cursor-pointer flex items-center gap-1.5"
                      >
                        <IconRetryArrow size={13} />
                        <span>Tentar novamente</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Account / Model Required Notice Card (Matches Image 1 Blue Card) */}
                {turn.requiresAccountConfig && (
                  <div className="w-full p-3.5 rounded-xl bg-[#111724] border border-white/[0.08] flex items-center justify-between text-xs text-slate-300 shadow-md">
                    <span className="leading-relaxed pr-4">
                      Nenhuma conta está disponível para este modelo. Adicione uma em Modelos.
                      Experimente <span className="font-mono text-emerald-400">/models</span> ou{' '}
                      <span className="font-mono text-emerald-400">/help</span>.
                    </span>

                    <button
                      type="button"
                      onClick={openModelConfigModal}
                      className="px-3.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white font-medium text-xs transition-colors shrink-0 cursor-pointer"
                    >
                      Configurar um modelo
                    </button>
                  </div>
                )}

                {/* Regular or Streaming Content */}
                {turn.content && (
                  <div className="pl-9 text-slate-200 text-[13.5px] leading-relaxed whitespace-pre-wrap">
                    {turn.content}
                  </div>
                )}
              </div>
            );
          })}

          {/* Real-time Streaming Turn */}
          {isStreaming && streamingContent && (
            <div className="flex flex-col items-start space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <ZavorthMascot size={22} mood="thinking" />
                </div>
                <span className="text-[11px] text-slate-400 font-medium">Deep research</span>
              </div>
              <div className="pl-9 text-slate-200 text-[13.5px] leading-relaxed whitespace-pre-wrap animate-pulse">
                {streamingContent}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Floating Bottom Composer */}
      <footer className="w-full shrink-0">
        <PromptMissionComposer
          selectedModel={selectedModel}
          securityClearance={securityClearance}
          isStreaming={isStreaming}
          onSubmitPrompt={submitPrompt}
          onOpenModelConfig={openModelConfigModal}
          onToggleSecurityClearance={() =>
            setSecurityClearance((prev) =>
              prev === 'Acesso total' ? 'Governed safe' : 'Acesso total',
            )
          }
        />
      </footer>

      {/* Model Configuration Modal */}
      <ModelConfigModal
        isOpen={isModelConfigModalOpen}
        onClose={closeModelConfigModal}
        selectedModel={selectedModel}
        onSelectModel={setSelectedModel}
        onSaveAccountKey={saveModelAccount}
      />
    </div>
  );
};
