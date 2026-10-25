import { atom } from 'nanostores'

export type ModCategory = 'transcript_cleaner' | 'architecture_formatter' | 'context_pruner' | 'prompt_refiner'

export interface InputModDefinition {
  id: string
  label: string
  description: string
  category: ModCategory
  defaultEnabled: boolean
  transform: (input: string) => string
}

export const BUILTIN_INPUT_MODS: readonly InputModDefinition[] = [
  {
    id: 'transcript_denoiser',
    label: 'Transcript De-noiser',
    description: 'Cleans up spoken transcription filler, stutters, and rambling repetitions into clear prose',
    category: 'transcript_cleaner',
    defaultEnabled: true,
    transform: (text: string): string => {
      // Clean speech-to-text verbal ticks and conversational stumbles
      const cleaned = text
        .replace(/\b(uh+|um+|err+|tipo assim|sabe|né|então né)\b/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim()
      return cleaned
    }
  },
  {
    id: 'architecture_spec_normalizer',
    label: 'Architecture Normalizer',
    description: 'Structures technical requests with clear boundaries, invariants, and edge cases',
    category: 'architecture_formatter',
    defaultEnabled: false,
    transform: (text: string): string => {
      if (text.length < 20 || text.includes('ARCHITECTURAL REQUIREMENT:')) {
        return text
      }
      return `ARCHITECTURAL REQUIREMENT:\n${text}\n\n[Invariants: Strict typing, zero dead code, verify edge cases before completion]`
    }
  },
  {
    id: 'prompt_refiner',
    label: 'Prompt Refiner',
    description: 'Trims trailing whitespace, deduplicates repeated punctuation, and standardizes bullet structures',
    category: 'prompt_refiner',
    defaultEnabled: true,
    transform: (text: string): string => {
      return text
        .replace(/[!?]{2,}/g, '?')
        .replace(/(\n\s*){3,}/g, '\n\n')
        .trim()
    }
  }
]

const STORAGE_KEY = 'zavorth_input_mods_state'

export const $activeInputMods = atom<Record<string, boolean>>({
  transcript_denoiser: true,
  architecture_spec_normalizer: false,
  prompt_refiner: true
})

export function isModEnabled(modId: string): boolean {
  const current = $activeInputMods.get()
  return Boolean(current[modId])
}

export function setModEnabled(modId: string, enabled: boolean): void {
  const current = $activeInputMods.get()
  const updated = {
    ...current,
    [modId]: enabled
  }
  $activeInputMods.set(updated)

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    }
  } catch {
    // Ignore storage write errors
  }
}

export function toggleModEnabled(modId: string): boolean {
  const next = !isModEnabled(modId)
  setModEnabled(modId, next)
  return next
}

/**
 * Runs active input mods pipeline sequentially across draft text.
 */
export function applyInputModsPipeline(rawText: string): {
  text: string
  modified: boolean
  appliedMods: string[]
} {
  let currentText = rawText
  const appliedMods: string[] = []

  for (const mod of BUILTIN_INPUT_MODS) {
    if (isModEnabled(mod.id)) {
      const transformed = mod.transform(currentText)
      if (transformed !== currentText) {
        currentText = transformed
        appliedMods.push(mod.id)
      }
    }
  }

  return {
    text: currentText,
    modified: appliedMods.length > 0,
    appliedMods
  }
}
