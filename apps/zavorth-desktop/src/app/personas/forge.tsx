import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { exportPersona, importPersona, type PersonasForgeProposal } from '@/api/personas'
import { useI18n } from '@/i18n'
import { $personas, $personasForgeProposal, bringForgedProposal, proposeForge, refreshPersonas, setPersonasError } from '@/store/personas'

const ISOLATION_STEPS = ['direct', 'docker', 'wsl', 'temp-worktree', 'desktop', 'microvm', 'wasm'] as const

export function ForgeDialog({ onCreated }: { onCreated?: () => void }): React.ReactElement {
  const { t } = useI18n()
  const personas = useStore($personas)
  const proposal = useStore($personasForgeProposal)
  const [intent, setIntent] = useState('')
  const [forkFromId, setForkFromId] = useState('')
  const [draft, setDraft] = useState<PersonasForgeProposal | null>(null)
  const [importJson, setImportJson] = useState('')

  async function requestProposal(): Promise<void> {
    try {
      const next = await proposeForge(intent, forkFromId || null)

      setDraft(next)
    } catch {
      setPersonasError(t.personas.saveError)
    }
  }

  async function create(): Promise<void> {
    if (!draft) {
      return
    }

    try {
      await bringForgedProposal(draft)
      setDraft(null)
      setIntent('')
      setForkFromId('')
      onCreated?.()
    } catch {
      setPersonasError(t.personas.saveError)
    }
  }

  async function download(personaId: string): Promise<void> {
    try {
      const { json } = await exportPersona(personaId)
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = `${personaId}.zavorth-persona.json`
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setPersonasError(t.personas.actionError)
    }
  }

  async function importFrom(): Promise<void> {
    try {
      await importPersona(importJson)
      setImportJson('')
      await refreshPersonas()
    } catch {
      setPersonasError(t.personas.saveError)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <h3 className="text-sm font-semibold">{t.personas.forgeTitle}</h3>
      <label className="flex flex-col gap-1 text-sm">
        {t.personas.intent}
        <textarea className="rounded-md border px-2 py-1" onChange={event => setIntent(event.target.value)} rows={2} value={intent} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t.personas.name}
        <select className="rounded-md border px-2 py-1" onChange={event => setForkFromId(event.target.value)} value={forkFromId}>
          <option value="">—</option>
          {personas.map(persona => (
            <option key={persona.id} value={persona.id}>{persona.displayName}</option>
          ))}
        </select>
      </label>
      <button className="self-start rounded-md border px-3 py-1 text-sm" onClick={() => void requestProposal()} type="button">
        {t.personas.create}
      </button>
      {draft || proposal ? (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm">
            {t.personas.name}
            <input className="rounded-md border px-2 py-1" onChange={event => setDraft(draft ? { ...draft, displayName: event.target.value } : draft)} value={(draft ?? proposal)?.displayName ?? ''} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t.personas.vocation}
            <input className="rounded-md border px-2 py-1" onChange={event => setDraft(draft ? { ...draft, vocation: event.target.value } : draft)} value={(draft ?? proposal)?.vocation ?? ''} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t.personas.systemPrompt}
            <textarea className="rounded-md border px-2 py-1" onChange={event => setDraft(draft ? { ...draft, systemPrompt: event.target.value } : draft)} rows={3} value={(draft ?? proposal)?.systemPrompt ?? ''} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t.personas.isolation}
            <select className="rounded-md border px-2 py-1" onChange={event => setDraft(draft ? { ...draft, isolationMode: event.target.value as PersonasForgeProposal['isolationMode'] } : draft)} value={(draft ?? proposal)?.isolationMode ?? 'direct'}>
              {ISOLATION_STEPS.map(step => (
                <option key={step} value={step}>{step}</option>
              ))}
            </select>
          </label>
          <button className="self-start rounded-md border px-3 py-1 text-sm" onClick={() => void create()} type="button">
            {t.personas.create}
          </button>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        {personas.map(persona => (
          <button key={persona.id} className="self-start text-xs underline" onClick={() => void download(persona.id)} type="button">
            {persona.displayName}
          </button>
        ))}
        <textarea className="rounded-md border px-2 py-1 text-sm" onChange={event => setImportJson(event.target.value)} placeholder=".zavorth-persona.json" rows={2} value={importJson} />
        <button className="self-start rounded-md border px-3 py-1 text-sm" onClick={() => void importFrom()} type="button">
          {t.personas.create}
        </button>
      </div>
    </div>
  )
}
