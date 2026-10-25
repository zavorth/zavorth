import { useStore } from '@nanostores/react'
import { type FC, type FormEvent, type KeyboardEvent, useRef, useState } from 'react'

import { CornerDownLeft, GitFork, Info, Loader2, Send, Trash2, X } from '@/lib/icons'
import { cn } from '@/lib/utils'
import {
  $frozenContextSummary,
  $isSideChatOpen,
  $sideChatBusy,
  $sideChatDraft,
  $sideChatMessages,
  addSideChatMessage,
  clearSideChat,
  closeSideChat,
  insertConclusionIntoMainChat,
  setSideChatBusy,
  setSideChatDraft
} from '@/store/side-chat'

export interface SideChatDrawerProps {
  className?: string
  onSendIsolatedQuery?: (query: string) => Promise<string | void> | string | void
}

export const SideChatDrawer: FC<SideChatDrawerProps> = ({
  className,
  onSendIsolatedQuery
}) => {
  const isOpen = useStore($isSideChatOpen)
  const messages = useStore($sideChatMessages)
  const draft = useStore($sideChatDraft)
  const isBusy = useStore($sideChatBusy)
  const frozenContext = useStore($frozenContextSummary)
  const [insertSuccessId, setInsertSuccessId] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault()
    const query = draft.trim()
    if (!query || isBusy) return

    setSideChatDraft('')
    addSideChatMessage('user', query)
    setSideChatBusy(true)

    try {
      if (onSendIsolatedQuery) {
        const result = await onSendIsolatedQuery(query)
        if (result) {
          addSideChatMessage('assistant', result)
        }
      } else {
        // Fallback isolated simulation response
        setTimeout(() => {
          addSideChatMessage(
            'assistant',
            `Analysis completed in isolated scope for: "${query}". You can inspect this conclusion and insert it into the main conversation without token overhead.`
          )
          setSideChatBusy(false)
        }, 500)
        return
      }
    } catch (err) {
      addSideChatMessage('assistant', `Execution failed: ${(err as Error).message}`)
    } finally {
      setSideChatBusy(false)
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSubmit()
    }
  }

  const handleInsert = (content: string, messageId: string) => {
    insertConclusionIntoMainChat(content)
    setInsertSuccessId(messageId)
    setTimeout(() => {
      setInsertSuccessId(null)
    }, 2000)
  }

  return (
    <aside
      aria-hidden={!isOpen}
      aria-label="Side chat sliding drawer"
      className={cn(
        'fixed sm:absolute right-0 top-0 bottom-0 z-40 w-full sm:max-w-[420px] bg-[#131418] border-l border-white/10 shadow-2xl flex flex-col transition-transform duration-300 ease-in-out',
        isOpen ? 'translate-x-0 pointer-events-auto' : 'translate-x-full pointer-events-none',
        className
      )}
      data-slot="side-chat-drawer"
    >
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 border-b border-white/5 bg-[#16181d]/50 backdrop-blur-sm">
        <div className="flex items-center gap-2 min-w-0">
          <GitFork aria-hidden="true" className="size-4 text-emerald-400 shrink-0" />
          <h2 className="truncate text-[0.8125rem] font-semibold text-foreground">Side Chat</h2>
          <span className="shrink-0 font-mono text-[0.625rem] px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
            Fork-on-read
          </span>
        </div>

        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              aria-label="Clear side chat"
              className="p-1 rounded text-muted-foreground/60 hover:text-foreground transition-colors"
              onClick={clearSideChat}
              title="Clear side chat"
              type="button"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}

          <button
            aria-label="Close side chat"
            className="p-1 rounded text-muted-foreground/60 hover:text-foreground transition-colors"
            onClick={closeSideChat}
            type="button"
          >
            <X className="size-4" />
          </button>
        </div>
      </header>

      {/* Frozen Context Pill */}
      {frozenContext && (
        <div className="mx-3 mt-3 px-3 py-2 rounded-lg border border-white/5 bg-white/[0.02] flex items-start gap-2 text-[0.6875rem] text-muted-foreground/80">
          <Info aria-hidden="true" className="size-3.5 text-muted-foreground/50 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <span className="font-medium text-foreground/80">Parent history frozen</span>
            <span className="block text-muted-foreground/60 truncate">
              {frozenContext.messageCount} messages inherited · Zero token pollution on main thread
            </span>
          </div>
        </div>
      )}

      {/* Messages Stream */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8">
            <div className="size-8 rounded-full border border-white/10 bg-white/5 flex items-center justify-center mb-2.5">
              <GitFork aria-hidden="true" className="size-4 text-muted-foreground/60" />
            </div>
            <p className="text-[0.8125rem] font-medium text-foreground/80 mb-1">Isolated Fork-on-read</p>
            <p className="text-[0.6875rem] text-muted-foreground/50 max-w-[260px] leading-relaxed">
              Test ideas, ask parallel questions or draft code. Insert the final solution back into the main chat with 1 click.
            </p>
          </div>
        ) : (
          messages.map(msg => (
            <div
              className={cn(
                'group/msg relative flex flex-col gap-1.5',
                msg.role === 'user' ? 'items-end' : 'items-start'
              )}
              key={msg.id}
            >
              <div
                className={cn(
                  'relative rounded-xl text-[0.75rem] leading-relaxed max-w-[90%]',
                  msg.role === 'user'
                    ? 'bg-white/10 text-foreground px-3 py-2'
                    : 'bg-[#181a20] border border-white/5 text-foreground/90 p-3 shadow-sm pr-8'
                )}
              >
                <div className="whitespace-pre-wrap break-words">{msg.content}</div>

                {msg.role === 'assistant' && (
                  <div className="absolute right-1.5 top-1.5 opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
                    <button
                      aria-label="Insert into Main Chat"
                      className={cn(
                        'flex items-center gap-1 px-1.5 py-0.5 rounded text-[0.625rem] font-medium transition-all border shadow-xs',
                        insertSuccessId === msg.id
                          ? 'border-emerald-500/40 bg-emerald-500/25 text-emerald-200 opacity-100'
                          : 'border-white/10 bg-[#16181d]/90 hover:bg-white/15 text-muted-foreground/80 hover:text-foreground'
                      )}
                      onClick={() => handleInsert(msg.content, msg.id)}
                      title="Insert into Main Chat"
                      type="button"
                    >
                      <CornerDownLeft className="size-3 text-emerald-400" />
                      <span>{insertSuccessId === msg.id ? 'Inserted' : 'Insert'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {isBusy && (
          <div className="flex items-center gap-2 text-[0.75rem] text-muted-foreground/70 p-2">
            <Loader2 aria-hidden="true" className="size-3.5 text-emerald-400 animate-spin shrink-0" />
            <span>Generating isolated response...</span>
          </div>
        )}
      </div>

      {/* Composer */}
      <footer className="p-3 border-t border-white/5 bg-[#16181d]/80 backdrop-blur-sm">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2">
          <div className="relative">
            <textarea
              className="w-full bg-[#181a20] border border-white/10 rounded-xl p-2.5 pr-10 text-[0.75rem] text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-emerald-500/40 resize-none min-h-[56px] max-h-[120px]"
              disabled={isBusy}
              onChange={e => setSideChatDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask side question in isolated context..."
              ref={textareaRef}
              rows={2}
              value={draft}
            />
            <button
              aria-label="Send message"
              className={cn(
                'absolute right-2 bottom-2 p-1.5 rounded-lg transition-colors',
                draft.trim() && !isBusy
                  ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                  : 'text-muted-foreground/30 cursor-not-allowed'
              )}
              disabled={!draft.trim() || isBusy}
              type="submit"
            >
              <Send className="size-3.5" />
            </button>
          </div>
          <div className="flex items-center justify-between px-1 text-[0.625rem] text-muted-foreground/40">
            <span>Shift + Enter for new line</span>
            <span className="font-mono">Isolated Token Window</span>
          </div>
        </form>
      </footer>
    </aside>
  )
}
