/**
 * HUD always-on-top — the renderer mirror of main's opt-in overlay z-order.
 *
 * Main owns the truth and the persistence (`hud-prefs.json`): the window
 * exists before any renderer does, so the pref must be readable at spawn time
 * without one. This store is the HUD window's cache of that answer — seeded
 * from main on mount, written through the bridge on toggle, and corrected to
 * whatever main replies (the same read-adopt-write contract as the quick-entry
 * settings). Default OFF: a window that floats over every other app is a
 * strong claim on the user's desktop, so the HUD starts as an ordinary window
 * until the row's pin toggle says otherwise.
 */

import { atom } from 'nanostores'

/** Mirror of main's persisted pref; main remains the authority. */
export const $hudAlwaysOnTop = atom<boolean>(false)

/** Seed the mirror from main's persisted truth. No-ops outside Electron. */
export async function loadHudAlwaysOnTop(): Promise<boolean> {
  const api = window.zavorthDesktop?.hud

  const on = api?.getAlwaysOnTop ? (await api.getAlwaysOnTop()).on === true : false

  $hudAlwaysOnTop.set(on)

  return on
}

/**
 * Flip the overlay z-order: paint optimistically, then adopt main's reply. A
 * rejected write rolls the mirror back so the toggle never claims a state the
 * window does not have.
 */
export async function setHudAlwaysOnTop(on: boolean): Promise<boolean> {
  const api = window.zavorthDesktop?.hud

  if (!api?.setAlwaysOnTop) {
    throw new Error('HUD always-on-top requires the Zavorth desktop bridge')
  }

  const previous = $hudAlwaysOnTop.get()

  $hudAlwaysOnTop.set(on)

  try {
    const result = await api.setAlwaysOnTop(on)

    $hudAlwaysOnTop.set(result.on === true)

    return result.on === true
  } catch (error) {
    $hudAlwaysOnTop.set(previous)

    throw error
  }
}
