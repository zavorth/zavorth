/**
 * modes.ts
 *
 * Nanostores reactive state management for Zavorth Modes on the Desktop surface.
 * Bridges natural language mode authoring, active mode selection, and surface events.
 */

import { atom } from 'nanostores'
import {
  ModeDraftBuilder,
  type ModeDraftSpec,
  type ModeSecurityTier,
  type ModeView
} from '../domain/modes'

export type { ModeDraftSpec, ModeSecurityTier, ModeView }

export const NATIVE_CORE_MODES: readonly ModeView[] = [
  {
    id: 'core/build',
    name: 'Build',
    description: 'Autonomous development, implementation, and code generation',
    source: 'core',
    version: 1,
    status: 'active',
    securityTier: 'workspace',
    ui: { color: '#3b82f6', icon: 'Hammer' }
  },
  {
    id: 'core/plan',
    name: 'Plan',
    description: 'Read-only research, architecture validation, and roadmap planning',
    source: 'core',
    version: 1,
    status: 'active',
    securityTier: 'read-only',
    ui: { color: '#10b981', icon: 'Compass' }
  },
  {
    id: 'core/compose',
    name: 'Compose',
    description: 'Rapid UI prototyping, widget generation, and visual layout crafting',
    source: 'core',
    version: 1,
    status: 'active',
    securityTier: 'workspace',
    ui: { color: '#8b5cf6', icon: 'Palette' }
  },
  {
    id: 'core/max',
    name: 'Max',
    description: 'Deep autonomous problem solving with elevated execution latitude',
    source: 'core',
    version: 1,
    status: 'active',
    securityTier: 'privileged',
    ui: { color: '#f59e0b', icon: 'Flame' }
  }
]

export const $currentMode = atom<string>('core/build')
export const $availableModes = atom<ModeView[]>([...NATIVE_CORE_MODES])
export const $activeModeDraft = atom<ModeDraftSpec | null>(null)
export const $isDraftActivating = atom<boolean>(false)

/**
 * Requests a new mode draft via natural language and sets it as the active draft.
 */
export function requestModeDraft(
  naturalLanguage: string,
  authorityCeiling?: ModeSecurityTier
): ModeDraftSpec {
  const draft = ModeDraftBuilder.buildDraft({
    naturalLanguage,
    authorityCeiling
  })
  $activeModeDraft.set(draft)
  return draft
}

/**
 * Approves and activates an active mode draft, registering it into available modes
 * and automatically switching the active mode.
 */
export async function approveAndActivateMode(draft: ModeDraftSpec): Promise<void> {
  $isDraftActivating.set(true)
  try {
    const newMode: ModeView = {
      id: draft.id,
      name: draft.name,
      description: draft.description,
      source: 'custom',
      version: 1,
      status: 'active',
      securityTier: draft.securityTier,
      ui: {
        color: draft.securityTier === 'read-only' ? '#10b981' : '#6366f1',
        icon: 'Sparkles'
      }
    }

    const currentList = $availableModes.get()
    const filtered = currentList.filter(m => m.id !== draft.id)
    $availableModes.set([...filtered, newMode])
    $currentMode.set(draft.id)
    $activeModeDraft.set(null)
  } finally {
    $isDraftActivating.set(false)
  }
}

/**
 * Discards the current in-flight mode draft.
 */
export function discardModeDraft(): void {
  $activeModeDraft.set(null)
}

/**
 * Switches the active mode.
 */
export function switchActiveMode(modeId: string): void {
  const exists = $availableModes.get().some(m => m.id === modeId)
  if (!exists) {
    throw new Error(`Mode "${modeId}" is not registered in available modes`)
  }
  $currentMode.set(modeId)
}

/**
 * Resets available modes and active mode to defaults (useful in tests).
 */
export function resetModesToDefault(): void {
  $availableModes.set([...NATIVE_CORE_MODES])
  $currentMode.set('core/build')
  $activeModeDraft.set(null)
  $isDraftActivating.set(false)
}

if (typeof window !== 'undefined') {
  ;(window as any).__zavorthRequestModeDraft = requestModeDraft
  ;(window as any).__zavorthApproveAndActivateMode = approveAndActivateMode
  ;(window as any).__zavorthSwitchActiveMode = switchActiveMode
}
