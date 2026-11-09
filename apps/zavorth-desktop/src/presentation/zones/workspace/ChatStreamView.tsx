import React from 'react';
import { useStore } from '@nanostores/react';
import { IconSparkles, IconUser, IconChevronRight } from '@tabler/icons-react';
import { sessionsStore, activeSessionIdStore } from '@/core/session/SessionBus';

export const ChatStreamView: React.FC = () => {
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const messages = activeSession?.messages ?? [];

  return (
    <div className="flex-1 h-full overflow-y-auto px-6 py-4 flex flex-col gap-5">
      {messages.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center max-w-md mx-auto text-[#71717a]">
          <div className="w-10 h-10 rounded-full bg-[#27272a] flex items-center justify-center mb-3 text-[#d97706]">
            <IconSparkles size={20} />
          </div>
          <h3 className="text-sm font-semibold text-[#f4f4f5] mb-1">
            Zavorth Sovereign Workspace
          </h3>
          <p className="text-xs text-[#a1a1aa] mb-4">
            Type a prompt below or use slash commands like <code className="text-[#f4f4f5]">/plan</code>,{' '}
            <code className="text-[#f4f4f5]">/browser</code>, or <code className="text-[#f4f4f5]">/codex</code>.
          </p>
        </div>
      ) : (
        messages.map((msg) => (
          <div key={msg.id} className="flex flex-col gap-1.5 max-w-3xl">
            {/* Header: Role & Timestamp */}
            <div className="flex items-center gap-2 text-[11px] text-[#71717a]">
              {msg.role === 'user' ? (
                <>
                  <div className="w-4 h-4 rounded bg-[#3f3f46] flex items-center justify-center text-[#f4f4f5]">
                    <IconUser size={10} />
                  </div>
                  <span className="font-medium text-[#f4f4f5]">You</span>
                </>
              ) : (
                <>
                  <div className="w-4 h-4 rounded bg-[#d97706]/20 flex items-center justify-center text-[#d97706]">
                    <IconSparkles size={10} />
                  </div>
                  <span className="font-medium text-[#f4f4f5]">Zavorth</span>
                </>
              )}
              <span>•</span>
              <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>

            {/* Collapsible Thoughts if Assistant */}
            {msg.thoughts && (
              <details className="text-[11px] text-[#71717a] bg-[#1c1c1f] border border-[#27272a] rounded px-2.5 py-1.5 group">
                <summary className="cursor-pointer font-medium flex items-center gap-1 hover:text-[#a1a1aa]">
                  <IconChevronRight size={12} className="transition-transform group-open:rotate-90" />
                  <span>Reasoning & Plan</span>
                </summary>
                <div className="mt-1.5 pt-1.5 border-t border-[#27272a] text-[#a1a1aa] font-mono leading-relaxed">
                  {msg.thoughts}
                </div>
              </details>
            )}

            {/* Message Body */}
            <div className="text-xs text-[#f4f4f5] leading-relaxed pl-6 whitespace-pre-wrap">
              {msg.content}
            </div>
          </div>
        ))
      )}
    </div>
  );
};
