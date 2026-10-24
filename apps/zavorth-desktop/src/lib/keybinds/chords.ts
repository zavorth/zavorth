import { isMacPlatform } from '@/lib/platform'

export function isComposerChord(event: KeyboardEvent): boolean {
  const isPrimaryMod = isMacPlatform() ? event.metaKey : event.ctrlKey
  return Boolean(isPrimaryMod && !event.shiftKey && event.key.toLowerCase() === 'l')
}
