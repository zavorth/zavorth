import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { invokePersona } from '@/api/personas'
import { useI18n } from '@/i18n'
import { $personas, setPersonasError } from '@/store/personas'

export function HomePane({ personaId }: { personaId: string }): React.ReactElement {
  const { t } = useI18n()
  const personas = useStore($personas)
  const [prompt, setPrompt] = useState('')
  const [output, setOutput] = useState('')
  const persona = personas.find(p => p.id === personaId)

  if (!persona) {
    return <p className="text-sm text-muted-foreground">{t.personas.emptyTitle}</p>
  }

  async function send(): Promise<void> {
    const text = prompt.trim()

    if (!text) {
      return
    }

    try {
      const result = await invokePersona(persona.id, text, persona.home?.conversationId ?? null)

      setOutput(result.output)
      setPrompt('')
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-base font-semibold">{persona.displayName}</h3>
        <p className="text-sm text-muted-foreground">{persona.vocation}</p>
        {persona.home ? <p className="text-xs text-muted-foreground">{t.personas.home}: {persona.home.conversationId}</p> : null}
      </div>
      {output ? <pre className="whitespace-pre-wrap rounded-md border p-2 text-sm">{output}</pre> : null}
      <div className="flex gap-2">
        <input
          aria-label={t.personas.invoke}
          className="flex-1 rounded-md border px-2 py-1 text-sm"
          onChange={event => setPrompt(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              void send()
            }
          }}
          placeholder={t.personas.invoke}
          value={prompt}
        />
        <button className="rounded-md border px-3 py-1 text-sm" onClick={() => void send()} type="button">
          {t.personas.invoke}
        </button>
      </div>
    </div>
  )
}
