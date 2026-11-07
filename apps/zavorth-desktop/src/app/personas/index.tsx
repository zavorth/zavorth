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
  const [selected, setSelected] = useState<string | null>(null)
  const [forgeOpen, setForgeOpen] = useState(false)

  useEffect(() => {
    void refreshPersonas()
  }, [])

  return (
    <section aria-label={t.personas.title} className="flex flex-col gap-3 border-b p-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold">{t.personas.title}</h2>
          <p className="text-xs text-muted-foreground">{t.personas.subtitle}</p>
        </div>
        <button className="rounded-md border px-2 py-1 text-xs" onClick={() => setForgeOpen(value => !value)} type="button">
          {t.personas.create}
        </button>
      </div>
      {forgeOpen ? <ForgeDialog onCreated={() => setForgeOpen(false)} /> : null}
      {loading ? <p className="text-sm text-muted-foreground">{t.personas.loading}</p> : null}
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <RosterPane onSelect={setSelected} />
      {selected ? (
        <>
          <HomePane personaId={selected} />
          <HabitsDock personaId={selected} />
        </>
      ) : null}
      <CirclesBoard />
    </section>
  )
}
