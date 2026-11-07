import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { revisePersona } from '@/api/personas'
import { useI18n } from '@/i18n'
import { $personas, refreshPersonas, setPersonasError } from '@/store/personas'

export function RosterPane({ onSelect }: { onSelect: (personaId: string) => void }): React.ReactElement {
  const { t } = useI18n()
  const people = useStore($personas)
  const [needle, setNeedle] = useState('')
  const q = needle.trim().toLowerCase()
  const visible = q
    ? people.filter(person => person.displayName.toLowerCase().includes(q) || person.id.toLowerCase().includes(q) || person.vocation.toLowerCase().includes(q))
    : people

  async function togglePresentation(personaId: string, presentation: { shelved?: boolean; pinned?: boolean }): Promise<void> {
    const persona = people.find(person => person.id === personaId)
    if (!persona) return
    try {
      await revisePersona(personaId, { presentation: { ...persona.presentation, ...presentation } })
      await refreshPersonas()
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  return (
    <nav className="persona-roster" aria-label={t.personas.roster}>
      <input
        aria-label={t.personas.search}
        onChange={event => setNeedle(event.target.value)}
        placeholder={t.personas.search}
        value={needle}
      />
      {visible.length === 0 ? (
        <p className="persona-roster-empty">{t.personas.emptyTitle}</p>
      ) : (
        <ol className="persona-roster-list">
          {visible.map(persona => (
            <li key={persona.id} className="persona-roster-row">
              <button onClick={() => onSelect(persona.id)} type="button">
                <b>{persona.displayName}</b>
                <small>{persona.vocation}</small>
              </button>
              <button onClick={() => void togglePresentation(persona.id, { pinned: !persona.presentation.pinned })} type="button">
                {persona.presentation.pinned ? t.personas.unpin : t.personas.pin}
              </button>
              <button onClick={() => void togglePresentation(persona.id, { shelved: !persona.presentation.shelved })} type="button">
                {persona.presentation.shelved ? t.personas.unshelve : t.personas.shelve}
              </button>
            </li>
          ))}
        </ol>
      )}
    </nav>
  )
}
