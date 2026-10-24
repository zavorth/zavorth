import type { ITheme, Terminal } from '@xterm/xterm'
import type { CSSProperties } from 'react'

import { isMacPlatform } from '@/lib/platform'
import type { DesktopTerminalPalette } from '@/themes/types'

const DARK_TERMINAL_PALETTE: ITheme = {
  background: '#1e1e1e',
  black: '#000000',
  blue: '#2472c8',
  brightBlack: '#666666',
  brightBlue: '#3b8eea',
  brightCyan: '#29b8db',
  brightGreen: '#23d18b',
  brightMagenta: '#d670d6',
  brightRed: '#f14c4c',
  brightWhite: '#e5e5e5',
  brightYellow: '#f5f543',
  cursor: '#cccccc',
  cursorAccent: '#1e1e1e',
  cyan: '#11a8cd',
  foreground: '#cccccc',
  green: '#0dbc79',
  magenta: '#bc3fbc',
  red: '#cd3131',
  selectionBackground: '#264f7866',
  white: '#e5e5e5',
  yellow: '#e5e510'
}

const LIGHT_TERMINAL_PALETTE: ITheme = {
  background: '#ffffff',
  black: '#000000',
  blue: '#0451a5',
  brightBlack: '#666666',
  brightBlue: '#0451a5',
  brightCyan: '#0598bc',
  brightGreen: '#14ce14',
  brightMagenta: '#bc05bc',
  brightRed: '#cd3131',
  brightWhite: '#a5a5a5',
  brightYellow: '#b5ba00',
  cursor: '#333333',
  cursorAccent: '#ffffff',
  cyan: '#0598bc',
  foreground: '#333333',
  green: '#00bc00',
  magenta: '#bc05bc',
  red: '#cd3131',
  selectionBackground: '#add6ff80',
  white: '#555555',
  yellow: '#949800'
}

export function terminalTheme(mode: 'light' | 'dark', customPalette?: DesktopTerminalPalette): ITheme {
  const basePalette = mode === 'dark' ? DARK_TERMINAL_PALETTE : LIGHT_TERMINAL_PALETTE

  if (!customPalette) {
    return basePalette
  }

  const composedPalette = { ...basePalette } as Record<string, string>

  for (const [slotKey, colorValue] of Object.entries(customPalette)) {
    if (colorValue) {
      composedPalette[slotKey] = colorValue
    }
  }

  return composedPalette as ITheme
}

export function resolveSurfaceColor(fallbackColor: string): string {
  if (typeof document === 'undefined' || !document.body) {
    return fallbackColor
  }

  const probeElement = document.createElement('span')
  probeElement.style.cssText =
    'position:absolute;visibility:hidden;pointer-events:none;background-color:var(--ui-terminal-surface-background)'
  document.body.appendChild(probeElement)
  const resolvedColor = getComputedStyle(probeElement).backgroundColor
  probeElement.remove()

  return resolvedColor && resolvedColor !== 'rgba(0, 0, 0, 0)' ? resolvedColor : fallbackColor
}

export { isMacPlatform }

export function terminalSelectionLabel(
  terminalInstance: Terminal,
  shellIdentifier: string,
  selectedText: string
): string {
  const selectionPosition = terminalInstance.getSelectionPosition()

  if (selectionPosition) {
    return selectionPosition.start.y === selectionPosition.end.y
      ? `${shellIdentifier}:${selectionPosition.start.y}`
      : `${shellIdentifier}:${selectionPosition.start.y}-${selectionPosition.end.y}`
  }

  const lineCount = Math.max(1, selectedText.trim().split(/\r?\n/).length)
  return `${shellIdentifier}:${lineCount} line${lineCount === 1 ? '' : 's'}`
}

export function terminalSelectionAnchor(hostContainer: HTMLDivElement): CSSProperties | null {
  const targetSelectionBox = Array.from(hostContainer.querySelectorAll<HTMLElement>('.xterm-selection div'))
    .map(element => element.getBoundingClientRect())
    .filter(box => box.width > 0 && box.height > 0)
    .at(-1)

  if (!targetSelectionBox) {
    return null
  }

  const hostBoundingBox = hostContainer.getBoundingClientRect()
  const minimumButtonWidth = 128
  const computedLeft = Math.min(
    Math.max(targetSelectionBox.left - hostBoundingBox.left, 8),
    Math.max(8, hostContainer.clientWidth - minimumButtonWidth - 8)
  )
  const computedTop = Math.min(
    Math.max(targetSelectionBox.bottom - hostBoundingBox.top + 4, 8),
    Math.max(8, hostContainer.clientHeight - 34)
  )

  return { left: computedLeft, top: computedTop }
}
