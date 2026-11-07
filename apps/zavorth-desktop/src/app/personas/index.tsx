import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { useI18n } from '@/i18n'
import { $personasError, $personasLoading, refreshPersonas } from '@/store/personas'

import { CirclesBoard } from './circles'
import { ForgeDialog } from './forge'
import { HabitsDock } from './habits'
import { HomePane } from './home'
import { RosterPane } from './roster'

export function PersonasWorkspace(): React.ReactElement {
  const { t } = useI18n()
  const loading = useStore($personasLoading)
  const error = useStore($personasError)
  const [chosen, setChosen] = useState<string | null>(null)
  const [forgeOpen, setForgeOpen] = useState(false)

  useEffect(() => {
    void refreshPersonas()
  }, [])

  return (
    <div className="persona-workspace" aria-label={t.personas.title}>
      <header className="persona-workspace-head">
        <div>
          <h2>{t.personas.title}</h2>
          <p>{t.personas.subtitle}</p>
        </div>
        <button onClick={() => setForgeOpen(value => !value)} type="button">
          {t.personas.create}
        </button>
      </header>
      {forgeOpen ? <ForgeDialog onCreated={() => setForgeOpen(false)} /> : null}
      {loading ? <p className="persona-workspace-loading">{t.personas.loading}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <RosterPane onSelect={setChosen} />
      {chosen ? (
        <>
          <HomePane personaId={chosen} />
          <HabitsDock personaId={chosen} />
        </>
      ) : null}
      <CirclesBoard />
    </div>
  )
}
