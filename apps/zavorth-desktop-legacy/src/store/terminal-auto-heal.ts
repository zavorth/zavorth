import { atom } from 'nanostores'
import type { TerminalFailure } from '../domain/workbench/terminal/TerminalFailureTypes'
import { AutoHealDispatcher } from '../domain/workbench/terminal/AutoHealDispatcher'
import { startGhostInspection } from './ghost-streamer'

export const $activeTerminalFailure = atom<TerminalFailure | null>(null)
export const $isAutoHealing = atom<boolean>(false)

const dispatcher = new AutoHealDispatcher()

export function reportTerminalFailure(failure: TerminalFailure): void {
  $activeTerminalFailure.set(failure)
}

export function dismissTerminalFailure(): void {
  $activeTerminalFailure.set(null)
  $isAutoHealing.set(false)
}

export function triggerAutoHeal(
  failure?: TerminalFailure | null,
  onNavigateToComposer?: (text: string) => void
): void {
  const targetFailure = failure ?? $activeTerminalFailure.get()
  if (!targetFailure) {
    return
  }

  $isAutoHealing.set(true)
  const payload = dispatcher.createAutoHealPayload(targetFailure)

  if (payload.targetFile) {
    startGhostInspection(payload.targetFile, { startLine: 1, endLine: 20 }, 'Auto-healing terminal failure...')
  }

  if (onNavigateToComposer) {
    onNavigateToComposer(payload.prompt)
  }

  // Auto-dismiss the banner once initiated
  $activeTerminalFailure.set(null)
}

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__zavorthReportTerminalFailure = reportTerminalFailure
  ;(window as unknown as Record<string, unknown>).__zavorthDismissTerminalFailure = dismissTerminalFailure
}
