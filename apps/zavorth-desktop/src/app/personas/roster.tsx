import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { revisePersona } from '@/api/personas'
import { useI18n } from '@/i18n'
import { $personas, refreshPersonas, setPersonasError } from '@/store/personas'

export function RosterPane({ onSelect }: { onSelect: (personaId: string) => void }): React.ReactElement {
  const { t } = useI18n()
  const personas = useStore($personas)
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const visible = q
    ? personas.filter(p => p.displayName.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || p.vocation.toLowerCase().includes(q))
    : personas

  async function togglePresentation(personaId: string, presentation: { shelved?: boolean; pinned?: boolean }): Promise<void> {
    const persona = personas.find(p => p.id === personaId)

    if (!persona) {
      return
    }

    try {
      const next = { ...persona.presentation, ...presentation }

      await revisePersona(personaId, { presentation: next })
      await refreshPersonas()
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        aria-label={t.personas.search}
        className="rounded-md border px-2 py-1 text-sm"
        onChange={event => setQuery(event.target.value)}
        placeholder={t.personas.search}
        value={query}
      />
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.personas.emptyTitle}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {visible.map(persona => (
            <li className="flex items-center gap-2 rounded-md border p-2" key={persona.id}>
              <button className="flex-1 text-left" onClick={() => onSelect(persona.id)} type="button">
                <span className="block text-sm font-medium">{persona.displayName}</span>
                <span className="block text-xs text-muted-foreground">{persona.vocation}</span>
              </button>
              <button
                className="text-xs underline"
                onClick={() => void togglePresentation(persona.id, { pinned: !persona.presentation.pinned })}
                type="button"
              >
                {persona.presentation.pinned ? t.personas.unpin : t.personas.pin}
              </button>
              <button
                className="text-xs underline"
                onClick={() => void togglePresentation(persona.id, { shelved: !persona.presentation.shelved })}
                type="button"
              >
                {persona.presentation.shelved ? t.personas.unshelve : t.personas.shelve}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
