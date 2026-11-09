import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCopy,
  IconShare,
  IconChevronDown,
  IconTerminal2,
  IconWorld,
  IconFolder,
  IconDots,
  IconCheck,
  IconLayoutColumns,
} from '@tabler/icons-react';
import { sessionsStore, activeSessionIdStore } from '@/core/session/SessionBus';
import { CollapsibleToolChip } from './CollapsibleToolChip';
import { McpToolWidget } from './McpToolWidget';
import { TaskExecutionTracker, TaskItem } from './TaskExecutionTracker';
import { ToolLoadingIndicator } from './ToolLoadingIndicator';
import { SideChatHoverBar } from './SideChatHoverBar';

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
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const messages = activeSession?.messages ?? [];

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const duckTasks: TaskItem[] = [
    { id: 'task-1', label: 'Generate duck GIF on Higgsfield', status: 'completed' },
    { id: 'task-2', label: 'Wait for result and share it', status: 'in_progress' },
  ];

  return (
    <div className="flex-1 h-full flex flex-col bg-[#161519] overflow-hidden select-none">
      {/* Window Header (Claude Desktop Exact) */}
      <header className="h-10 px-5 border-b border-[#23222a] flex items-center justify-between shrink-0 bg-[#161519]">
        {/* Title Dropdown */}
        <div className="flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity">
          <h2 className="text-[13px] font-medium text-[#f0edf5] truncate max-w-[380px]">
            {activeSession?.title ?? 'Modelos de imagem disponíveis'}
          </h2>
          <IconChevronDown size={13} className="text-[#8e8b9a]" />
        </div>

        {/* Action Icons Group (Claude Desktop Exact) */}
        <div className="flex items-center gap-1 text-[#8e8b9a]">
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
      <div id="chat-messages-container" className="flex-1 overflow-y-auto px-6 py-6 scrollbar-none">
        <div className="max-w-[768px] mx-auto flex flex-col gap-8">
          
          {/* ============================================================== */}
          {/* TURN 1: Models Catalog Query (Screenshot 3 Parity) */}
          {/* ============================================================== */}
          <div className="flex flex-col gap-4">
            {/* User Message 1 */}
            <div className="flex flex-col items-end gap-1.5 ml-auto max-w-[85%]">
              <div className="bg-[#24232a] border border-[#2e2d38] rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed text-[#f0edf5] select-text shadow-sm">
                Quais são os modelos de imagem que eu tenho disponível no higgsfield?
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[#6e6b78] pr-1">
                <span>13:57</span>
                <button
                  onClick={() => handleCopy('user-turn1', 'Quais são os modelos de imagem que eu tenho disponível no higgsfield?')}
                  className="p-0.5 hover:text-[#f0edf5] transition-colors"
                  title="Copy"
                >
                  {copiedId === 'user-turn1' ? (
                    <IconCheck size={11} className="text-[#4ade80]" />
                  ) : (
                    <IconCopy size={11} />
                  )}
                </button>
              </div>
            </div>

            {/* Assistant Response 1 (Directly on Canvas) */}
            <div className="flex flex-col gap-2.5 mr-auto w-full select-text group relative">
              {/* Tool Execution Chip */}
              <CollapsibleToolChip
                label="Loaded tools, used Higgsfield"
                toolName="higgsfield_list_models"
                params={{ filter: 'available_models', account: 'programeai' }}
                latencyMs={298}
              />

              {/* Floating Contextual Hover Bar (Screenshot 3 Exact) */}
              <SideChatHoverBar />

              {/* Response Body Typography */}
              <div className="text-[13.5px] leading-[23px] text-[#dedbe8] flex flex-col gap-3 font-normal">
                <p>
                  Sua conta no Higgsfield tem estes modelos de imagem, agrupados por uso:
                </p>

                <ul className="flex flex-col gap-2 pl-1">
                  <li>
                    <strong className="text-[#f0edf5] font-semibold">GPT Image 2.6 (OpenAI):</strong> o padrão da plataforma. Lida bem com texto na imagem e gera até 4K. Também exporta GIF e SVG. Existe ainda a variante 2.6 Flare.
                  </li>
                  <li>
                    <strong className="text-[#f0edf5] font-semibold">OpenAI Hazel:</strong> o mais forte da OpenAI para editar e escrever texto em imagens (logos, infográficos).
                  </li>
                  <li>
                    <strong className="text-[#f0edf5] font-semibold">Nano Banana 2.1, 2, 2 Lite, Pro e Nano Banana (Google):</strong> o Pro é o de melhor qualidade, bom para diagramas e texto. O 2.1 aceita vídeo como referência.
                  </li>
                  <li>
                    <strong className="text-[#f0edf5] font-semibold">Seedream 5.0 Pro, 5.0 Flash, 5.0 Lite e 4.5 (ByteDance):</strong> edição a partir de instruções. O 4.5 chega a cerca de 8K no modo &apos;high&apos;.
                  </li>
                  <li>
                    <strong className="text-[#f0edf5] font-semibold">FLUX 3 Image</strong> (até 10 imagens de referência), <strong className="text-[#f0edf5] font-semibold">FLUX.2</strong> (pro, flex e max) e <strong className="text-[#f0edf5] font-semibold">Flux Kontext</strong> (edição e transferência de estilo).
                  </li>
                  <li>
                    <strong className="text-[#f0edf5] font-semibold">Grok Image 2.0 e Grok Image (xAI):</strong> estilo expressivo, de alto contraste.
                  </li>
                  <li>
                    <strong className="text-[#f0edf5] font-semibold">Ideogram 4.5:</strong> forte em tipografia.
                  </li>
                </ul>

                {/* Sub-sections */}
                <div className="pt-2 flex flex-col gap-1.5">
                  <h4 className="text-[13px] font-semibold text-[#f0edf5]">Vetor, logos e marca</h4>
                  <ul className="flex flex-col gap-1 pl-1">
                    <li>• <strong className="text-[#f0edf5]">Ideogram Vector:</strong> gera SVG ou vetoriza uma imagem existente.</li>
                    <li>• <strong className="text-[#f0edf5]">Recraft V4.1:</strong> standard, vector, utility e utility_vector.</li>
                  </ul>
                </div>
              </div>

              {/* Turn 1 Footer */}
              <div className="flex items-center gap-3 text-[11px] text-[#6e6b78] pt-2 select-none">
                <button
                  onClick={() => handleCopy('assistant-turn1', 'Models list response')}
                  className="p-1 hover:text-[#f0edf5] rounded transition-colors"
                  title="Copy response"
                >
                  <IconCopy size={13} />
                </button>
                <button className="p-1 hover:text-[#f0edf5] rounded transition-colors" title="Share">
                  <IconShare size={13} />
                </button>
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1e1d24] border border-[#2a2933] text-[#8e8b9a]">
                  <span>Usage 454K tok</span>
                </div>
                <span>13:57</span>
              </div>
            </div>
          </div>

          {/* ============================================================== */}
          {/* TURN 2: Generative Duck GIF MCP Workflow (Screenshots 5 & 7) */}
          {/* ============================================================== */}
          <div className="flex flex-col gap-4 border-t border-[#23222a] pt-6">
            {/* User Message 2 */}
            <div className="flex flex-col items-end gap-1.5 ml-auto max-w-[85%]">
              <div className="bg-[#24232a] border border-[#2e2d38] rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed text-[#f0edf5] select-text shadow-sm">
                Please make a gif of a duck trying fly
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[#6e6b78] pr-1">
                <span>13:58</span>
                <button
                  onClick={() => handleCopy('user-turn2', 'Please make a gif of a duck trying fly')}
                  className="p-0.5 hover:text-[#f0edf5] transition-colors"
                  title="Copy"
                >
                  {copiedId === 'user-turn2' ? (
                    <IconCheck size={11} className="text-[#4ade80]" />
                  ) : (
                    <IconCopy size={11} />
                  )}
                </button>
              </div>
            </div>

            {/* Assistant Response 2 with Authentic MCP Widget & Task Tracker */}
            <div className="flex flex-col gap-2.5 mr-auto w-full select-text">
              {/* Primary Tool Invocation Chip */}
              <CollapsibleToolChip
                label="Loaded tools 2 times, used Higgsfield"
                toolName="higgsfield_generate_image"
                params={{
                  prompt: 'Animated loop of a chubby cartoon mallard duck standing on a grassy pond bank, flapping its wings frantically...',
                  model: 'GPT Image 2.0',
                  aspect_ratio: '1:1',
                  frames: 60,
                  fps: 24,
                }}
                latencyMs={512}
              />

              {/* Authentic MCP Interactive Widget (Screenshot 7 Parity) */}
              <McpToolWidget
                serverName="Higgsfield"
                toolName="Generate image"
                promptDescription="Animated loop of a chubby cartoon mallard duck standing on a grassy pond bank, flapping its wings frantically and hopping, trying hard to take off but only lifting a few inches before plopping."
                modelName="GPT Image 2.0"
                initialStatus="in_progress"
              />

              {/* Secondary Follow-up Tool Chip */}
              <CollapsibleToolChip
                label="Used Higgsfield: Wait For Generation Jobs"
                toolName="higgsfield_poll_job"
                params={{ job_id: 'hg-90681604-3617-47a7-af8c', timeout_seconds: 60 }}
                latencyMs={120}
              />

              {/* Assistant Conversational Text */}
              <div className="text-[13.5px] leading-[22px] text-[#dedbe8] font-normal pt-0.5">
                Ainda gerando o GIF do pato no Higgsfield. Já vou ver de novo.
              </div>

              {/* Task Progress Execution Tracker (Screenshot 5 & 7 Parity) */}
              <TaskExecutionTracker tasks={duckTasks} />

              {/* Streaming Tool Loading Indicator (Screenshot 5 Parity) */}
              <ToolLoadingIndicator
                toolId="90681604-3617-47a7-af8c-4cca4ab27c02"
                toolAction="generate image, 90681604-3617-47a7..."
              />

              {/* Turn 2 Footer */}
              <div className="flex items-center gap-3 text-[11px] text-[#6e6b78] pt-2 select-none">
                <button
                  onClick={() => handleCopy('assistant-turn2', 'Duck GIF MCP generation workflow')}
                  className="p-1 hover:text-[#f0edf5] rounded transition-colors"
                  title="Copy response"
                >
                  <IconCopy size={13} />
                </button>
                <button className="p-1 hover:text-[#f0edf5] rounded transition-colors" title="Share">
                  <IconShare size={13} />
                </button>
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1e1d24] border border-[#2a2933] text-[#8e8b9a]">
                  <span>Usage 454K tok</span>
                </div>
                <span>13:58</span>
              </div>
            </div>
          </div>

          {/* User Dynamic Injected Messages */}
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
                    ? 'bg-[#24232a] border border-[#2e2d38] rounded-2xl px-4 py-2.5 text-[#f0edf5] shadow-sm'
                    : 'text-[#dedbe8]'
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
