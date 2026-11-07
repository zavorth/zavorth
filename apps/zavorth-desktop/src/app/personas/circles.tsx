import { useStore } from '@nanostores/react'

import { pauseCircle, resumeCircle } from '@/api/personas'
import { useI18n } from '@/i18n'
import { $personasCircles, refreshPersonas, setPersonasError } from '@/store/personas'

export function CirclesBoard(): React.ReactElement {
  const { t } = useI18n()
  const circles = useStore($personasCircles)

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
      <ul className="flex flex-col gap-1">
        {circles.map(circle => (
          <li className="flex items-center gap-2 rounded-md border p-2" key={circle.id}>
            <span className="flex-1 text-sm">
              {circle.displayName}
              <span className="block text-xs text-muted-foreground">{circle.seatPersonaIds.join(', ')}</span>
            </span>
            <button className="text-xs underline" onClick={() => void toggle(circle.id, circle.paused)} type="button">
              {circle.paused ? t.personas.unshelve : t.personas.shelve}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
