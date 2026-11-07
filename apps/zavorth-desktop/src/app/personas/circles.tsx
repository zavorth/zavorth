import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { deliberateCircle, pauseCircle, resumeCircle } from '@/api/personas'
import { useI18n } from '@/i18n'
import { $personasCircles, refreshPersonas, setPersonasError } from '@/store/personas'

export function CirclesBoard(): React.ReactElement {
  const { t } = useI18n()
  const circles = useStore($personasCircles)
  const [topic, setTopic] = useState('')
  const [receipts, setReceipts] = useState<readonly { personaId: string; body: string }[]>([])

  async function toggle(circleId: string, paused: boolean): Promise<void> {
    try {
      if (paused) {
        await resumeCircle(circleId)
      } else {
        await pauseCircle(circleId)
      }
      await refreshPersonas()
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  async function deliberate(circleId: string): Promise<void> {
    const text = topic.trim()
    if (!text) return
    try {
      const result = await deliberateCircle(circleId, text)
      setReceipts(result.receipts)
      await refreshPersonas()
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  return (
    <section className="persona-circles-board" aria-label={t.personas.circles}>
      <h3>{t.personas.circles}</h3>
      <input onChange={event => setTopic(event.target.value)} placeholder={t.personas.invoke} value={topic} />
      {receipts.length > 0 ? (
        <ol className="persona-circles-receipts">
          {receipts.map((receipt, index) => (
            <li key={`${receipt.personaId}-${index}`}><b>@{receipt.personaId}</b> {receipt.body}</li>
          ))}
        </ol>
      ) : null}
      {circles.length === 0 ? (
        <p className="persona-circles-empty">{t.personas.emptyCirclesTitle} — {t.personas.emptyCirclesDesc}</p>
      ) : (
        <ul className="persona-circles-list">
          {circles.map(circle => (
            <li key={circle.id} className="persona-circle-row">
              <span>
                <b>{circle.displayName}</b>
                <small>{circle.seatPersonaIds.join(', ')}</small>
              </span>
              <button onClick={() => void deliberate(circle.id)} type="button">{t.personas.invoke}</button>
              <button onClick={() => void toggle(circle.id, circle.paused)} type="button">
                {circle.paused ? t.personas.unshelve : t.personas.shelve}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
