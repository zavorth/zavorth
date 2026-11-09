/**
 * HUD privacy preferences.
 *
 * The transcript mask ("redaction") toggle: while ON, the HUD band renders its
 * message text as glyph bullets instead of words (see the `[data-hud-redact]`
 * rules in styles.css). The mask is a presentation concern of this window
 * only, so it persists in the renderer's own storage like the voice prefs —
 * default OFF, because a HUD nobody can read is worse than a HUD someone
 * glanced at.
 */

import { atom } from 'nanostores'

import { persistBoolean, storedBoolean } from '@/lib/storage'

const HUD_REDACT_KEY = 'zavorth.hud.redact_transcript'

/** Whether the HUD transcript band renders masked. Defaults OFF. */
export const $hudRedactTranscript = atom<boolean>(storedBoolean(HUD_REDACT_KEY, false))

/** Persist the choice so the next HUD window opens the way this one ended. */
export function setHudRedactTranscript(enabled: boolean): void {
  persistBoolean(HUD_REDACT_KEY, enabled)
  $hudRedactTranscript.set(enabled)
}
