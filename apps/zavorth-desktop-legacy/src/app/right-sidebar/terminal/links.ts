import { WebLinksAddon } from '@xterm/addon-web-links'
import type { ILinkHandler } from '@xterm/xterm'
import { openLink } from '@/lib/external-link'
import { isMacPlatform } from './selection'

export function isTerminalLinkActivation(
  event: Pick<MouseEvent, 'ctrlKey' | 'metaKey'>,
  isMac = isMacPlatform()
): boolean {
  return isMac ? event.metaKey : event.ctrlKey
}

const handleLinkActivation = (event: MouseEvent, uri: string): void => {
  if (isTerminalLinkActivation(event)) {
    openLink(uri, { native: event.shiftKey })
  }
}

export const terminalLinkHandler: ILinkHandler = {
  activate: handleLinkActivation
}

export const terminalWebLinksAddon = (): WebLinksAddon =>
  new WebLinksAddon(handleLinkActivation)
