import { useStore } from '@nanostores/react'
import {
  IconAdjustmentsHorizontal,
  IconArrowUp,
  IconCheck,
  IconCopy,
  IconFileCode,
  IconFolder,
  IconPlus,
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
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const rootFolderName = currentCwd
    ? (currentCwd.split(/[\\/]+/).filter(Boolean).pop() ?? currentCwd)
    : 'Zavorth'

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

      // Intelligent contextual agent reasoning simulation for workbench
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
      className="relative flex h-full shrink-0 min-h-0 flex-col overflow-hidden bg-[#16171b] border-l border-white/[0.06] select-none text-slate-200"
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
            const nextWidth = Math.max(280, Math.min(600, startWidth - (moveEvent.clientX - startX)))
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
        title="Arrastar para redimensionar agente"
      >
        <div className="absolute inset-y-0 left-1 w-px bg-white/[0.06] group-hover:bg-emerald-500/70 group-active:bg-emerald-500 transition-colors" />
      </div>

      {/* Agent Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.06] px-3 bg-[#141518]/90 backdrop-blur-md">
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex items-center justify-center">
            <span className="size-2 rounded-full bg-emerald-400 ring-4 ring-emerald-500/20" />
          </div>
          <span className="truncate text-xs font-semibold text-slate-100 tracking-tight">
            Agente Zavorth
          </span>
          <span className="shrink-0 px-2 py-0.5 text-[9px] font-mono tracking-wider text-slate-300 bg-white/[0.05] rounded-full border border-white/[0.08]">
            Llama 3.2 11b
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => clearSideChat()}
            className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white/[0.05] hover:text-slate-100 transition-colors cursor-pointer"
            title="Nova conversa"
          >
            <IconPlus className="size-3.5" stroke={1.5} />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white/[0.05] hover:text-slate-100 transition-colors cursor-pointer"
            title="Ocultar Agente (Ctrl+L)"
          >
            <IconX className="size-3.5" stroke={1.5} />
          </button>
        </div>
      </div>

      {/* Active Context Banner */}
      <div className="flex h-7 shrink-0 items-center gap-2 border-b border-white/[0.04] bg-[#121316] px-3 text-[10px] text-slate-400 font-mono overflow-x-auto">
        <span className="flex items-center gap-1 shrink-0 text-slate-400">
          <IconFolder className="size-3 text-amber-400/80" stroke={1.5} />
          <span>{rootFolderName}</span>
        </span>
        {activeTab && (
          <span className="flex items-center gap-1 shrink-0 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
            <IconFileCode className="size-3 text-emerald-400" stroke={1.5} />
            <span className="truncate max-w-[140px]">{activeTab.name}</span>
          </span>
        )}
      </div>

      {/* Message Stream */}
      <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-y-auto p-3 space-y-3">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-6 px-2">
            <div className="size-11 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-3 shadow-[0_0_16px_rgba(16,185,129,0.18)]">
              <IconSparkles className="size-5" stroke={1.5} />
            </div>

            <h4 className="text-xs font-semibold text-slate-100 tracking-tight">
              Como posso ajudar na sua bancada?
            </h4>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400/80 max-w-[240px]">
              Faça perguntas sobre o código, gere testes, execute comandos ou solicite diagnósticos.
            </p>

            {/* Quick Suggestion Chips */}
            <div className="mt-4 flex flex-col gap-1.5 w-full">
              <button
                type="button"
                onClick={() => handleSuggestionClick('Explicar o package.json e scripts do projeto')}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] text-[11px] text-slate-300 hover:text-white transition-all text-left cursor-pointer"
              >
                <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">Explicar o package.json e scripts</span>
              </button>

              <button
                type="button"
                onClick={() => handleSuggestionClick('Explicar a arquitetura agnóstica do Zavorth')}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] text-[11px] text-slate-300 hover:text-white transition-all text-left cursor-pointer"
              >
                <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">Explicar a arquitetura agnóstica</span>
              </button>

              <button
                type="button"
                onClick={() => handleSuggestionClick('Como rodar testes e typecheck?')}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] text-[11px] text-slate-300 hover:text-white transition-all text-left cursor-pointer"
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
                <div className="rounded-2xl rounded-br-xs bg-[#242730] border border-white/[0.08] px-3.5 py-2.5 text-xs text-slate-100 max-w-[88%] leading-relaxed shadow-xs">
                  {msg.content}
                </div>
              ) : (
                <div className="group relative flex gap-2.5 max-w-[95%]">
                  <div className="size-6 shrink-0 rounded-xl bg-gradient-to-br from-emerald-500/20 to-teal-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shadow-[0_0_10px_rgba(16,185,129,0.15)] mt-0.5">
                    <IconSparkles className="size-3.5" stroke={1.5} />
                  </div>
                  <div className="flex-1 space-y-1">
                    <div className="rounded-2xl rounded-tl-xs bg-[#1a1c22] border border-white/[0.06] px-3.5 py-2.5 text-xs text-slate-200 leading-relaxed shadow-xs">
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
                            <span className="text-emerald-400 font-medium">Copiado</span>
                          </>
                        ) : (
                          <>
                            <IconCopy className="size-3" />
                            <span>Copiar</span>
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
          <div className="flex items-center gap-2 pl-8 text-xs text-slate-400 animate-pulse">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            <span className="text-[11px] font-mono">Agente pensando...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Composer Dock */}
      <div className="shrink-0 p-2.5 bg-[#141518] border-t border-white/[0.06]">
        <div className="flex flex-col rounded-xl bg-[#1c1e24] border border-white/[0.08] focus-within:border-emerald-500/50 focus-within:ring-1 focus-within:ring-emerald-500/20 transition-all p-2.5">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={e => setSideChatDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Pergunte qualquer coisa, @ para contexto, / para ações..."
            rows={2}
            className="w-full resize-none bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none leading-relaxed"
          />

          <div className="flex items-center justify-between pt-2 border-t border-white/[0.04]">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/[0.04] text-slate-300 border border-white/[0.06]">
                @{activeTab ? activeTab.name : 'projeto'}
              </span>
            </div>

            <button
              type="button"
              disabled={!draft.trim() || isBusy}
              onClick={() => void handleSubmit()}
              className={cn(
                'size-6 rounded-full flex items-center justify-center transition-all cursor-pointer',
                draft.trim() && !isBusy
                  ? 'bg-emerald-400 text-black hover:bg-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.4)]'
                  : 'bg-white/[0.06] text-slate-500 cursor-not-allowed'
              )}
              title="Enviar prompt (Enter)"
            >
              <IconArrowUp className="size-3.5" stroke={2.5} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
