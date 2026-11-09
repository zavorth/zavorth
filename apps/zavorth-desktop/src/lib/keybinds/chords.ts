import { isMacPlatform } from '@/lib/platform'

export function isComposerChord(event: KeyboardEvent): boolean {
  const modifier = isMacPlatform() ? event.metaKey : event.ctrlKey
  return Boolean(modifier && !event.shiftKey && event.key.toLowerCase() === 'l')
}
