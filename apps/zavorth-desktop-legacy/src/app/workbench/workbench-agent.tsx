import { useStore } from '@nanostores/react'
import {
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDots,
  IconPlus,
  IconSearch,
  IconSparkles,
  IconX
} from '@tabler/icons-react'
import {
  type FC,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'

import { cn } from '@/lib/utils'
import {
  $sideChatBusy,
  $sideChatDraft,
  $sideChatMessages,
  addSideChatMessage,
  clearSideChat,
  setSideChatBusy,
  setSideChatDraft
} from '@/store/side-chat'
import { FormattedAgentContent } from './agent/FormattedAgentContent'
import type { WorkbenchTab } from './types'

interface WorkbenchAgentPaneProps {
  activeTab: WorkbenchTab | null
  currentCwd: string
  onClose: () => void
  onWidthChange: (width: number) => void
  width: number
}

const AVAILABLE_MODELS = [
  'Gemini 2.5 Pro High',
  'Claude 3.7 Sonnet High',
  'Llama 3.3 70B Fast',
  'DeepSeek R1 Distill'
]

export const WorkbenchAgentPane: FC<WorkbenchAgentPaneProps> = ({
  activeTab,
  currentCwd,
  onClose,
  onWidthChange,
  width
}) => {
  const messages = useStore($sideChatMessages)
  const draft = useStore($sideChatDraft)
  const isBusy = useStore($sideChatBusy)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [selectedModel, setSelectedModel] = useState('Gemini 2.5 Pro High')
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const rootFolderName = currentCwd
    ? (currentCwd.split(/[\\/]+/).filter(Boolean).pop() ?? currentCwd)
    : 'DEV WORKSPACE'

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto' })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages, isBusy, scrollToBottom])

  const handleCopy = useCallback((text: string, id: string) => {
    void navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }, [])

  const handleSubmit = useCallback(
    async (e?: FormEvent) => {
      e?.preventDefault()
      const query = draft.trim()
      if (!query || isBusy) return

      setSideChatDraft('')
      addSideChatMessage('user', query)
      setSideChatBusy(true)

      // Contextual agent reasoning simulation for workbench
      setTimeout(() => {
        let response = ''
        const lower = query.toLowerCase()

        if (lower.includes('package') || lower.includes('depend') || lower.includes('script')) {
          response =
            'Analisei a configuração do **package.json** no workspace **' +
            rootFolderName +
            '**:\n\n' +
            '- **Orquestrador Monorepo**: Turbo v2 gerenciando as aplicações (`apps/*`) e bibliotecas compartilhadas (`packages/*`).\n' +
            '- **Frameworks Reativos**: React 19, Tailwind CSS v4, Lucide e Nanostores devidamente integrados.\n' +
            '- **Scripts de Execução**: `turbo run dev`, `turbo run build`, `turbo run test`, `turbo run typecheck`.\n\n' +
            'Todos os módulos seguem a arquitetura agnóstica sem acoplamento a bibliotecas proprietárias.'
        } else if (lower.includes('explicar') || lower.includes('arquitetura')) {
          response =
            '**Arquitetura do Zavorth Sovereign Engine**:\n\n' +
            '1. **Núcleo Agnóstico**: Desacoplamento estrito de provedores proprietários. Adaptadores modulares para modelos de linguagem, áudio e ferramentas.\n' +
            '2. **Bancada IDE Soberana**: Árvore de arquivos reativa, editor CodeMirror com suporte a diffs e terminal integrado Windows PowerShell.\n' +
            '3. **Segurança e Isolamento**: Todas as operações de I/O e chamadas de ferramentas passam pelo portão de aprovação do usuário.'
        } else if (lower.includes('teste') || lower.includes('typecheck') || lower.includes('lint')) {
          response =
            'Para executar a verificação completa no terminal integrado:\n\n' +
            '```bash\n' +
            'npm run typecheck\n' +
            'npm run lint\n' +
            'turbo run test\n' +
            '```\n\n' +
            'Você pode rodar esses comandos diretamente no terminal abaixo.'
        } else {
          response =
            'Entendido! Analisando o contexto do arquivo `' +
            (activeTab?.name || 'projeto') +
            '`.\n\n' +
            'Posso ajudar você a refatorar este componente, adicionar testes automatizados ou verificar conformidade de tipagem estrita.'
        }

        addSideChatMessage('assistant', response)
        setSideChatBusy(false)
      }, 600)
    },
    [draft, isBusy, rootFolderName, activeTab]
  )

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSubmit()
    }
  }

  const handleSuggestionClick = (promptText: string) => {
    setSideChatDraft(promptText)
    textareaRef.current?.focus()
  }

  return (
    <div
      style={{ width: `${width}px` }}
      className="relative flex h-full shrink-0 min-h-0 flex-col overflow-hidden bg-[#121215] border-l border-white/[0.04] select-none text-slate-300 font-sans"
    >
      {/* Left Resize Drag Sash */}
      <div
        role="separator"
        aria-orientation="vertical"
        tabIndex={0}
        onMouseDown={e => {
          e.preventDefault()
          const startX = e.clientX
          const startWidth = width
          document.body.style.cursor = 'col-resize'
          document.body.style.userSelect = 'none'

          const onMouseMove = (moveEvent: globalThis.MouseEvent) => {
            const nextWidth = Math.max(280, Math.min(650, startWidth - (moveEvent.clientX - startX)))
            onWidthChange(nextWidth)
          }

          const onMouseUp = () => {
            document.body.style.cursor = ''
            document.body.style.userSelect = ''
            window.removeEventListener('mousemove', onMouseMove)
            window.removeEventListener('mouseup', onMouseUp)
          }

          window.addEventListener('mousemove', onMouseMove)
          window.addEventListener('mouseup', onMouseUp)
        }}
        className="group absolute -left-1 inset-y-0 w-2 cursor-col-resize z-20"
        title="Drag to resize agent panel"
      >
        <div className="absolute inset-y-0 left-1 w-px bg-white/[0.04] group-hover:bg-emerald-500/70 group-active:bg-emerald-500 transition-colors" />
      </div>

      {/* 1. Workbench Agent Header */}
      <div className="flex h-9 shrink-0 items-center justify-between px-3 border-b border-white/[0.04] bg-[#121215]">
        <button
          type="button"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <span className="truncate max-w-[180px]">{rootFolderName}</span>
          <IconChevronDown className="size-3.5 text-slate-400" stroke={2} />
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white/[0.06] hover:text-slate-100 transition-colors cursor-pointer"
            title="Search conversation"
          >
            <IconSearch className="size-3.5" stroke={1.75} />
          </button>

          <button
            type="button"
            onClick={() => clearSideChat()}
            className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white/[0.06] hover:text-slate-100 transition-colors cursor-pointer"
            title="New Chat Session"
          >
            <IconPlus className="size-3.5" stroke={2} />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white/[0.06] hover:text-slate-100 transition-colors cursor-pointer"
            title="Close Agent Pane (Ctrl+L)"
          >
            <IconX className="size-3.5" stroke={2} />
          </button>
        </div>
      </div>

      {/* 2. Message Stream */}
      <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-6 px-2">
            <div className="size-10 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-emerald-400 mb-3 shadow-xs">
              <IconSparkles className="size-5" stroke={1.5} />
            </div>

            <h4 className="text-xs font-semibold text-slate-200 tracking-tight">
              Zavorth Copilot Agent
            </h4>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400 max-w-[240px]">
              Context-aware assistant grounded in your workspace files and terminal environment.
            </p>

            {/* Quick Suggestion Chips */}
            <div className="mt-5 flex flex-col gap-1.5 w-full">
              <button
                type="button"
                onClick={() => handleSuggestionClick('Explicar o package.json e scripts do projeto')}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] text-[11px] text-slate-300 hover:text-white transition-all text-left cursor-pointer"
              >
                <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">Explicar o package.json e scripts</span>
              </button>

              <button
                type="button"
                onClick={() => handleSuggestionClick('Explicar a arquitetura agnóstica do Zavorth')}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] text-[11px] text-slate-300 hover:text-white transition-all text-left cursor-pointer"
              >
                <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">Explicar arquitetura do projeto</span>
              </button>

              <button
                type="button"
                onClick={() => handleSuggestionClick('Como rodar testes e typecheck?')}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] text-[11px] text-slate-300 hover:text-white transition-all text-left cursor-pointer"
              >
                <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">Como rodar testes e typecheck?</span>
              </button>
            </div>
          </div>
        ) : (
          messages.map(msg => (
            <div
              key={msg.id}
              className={cn(
                'flex flex-col',
                msg.role === 'user' ? 'items-end' : 'items-start'
              )}
            >
              {msg.role === 'user' ? (
                <div className="rounded-xl bg-[#202024] border border-white/[0.06] px-3.5 py-2.5 text-xs text-slate-100 max-w-[90%] leading-relaxed shadow-xs">
                  {msg.content}
                </div>
              ) : (
                <div className="group relative flex gap-2.5 max-w-[96%]">
                  <div className="flex-1 space-y-1">
                    <div className="rounded-xl bg-[#161619] border border-white/[0.04] px-4 py-3 text-xs text-slate-200 leading-relaxed shadow-xs">
                      <FormattedAgentContent content={msg.content} />
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity pl-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.content, msg.id)}
                        className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-200 py-0.5 px-1.5 rounded hover:bg-white/[0.05] cursor-pointer transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <IconCheck className="size-3 text-emerald-400" />
                            <span className="text-emerald-400 font-medium">Copied</span>
                          </>
                        ) : (
                          <>
                            <IconCopy className="size-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))
        )}

        {isBusy && (
          <div className="flex items-center gap-2 pl-2 text-xs text-slate-400 animate-pulse">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            <span className="text-[11px] font-mono">Agent reasoning...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 3. Composer Container */}
      <div className="shrink-0 p-3 bg-[#121215] border-t border-white/[0.04]">
        <div className="relative flex flex-col rounded-2xl bg-[#18181b] border border-white/[0.08] focus-within:border-white/[0.18] shadow-lg transition-all p-3">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={e => setSideChatDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask anything, @ to mention, / for actions"
            rows={2}
            className="w-full resize-none bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none leading-relaxed"
          />

          {/* Bottom Toolbar row inside composer */}
          <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-white/[0.04]">
            <div className="flex items-center gap-2">
              {/* + Attach Context Button */}
              <button
                type="button"
                className="flex size-6 items-center justify-center rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors cursor-pointer"
                title="Add context file"
              >
                <IconPlus className="size-3.5" stroke={2} />
              </button>

              {/* Model Picker Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsModelDropdownOpen(prev => !prev)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <span>{selectedModel}</span>
                  <IconChevronDown className="size-3 text-slate-400" stroke={2} />
                </button>

                {isModelDropdownOpen && (
                  <div className="absolute bottom-8 left-0 z-50 w-48 rounded-xl border border-white/[0.08] bg-[#1a1a1e] p-1 shadow-xl">
                    {AVAILABLE_MODELS.map(m => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setSelectedModel(m)
                          setIsModelDropdownOpen(false)
                        }}
                        className={cn(
                          'flex w-full items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
                          selectedModel === m
                            ? 'bg-white/[0.08] text-white font-medium'
                            : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                        )}
                      >
                        <span>{m}</span>
                        {selectedModel === m && <IconCheck className="size-3 text-emerald-400" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Local Checkout Status Pill */}
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400">
                <span>Local Checkout</span>
                <IconChevronDown className="size-2.5 text-slate-500" stroke={2} />
              </span>
            </div>

            {/* Circular Send Button → */}
            <button
              type="button"
              disabled={!draft.trim() || isBusy}
              onClick={() => void handleSubmit()}
              className={cn(
                'size-7 rounded-full flex items-center justify-center transition-all cursor-pointer',
                draft.trim() && !isBusy
                  ? 'bg-white text-black hover:bg-slate-200 shadow-md'
                  : 'bg-white/[0.06] text-slate-500 cursor-not-allowed'
              )}
              title="Send Message"
            >
              <IconArrowUp className="size-3.5 rotate-90" stroke={2.5} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
