import { useStore } from '@nanostores/react'

import { dismissHabit, pauseHabit } from '@/api/personas'
import { useI18n } from '@/i18n'
import { $personasHabits, refreshPersonas, setPersonasError } from '@/store/personas'

export function HabitsDock({ personaId }: { personaId: string }): React.ReactElement {
  const { t } = useI18n()
  const habits = useStore($personasHabits).filter(row => row.personaId === personaId)

  async function pause(habitId: string): Promise<void> {
    try {
      await pauseHabit(personaId, habitId)
      await refreshPersonas()
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  async function dismiss(habitId: string): Promise<void> {
    try {
      await dismissHabit(personaId, habitId)
      await refreshPersonas()
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t.personas.habits}</h3>
      {habits.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.personas.emptyTitle}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {habits.map(({ habit }) => (
            <li className="flex items-center gap-2 rounded-md border p-2" key={habit.id}>
              <span className="flex-1 text-sm">
                {habit.displayName}
                <span className="block text-xs text-muted-foreground">{habit.schedule}</span>
              </span>
              <button className="text-xs underline" onClick={() => void pause(habit.id)} type="button">
                {t.personas.shelve}
              </button>
              <button className="text-xs underline" onClick={() => void dismiss(habit.id)} type="button">
                {t.personas.retire}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
