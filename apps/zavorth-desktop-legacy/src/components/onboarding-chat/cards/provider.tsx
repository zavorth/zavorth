import { useEffect, useState } from 'react'

import { CardFrame, type CardProps, useCardCommit } from '@/components/onboarding-chat/cards/frame'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export interface QuickProviderOption {
  id: string
  name: string
  kind: 'local' | 'cloud'
  badge: string
  description: string
  defaultModel: string
}

const COMMON_PROVIDERS: QuickProviderOption[] = [
  {
    id: 'ollama',
    name: 'Ollama',
    kind: 'local',
    badge: 'On Device',
    description: 'Runs privately on your computer without API keys',
    defaultModel: 'llama3.3'
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    kind: 'cloud',
    badge: 'Cloud',
    description: 'Claude 3.7 Sonnet for complex reasoning and coding',
    defaultModel: 'claude-3-7-sonnet'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    kind: 'cloud',
    badge: 'Cloud',
    description: 'GPT-4o for versatile daily tasks and automation',
    defaultModel: 'gpt-4o'
  },
  {
    id: 'groq',
    name: 'Groq',
    kind: 'cloud',
    badge: 'High Speed',
    description: 'Ultra-fast cloud inference for quick responses',
    defaultModel: 'llama-3.3-70b-versatile'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    kind: 'cloud',
    badge: 'Universal',
    description: 'Access hundreds of open and proprietary models',
    defaultModel: 'auto'
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    kind: 'local',
    badge: 'On Device',
    description: 'Local model server running on your computer',
    defaultModel: 'qwen2.5-coder'
  }
]

export function ProviderCard({ locked }: CardProps) {
  const { commit, done } = useCardCommit('provider')
  const [selected, setSelected] = useState<string>('ollama')
  const [localDetected, setLocalDetected] = useState<string | null>(null)

  useEffect(() => {
    // Non-blocking, gentle probe to detect if local Ollama is available (<150ms)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 150)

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
        // Closed port or unavailable - gracefully ignore without UI alert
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
      continueLabel={`Continue with ${active.name}`}
      done={done}
      locked={locked}
      onContinue={handleConnect}
    >
      <div className="grid gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            Select an AI provider to get started
          </span>
          {localDetected ? (
            <span className="text-[11px] text-muted-foreground">
              Detected on device: <span className="font-medium text-foreground">{localDetected}</span>
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {COMMON_PROVIDERS.map(p => {
            const isSelected = p.id === selected
            const isLocalReady = p.id === 'ollama' && Boolean(localDetected)

            return (
              <button
                className={cn(
                  'flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-all',
                  isSelected
                    ? 'border-primary/50 bg-primary/[0.04] ring-1 ring-primary/20 shadow-xs'
                    : 'border-border/60 bg-background/50 hover:border-border hover:bg-muted/30'
                )}
                disabled={done || locked}
                key={p.id}
                onClick={() => setSelected(p.id)}
                type="button"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-xs font-medium text-foreground">{p.name}</span>
                  <Badge size="xs" variant={isLocalReady ? 'default' : 'outline'}>
                    {isLocalReady ? 'Ready' : p.badge}
                  </Badge>
                </div>
                <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {isLocalReady ? `Ready on this machine with ${localDetected}` : p.description}
                </p>
              </button>
            )
          })}
        </div>
      </div>
    </CardFrame>
  )
}
