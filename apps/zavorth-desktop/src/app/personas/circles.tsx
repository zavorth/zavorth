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

    if (!text) {
      return
    }

    try {
      const result = await deliberateCircle(circleId, text)

      setReceipts(result.receipts)
      await refreshPersonas()
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  if (circles.length === 0) {
    return (
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">{t.personas.circles}</h3>
        <p className="text-sm text-muted-foreground">{t.personas.emptyCirclesTitle}</p>
        <p className="text-xs text-muted-foreground">{t.personas.emptyCirclesDesc}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t.personas.circles}</h3>
      <div className="flex gap-2">
        <input
          className="flex-1 rounded-md border px-2 py-1 text-sm"
          onChange={event => setTopic(event.target.value)}
          placeholder={t.personas.invoke}
          value={topic}
        />
      </div>
      {receipts.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {receipts.map((receipt, index) => (
            <li className="rounded-md border p-2 text-sm" key={`${receipt.personaId}-${index}`}>
              <span className="font-medium">@{receipt.personaId}</span> {receipt.body}
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="flex flex-col gap-1">
        {circles.map(circle => (
          <li className="flex items-center gap-2 rounded-md border p-2" key={circle.id}>
            <span className="flex-1 text-sm">
              {circle.displayName}
              <span className="block text-xs text-muted-foreground">{circle.seatPersonaIds.join(', ')}</span>
            </span>
            <button className="text-xs underline" onClick={() => void deliberate(circle.id)} type="button">
              {t.personas.invoke}
            </button>
            <button className="text-xs underline" onClick={() => void toggle(circle.id, circle.paused)} type="button">
              {circle.paused ? t.personas.unshelve : t.personas.shelve}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
