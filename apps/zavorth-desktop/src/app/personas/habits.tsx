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
    <aside className="persona-habits-dock" aria-label={t.personas.habits}>
      <h3>{t.personas.habits}</h3>
      {habits.length === 0 ? (
        <p className="persona-habits-empty">{t.personas.emptyTitle}</p>
      ) : (
        <ul className="persona-habits-list">
          {habits.map(({ habit }) => (
            <li key={habit.id} className="persona-habit-row">
              <span>
                <b>{habit.displayName}</b>
                <small>{habit.schedule}</small>
              </span>
              <button onClick={() => void pause(habit.id)} type="button">{t.personas.shelve}</button>
              <button onClick={() => void dismiss(habit.id)} type="button">{t.personas.retire}</button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
