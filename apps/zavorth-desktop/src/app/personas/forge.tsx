import { useState } from 'react'

import { bringPersonaIntoBeing } from '@/api/personas'
import { useI18n } from '@/i18n'
import { refreshPersonas, setPersonasError } from '@/store/personas'

export function ForgeDialog({ onCreated }: { onCreated?: () => void }): React.ReactElement {
  const { t } = useI18n()
  const [displayName, setDisplayName] = useState('')
  const [vocation, setVocation] = useState('')
  const [systemPrompt, setSystemPrompt] = useState('')

  function slugify(name: string): string {
    return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63) || 'persona'
  }

  async function create(): Promise<void> {
    try {
      await bringPersonaIntoBeing({
        id: slugify(displayName),
        displayName: displayName.trim(),
        vocation: vocation.trim(),
        systemPrompt: systemPrompt.trim(),
        isolationMode: 'direct'
      })
      setDisplayName('')
      setVocation('')
      setSystemPrompt('')
      await refreshPersonas()
      onCreated?.()
    } catch {
      setPersonasError(t.personas.saveError)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <h3 className="text-sm font-semibold">{t.personas.forgeTitle}</h3>
      <label className="flex flex-col gap-1 text-sm">
        {t.personas.name}
        <input className="rounded-md border px-2 py-1" onChange={event => setDisplayName(event.target.value)} value={displayName} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t.personas.vocation}
        <input className="rounded-md border px-2 py-1" onChange={event => setVocation(event.target.value)} value={vocation} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t.personas.systemPrompt}
        <textarea className="rounded-md border px-2 py-1" onChange={event => setSystemPrompt(event.target.value)} rows={3} value={systemPrompt} />
      </label>
      <button className="self-start rounded-md border px-3 py-1 text-sm" onClick={() => void create()} type="button">
        {t.personas.create}
      </button>
    </div>
  )
}
