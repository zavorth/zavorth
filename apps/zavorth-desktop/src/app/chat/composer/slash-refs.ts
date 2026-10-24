import type { SlashChipKind } from '@/components/assistant-ui/directive-text'
import {
  desktopSlashCommandArgumentMode,
  isDesktopSlashCommand,
  resolveDesktopCommand
} from '@/lib/desktop-slash-commands'

const SLASH_COMMAND_RE = /(?<=^|\s)\/([a-zA-Z][\w-]*)(?![\w-]*\/)/g

export interface SlashCommandMatch {
  command: string
  end: number
  kind: SlashChipKind
  start: number
}

export interface SlashCommandScanOptions {
  boundaryBefore?: boolean
  trailingCommitted?: boolean
}

function chippableKind(command: string): SlashChipKind | null {
  if (!isDesktopSlashCommand(command) || desktopSlashCommandArgumentMode(command) !== null) {
    return null
  }

  return resolveDesktopCommand(command) ? 'command' : 'skill'
}

export function slashCommandMatches(text: string, options: SlashCommandScanOptions = {}): SlashCommandMatch[] {
  const { boundaryBefore = true, trailingCommitted = false } = options

  if (!text.includes('/')) {
    return []
  }

  const matches: SlashCommandMatch[] = []

  for (const match of text.matchAll(SLASH_COMMAND_RE)) {
    const start = match.index ?? 0
    const command = match[0]
    const end = start + command.length
    const after = text[end]

    if (after === undefined ? !trailingCommitted : !/\s/.test(after)) {
      continue
    }

    const invocation = start === 0

    if (invocation && !boundaryBefore) {
      continue
    }

    const kind = chippableKind(command)

    if (kind && (invocation || kind === 'skill')) {
      matches.push({ command, end, kind, start })
    }
  }

  return matches
}
