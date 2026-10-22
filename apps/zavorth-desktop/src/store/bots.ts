import { atom, computed } from 'nanostores'

import { type BotPersona } from '@/domain/bot/BotPersona'
import { BotPersonaAggregate } from '@/domain/bot/BotPersonaAggregate'
import { openBotPreview } from './preview'

export const $botsList = atom<BotPersona[]>([])
export const $activeBotId = atom<string | null>(null)
export const $isSynthesizingBot = atom<boolean>(false)
export const $botForgeModalOpen = atom<boolean>(false)
export const $editingBot = atom<BotPersona | null>(null)
export const $botFilterQuery = atom<string>('')
export const $botOperationError = atom<string | null>(null)

export const $activeBot = computed([$botsList, $activeBotId], (bots, id) => {
  if (!id) return null
  return bots.find(b => b.id === id) ?? null
})

export const $filteredBots = computed([$botsList, $botFilterQuery], (bots, query) => {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return bots
  return bots.filter(bot => {
    return (
      bot.name.toLowerCase().includes(q) ||
      bot.role.toLowerCase().includes(q) ||
      bot.id.toLowerCase().includes(q) ||
      (bot.allowedTools && bot.allowedTools.some(t => t.toLowerCase().includes(q))) ||
      (bot.allowedDomains && bot.allowedDomains.some(d => d.toLowerCase().includes(q)))
    )
  })
})

export async function loadBots(): Promise<BotPersona[]> {
  try {
    if (window?.zavorthDesktop?.bots?.list) {
      const bots = await window.zavorthDesktop.bots.list()
      if (Array.isArray(bots) && bots.length > 0) {
        $botsList.set(bots)
        return bots
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $botOperationError.set(message)
  }

  // Fallback defaults if IPC is offline
  const defaultAggregate = BotPersonaAggregate.create({
    id: 'database-specialist',
    name: 'Database Specialist',
    role: 'Database Performance, SQL & Schema Specialist',
    avatar: 'database',
    systemPrompt:
      'You are an elite database engineer specializing in SQL optimization, indexing strategies, schema modeling, migration planning, and transaction isolation.',
    allowedTools: ['read_file', 'database_query', 'database_explain'],
    allowedDomains: ['database', 'sql', 'storage'],
    isolationMode: 'direct',
    passiveInspectionEnabled: true,
    posture: { caution: 0.9, thoroughness: 0.95 }
  })

  const defaults = [defaultAggregate.toJSON()]
  $botsList.set(defaults)
  return defaults
}

export async function synthesizeBot(
  intent: string,
  requestedId?: string
): Promise<{ ok: boolean; persona?: BotPersona; error?: string }> {
  $isSynthesizingBot.set(true)
  $botOperationError.set(null)

  try {
    if (window?.zavorthDesktop?.bots?.synthesize) {
      const result = await window.zavorthDesktop.bots.synthesize({
        userIntent: intent,
        requestedId
      })

      if (result.ok && result.persona) {
        // Validate domain aggregate invariants
        const aggregate = BotPersonaAggregate.create(result.persona)
        const validatedPersona = aggregate.toJSON()

        // Also persist to disk
        await window.zavorthDesktop.bots.save(validatedPersona)

        const current = $botsList.get()
        const existingIndex = current.findIndex(b => b.id === validatedPersona.id)
        if (existingIndex >= 0) {
          const next = [...current]
          next[existingIndex] = validatedPersona
          $botsList.set(next)
        } else {
          $botsList.set([validatedPersona, ...current])
        }

        $activeBotId.set(validatedPersona.id)
        $isSynthesizingBot.set(false)
        return { ok: true, persona: validatedPersona }
      }

      const errorMsg = result.error || 'Failed to synthesize persona'
      $botOperationError.set(errorMsg)
      $isSynthesizingBot.set(false)
      return { ok: false, error: errorMsg }
    }

    // In-memory fallback
    const id = requestedId || `specialist-${Date.now().toString(36)}`
    const aggregate = BotPersonaAggregate.create({
      id,
      name: `${id.charAt(0).toUpperCase() + id.slice(1)} Specialist`,
      role: `Custom Specialist: ${intent.slice(0, 50)}`,
      avatar: 'robot',
      systemPrompt: `You are a specialist agent for: ${intent}`,
      isolationMode: 'direct',
      passiveInspectionEnabled: true
    })
    const persona = aggregate.toJSON()
    $botsList.set([persona, ...$botsList.get()])
    $activeBotId.set(persona.id)
    $isSynthesizingBot.set(false)
    return { ok: true, persona }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $botOperationError.set(message)
    $isSynthesizingBot.set(false)
    return { ok: false, error: message }
  }
}

export async function saveBot(
  persona: BotPersona
): Promise<{ ok: boolean; persona?: BotPersona; error?: string }> {
  try {
    // Validate domain aggregate invariants
    const aggregate = persona.createdAt
      ? BotPersonaAggregate.fromExisting(persona)
      : BotPersonaAggregate.create(persona)
    const validated = aggregate.toJSON()

    if (window?.zavorthDesktop?.bots?.save) {
      const result = await window.zavorthDesktop.bots.save(validated)
      if (!result.ok) {
        const errorMsg = result.error || 'Failed to save bot'
        $botOperationError.set(errorMsg)
        return { ok: false, error: errorMsg }
      }
    }

    const current = $botsList.get()
    const index = current.findIndex(b => b.id === validated.id)
    if (index >= 0) {
      const next = [...current]
      next[index] = validated
      $botsList.set(next)
    } else {
      $botsList.set([...current, validated])
    }

    return { ok: true, persona: validated }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $botOperationError.set(message)
    return { ok: false, error: message }
  }
}

export async function deleteBot(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (window?.zavorthDesktop?.bots?.delete) {
      const result = await window.zavorthDesktop.bots.delete(id)
      if (!result.ok) {
        const errorMsg = result.error || 'Failed to delete bot'
        $botOperationError.set(errorMsg)
        return { ok: false, error: errorMsg }
      }
    }

    const current = $botsList.get()
    $botsList.set(current.filter(b => b.id !== id))
    if ($activeBotId.get() === id) {
      $activeBotId.set(null)
    }

    return { ok: true }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $botOperationError.set(message)
    return { ok: false, error: message }
  }
}

export function openBotForgeModal(botToEdit?: BotPersona | null): void {
  $editingBot.set(botToEdit ?? null)
  $botForgeModalOpen.set(true)
}

export function closeBotForgeModal(): void {
  $botForgeModalOpen.set(false)
  $editingBot.set(null)
}

export function openBotInRail(botId: string): void {
  const bots = $botsList.get()
  const found = bots.find(b => b.id === botId)
  const label = found ? found.name : botId
  $activeBotId.set(botId)
  openBotPreview(botId, label)
}
