import { atom, computed } from 'nanostores'

import { type BotPersona, BotPersonaSchema, type CreateBotPersonaInput } from '@/domain/bot/BotPersona'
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

/**
 * Export a sovereign bot persona as a standardized JSON bundle.
 * Also copies the raw JSON string to clipboard for fast sharing.
 */
export async function exportBotPersona(bot: BotPersona): Promise<{ ok: boolean; filename: string }> {
  try {
    const jsonString = JSON.stringify(bot, null, 2)
    const blob = new Blob([jsonString], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const filename = `${bot.id}.zavorth-bot.json`

    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    if (navigator?.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(jsonString)
      } catch {
        // Clipboard write is non-fatal
      }
    }

    return { ok: true, filename }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    $botOperationError.set(message)
    return { ok: false, filename: '' }
  }
}

/**
 * Import and validate a bot persona JSON string or object.
 * Validates aggregate invariants and persists to disk.
 */
export async function importBotPersona(
  rawInput: string | unknown
): Promise<{ ok: boolean; persona?: BotPersona; error?: string }> {
  try {
    let parsed: unknown = rawInput
    if (typeof rawInput === 'string') {
      try {
        parsed = JSON.parse(rawInput)
      } catch {
        return { ok: false, error: 'Invalid JSON format in imported file' }
      }
    }

    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Imported payload must be a JSON object' }
    }

    const candidate = parsed as Record<string, unknown>
    let persona: BotPersona

    if (candidate.createdAt && candidate.updatedAt) {
      const result = BotPersonaSchema.safeParse(candidate)
      if (!result.success) {
        const issues = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ')
        return { ok: false, error: `Persona schema validation failed: ${issues}` }
      }
      persona = result.data
    } else {
      if (!candidate.name || !candidate.systemPrompt) {
        return { ok: false, error: 'Persona must specify at least name and systemPrompt' }
      }
      const aggregate = BotPersonaAggregate.create({
        id: (candidate.id as string) || `bot-${Date.now().toString(36)}`,
        name: candidate.name as string,
        role: (candidate.role as string) || 'Specialist',
        avatar: (candidate.avatar as string) || 'robot',
        systemPrompt: candidate.systemPrompt as string,
        modelPreference: candidate.modelPreference as string | null | undefined,
        allowedTools: Array.isArray(candidate.allowedTools) ? (candidate.allowedTools as string[]) : ['read_file'],
        isolationMode: (candidate.isolationMode as any) || 'direct',
        passiveInspectionEnabled: Boolean(candidate.passiveInspectionEnabled),
        posture: (candidate.posture as any) || { caution: 0.5, directness: 0.8 }
      })
      persona = aggregate.toJSON()
    }

    const saveResult = await saveBot(persona)
    if (!saveResult.ok || !saveResult.persona) {
      return { ok: false, error: saveResult.error || 'Failed to save imported persona' }
    }

    $activeBotId.set(saveResult.persona.id)
    return { ok: true, persona: saveResult.persona }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    $botOperationError.set(message)
    return { ok: false, error: message }
  }
}

