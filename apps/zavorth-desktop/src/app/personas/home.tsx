import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { invokePersona } from '@/api/personas'
import { useI18n } from '@/i18n'
import { $personas, setPersonasError } from '@/store/personas'

export function HomePane({ personaId }: { personaId: string }): React.ReactElement {
  const { t } = useI18n()
  const people = useStore($personas)
  const [draft, setDraft] = useState('')
  const [reply, setReply] = useState('')
  const entry = people.find(person => person.id === personaId)

  if (!entry) {
    return <p className="persona-home-empty">{t.personas.emptyTitle}</p>
  }

  async function transmit(): Promise<void> {
    const text = draft.trim()
    if (!text) return
    try {
      const res = await invokePersona(entry.id, text, entry.home?.conversationId ?? null)
      setReply(res.output)
      setDraft('')
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  return (
    <article className="persona-home-thread" aria-label={t.personas.home}>
      <header className="persona-home-head">
        <strong>{entry.displayName}</strong>
        <span>{entry.vocation}</span>
        {entry.home ? <code>{entry.home.conversationId}</code> : null}
      </header>
      {reply ? <pre className="persona-home-reply">{reply}</pre> : null}
      <footer className="persona-home-composer">
        <input
          aria-label={t.personas.invoke}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') void transmit() }}
          placeholder={t.personas.invoke}
          value={draft}
        />
        <button onClick={() => void transmit()} type="button">
          {t.personas.invoke}
        </button>
      </footer>
    </article>
  )
}
