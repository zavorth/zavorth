import { useEffect, useState } from 'react'

import { CardFrame, type CardProps, useCardCommit } from '@/components/onboarding-chat/cards/frame'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export interface QuickProviderOption {
  id: string
  name: string
  kind: 'local' | 'cloud'
  defaultModel: string
  hint: string
}

const COMMON_PROVIDERS: QuickProviderOption[] = [
  { id: 'ollama', name: 'Ollama', kind: 'local', defaultModel: 'llama3.3:70b', hint: 'Local loopback (offline, free)' },
  { id: 'lmstudio', name: 'LM Studio', kind: 'local', defaultModel: 'qwen2.5-coder', hint: 'Local model server' },
  { id: 'groq', name: 'Groq Cloud', kind: 'cloud', defaultModel: 'llama-3.3-70b-versatile', hint: 'Ultra-fast inference API' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'cloud', defaultModel: 'auto', hint: 'Universal AI router' },
  { id: 'openai', name: 'OpenAI GPT', kind: 'cloud', defaultModel: 'gpt-4o', hint: 'Official OpenAI API' },
  { id: 'anthropic', name: 'Anthropic Claude', kind: 'cloud', defaultModel: 'claude-3-7-sonnet', hint: 'Claude 3.7 Sonnet' }
]

export function ProviderCard({ locked }: CardProps) {
  const { commit, done } = useCardCommit('provider')
  const [selected, setSelected] = useState<string>('ollama')
  const [localDetected, setLocalDetected] = useState<string | null>(null)

  useEffect(() => {
    // Non-blocking ping to Ollama local daemon (150ms timeout)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 200)

    fetch('http://127.0.0.1:11434/api/tags', { signal: controller.signal })
      .then(res => (res.ok ? res.json() : null))
      .then(json => {
        if (json?.models?.length) {
          const modelName = String(json.models[0].name || 'llama3')
          setLocalDetected(modelName)
          setSelected('ollama')
        }
      })
      .catch(() => {
        // Offline / closed port - ignore
      })
      .finally(() => clearTimeout(timer))

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [])

  const active = COMMON_PROVIDERS.find(p => p.id === selected) ?? COMMON_PROVIDERS[0]
  const activeModel = selected === 'ollama' && localDetected ? localDetected : active.defaultModel

  const handleConnect = () => {
    commit(`provider:${active.id}:${activeModel}`)
  }

  return (
    <CardFrame
      continueLabel={`Connect ${active.name} (${activeModel})`}
      done={done}
      locked={locked}
      onContinue={handleConnect}
    >
      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Connect AI Provider
          </span>
          {localDetected ? (
            <Badge size="xs" variant="success">
              ● Local Daemon Active
            </Badge>
          ) : null}
        </div>

        {localDetected ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.08] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-emerald-400">Ollama Discovered</span>
              <span className="font-mono text-[10px] text-muted-foreground">{localDetected}</span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Ready for immediate offline inference with zero API keys required.
            </p>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-1.5">
          {COMMON_PROVIDERS.map(p => {
            const isSelected = p.id === selected

            return (
              <button
                className={cn(
                  'flex flex-col items-start gap-1 rounded-xl border p-2 text-left transition-all',
                  isSelected
                    ? 'border-primary bg-primary/[0.08] ring-1 ring-primary/30 shadow-xs'
                    : 'border-border/60 bg-background/50 hover:border-border hover:bg-muted/40'
                )}
                disabled={done || locked}
                key={p.id}
                onClick={() => setSelected(p.id)}
                type="button"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-xs font-medium">{p.name}</span>
                  <Badge size="xs" variant="outline">
                    {p.kind}
                  </Badge>
                </div>
                <span className="truncate text-[10px] text-muted-foreground">{p.hint}</span>
              </button>
            )
          })}
        </div>
      </div>
    </CardFrame>
  )
}
