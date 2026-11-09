import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCopy,
  IconShare,
  IconChevronDown,
  IconChevronRight,
  IconTerminal2,
  IconPlus,
  IconWorld,
  IconFolder,
  IconDots,
  IconArrowsMaximize,
  IconCheck,
  IconLayoutColumns,
  IconExternalLink,
  IconCircle,
  IconCircleCheckFilled,
} from '@tabler/icons-react';
import { sessionsStore, activeSessionIdStore } from '@/core/session/SessionBus';

export interface ChatStreamViewProps {
  readonly onToggleBrowser?: () => void;
  readonly isBrowserOpen?: boolean;
}

export const ChatStreamView: React.FC<ChatStreamViewProps> = ({
  onToggleBrowser,
  isBrowserOpen,
}) => {
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const [isToolOpen, setIsToolOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const messages = activeSession?.messages ?? [];

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-[#161519] overflow-hidden select-none">
      {/* Window Header (Claude Desktop Exact) */}
      <header className="h-10 px-5 border-b border-[#23222a] flex items-center justify-between shrink-0 bg-[#161519]">
        {/* Title Dropdown */}
        <div className="flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity">
          <h2 className="text-[13px] font-medium text-[#f0edf5] truncate max-w-[380px]">
            {activeSession?.title ?? 'Modelos de imagem disponíveis'}
          </h2>
          <IconChevronDown size={13} className="text-[#8c8998]" />
        </div>

        {/* Action Icons Group (Claude Desktop Exact) */}
        <div className="flex items-center gap-1 text-[#8c8998]">
          <button
            className="p-1.5 rounded hover:text-[#f0edf5] hover:bg-[#201f26] transition-colors"
            title="Split View"
          >
            <IconLayoutColumns size={15} />
          </button>
          <button
            className="p-1.5 rounded hover:text-[#f0edf5] hover:bg-[#201f26] transition-colors"
            title="Terminal"
          >
            <IconTerminal2 size={15} />
          </button>
          <button
            onClick={onToggleBrowser}
            className={`p-1.5 rounded hover:text-[#f0edf5] hover:bg-[#201f26] transition-colors ${
              isBrowserOpen ? 'text-[#f0edf5] bg-[#222129]' : ''
            }`}
            title="DevPreview Browser"
          >
            <IconWorld size={15} />
          </button>
          <button
            className="p-1.5 rounded hover:text-[#f0edf5] hover:bg-[#201f26] transition-colors"
            title="Artifacts & Files"
          >
            <IconFolder size={15} />
          </button>
          <button
            className="p-1.5 rounded hover:text-[#f0edf5] hover:bg-[#201f26] transition-colors"
            title="More Options"
          >
            <IconDots size={15} />
          </button>
        </div>
      </header>

      {/* Message Stream Canvas (Claude Desktop Exact) */}
      <div className="flex-1 overflow-y-auto px-6 py-6 scrollbar-none">
        <div className="max-w-[768px] mx-auto flex flex-col gap-6">
          {/* Default User Message */}
          <div className="flex flex-col items-end gap-1.5 ml-auto max-w-[85%]">
            <div className="bg-[#25242b] border border-[#312f3a] rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed text-[#f0edf5] select-text shadow-sm">
              Please make a gif of a duck trying to fly
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#6e6b78] pr-1">
              <span>13:57</span>
              <button
                onClick={() => handleCopy('user-1', 'Please make a gif of a duck trying to fly')}
                className="p-0.5 hover:text-[#f0edf5] transition-colors"
                title="Copy"
              >
                {copiedId === 'user-1' ? (
                  <IconCheck size={11} className="text-[#22c55e]" />
                ) : (
                  <IconCopy size={11} />
                )}
              </button>
            </div>
          </div>

          {/* Assistant Stream (Directly on canvas, no heavy outer box) */}
          <div className="flex flex-col gap-3 mr-auto w-full select-text">
            {/* Tool Invocation Header (Screenshot 5 & 7 Exact) */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsToolOpen(!isToolOpen)}
                className="flex items-center gap-1 text-[12px] text-[#8c8998] hover:text-[#f0edf5] transition-colors"
              >
                <span>Loaded tools 2 times, used Higgsfield</span>
                {isToolOpen ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
              </button>
            </div>

            {/* Collapsible Tool Call Log */}
            {isToolOpen && (
              <div className="p-3 bg-[#1e1d23] border border-[#2a2933] rounded-xl text-[11.5px] font-mono text-[#a09da8] leading-relaxed select-text">
                Tool call: higgsfield_generate_image(prompt: "duck trying to fly", aspect: "1:1", mode: "animation")
              </div>
            )}

            {/* Widget from Higgsfield Generate Image (Screenshot 7 Exact) */}
            <div className="bg-[#1e1d24] border border-[#2c2b36] rounded-xl overflow-hidden shadow-md my-1">
              {/* Widget Header */}
              <div className="px-3.5 py-2.5 border-b border-[#282732] flex items-center justify-between text-[12px] text-[#8c8998] select-none bg-[#201f26]">
                <div className="flex items-center gap-2">
                  <span className="text-[#f0edf5] font-medium">Widget from Higgsfield</span>
                  <span>Generate image</span>
                </div>
                <div className="flex items-center gap-2">
                  <IconExternalLink size={13} className="hover:text-[#f0edf5] cursor-pointer" />
                  <IconArrowsMaximize size={13} className="hover:text-[#f0edf5] cursor-pointer" />
                </div>
              </div>

              {/* Widget Media Area with In Progress Pill */}
              <div className="relative h-56 bg-[#161519] flex flex-col justify-between p-3 overflow-hidden">
                {/* Status Pill */}
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#342b1a] border border-[#4d3d22] text-[#e5a93c] text-[11px] font-medium w-fit">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#e5a93c] animate-pulse" />
                  <span>In progress</span>
                </div>

                {/* Subtle Visual Canvas Placeholder */}
                <div className="self-center my-auto flex flex-col items-center gap-2 text-[#6e6b78]">
                  <span className="text-3xl">🦆</span>
                  <span className="text-[12px] font-mono text-[#8c8998]">Rendering simulation frame 24/60...</span>
                </div>

                {/* Bottom Metadata in Widget */}
                <div className="flex items-center justify-between text-[11px] text-[#6e6b78] select-none">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[#8c8998]">GPT Image 2.0</span>
                    <span>👁 1k</span>
                    <span>⤢ 1:1</span>
                  </div>
                </div>
              </div>

              {/* Caption Description Underneath Media */}
              <div className="p-3 border-t border-[#282732] text-[12px] leading-relaxed text-[#8c8998] bg-[#1e1d24]">
                Animated loop of a chubby cartoon mallard duck standing on a grassy pond bank, flapping its wings frantically and hopping, trying hard to take off but only lifting a few inches before plopping.
              </div>
            </div>

            {/* Used Higgsfield Secondary Tool Chip */}
            <div className="flex items-center gap-1 text-[12px] text-[#8c8998] hover:text-[#f0edf5] transition-colors cursor-pointer pt-0.5">
              <span>Used Higgsfield: Wait For Generation Jobs</span>
              <IconChevronRight size={13} />
            </div>

            {/* Assistant Body Text (Clean Typography, Directly on Canvas) */}
            <div className="text-[13.5px] leading-[22px] text-[#dcd9e4] flex flex-col gap-2.5 font-normal">
              <p>
                Ainda gerando o GIF do pato no Higgsfield. Já vou verificar a conclusão assim que a renderização finalizar.
              </p>

              {/* Checklist Tasks (Screenshot 5 & 7 Exact) */}
              <div className="flex flex-col gap-1.5 py-1">
                <div className="flex items-center gap-2 text-[12.5px] text-[#f0edf5]">
                  <IconCircleCheckFilled size={15} className="text-[#22c55e]" />
                  <span>Generate duck GIF on Higgsfield</span>
                </div>
                <div className="flex items-center gap-2 text-[12.5px] text-[#8c8998]">
                  <IconCircle size={15} className="text-[#6e6b78]" />
                  <span>Wait for result and share it</span>
                </div>
              </div>
            </div>

            {/* In-Progress Loading Indicator Line (Screenshot 5 Exact) */}
            <div className="flex items-center gap-2 text-[11.5px] font-mono text-[#6e6b78] pt-1">
              <span className="text-[#e5a93c] animate-pulse">•••</span>
              <span className="truncate">Loading tools 90681604-3617-47a7-af8c-4cca4ab27c02: generate image, poll_status...</span>
            </div>

            {/* Footer Row */}
            <div className="flex items-center gap-3 text-[11px] text-[#6e6b78] pt-2 select-none">
              <button
                onClick={() => handleCopy('assistant-1', 'duck response')}
                className="p-1 hover:text-[#f0edf5] rounded transition-colors"
                title="Copy response"
              >
                <IconCopy size={13} />
              </button>
              <button className="p-1 hover:text-[#f0edf5] rounded transition-colors" title="Share">
                <IconShare size={13} />
              </button>
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1e1d24] border border-[#2a2933] text-[#8c8998]">
                <span>Usage 454K tok</span>
              </div>
              <span>13:58</span>
            </div>
          </div>

          {/* Render Any User Added Dynamic Messages */}
          {messages.slice(1).map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end ml-auto max-w-[85%]' : 'mr-auto w-full'
              }`}
            >
              <div
                className={`text-[13.5px] leading-relaxed select-text ${
                  msg.role === 'user'
                    ? 'bg-[#25242b] border border-[#312f3a] rounded-2xl px-4 py-2.5 text-[#f0edf5] shadow-sm'
                    : 'text-[#dcd9e4]'
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
