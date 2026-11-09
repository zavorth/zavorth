import type { SlashChipKind } from '@/components/assistant-ui/directive-text'
import {
  desktopSlashCommandArgumentMode,
  isDesktopSlashCommand,
  resolveDesktopCommand
} from '@/lib/desktop-slash-commands'

const SLASH_COMMAND_DISCOVERY_REGEX = /(?<=^|\s)\/([a-zA-Z][\w-]*)(?![\w-]*\/)/g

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

export class SlashCommandBoundaryScanner {
  public static resolveTokenChipKind(command: string): SlashChipKind | null {
    if (!isDesktopSlashCommand(command) || desktopSlashCommandArgumentMode(command) !== null) {
      return null
    }

    return resolveDesktopCommand(command) ? 'command' : 'skill'
  }

  public static scanTextForCommandPills(
    sourceText: string,
    options: SlashCommandScanOptions = {}
  ): SlashCommandMatch[] {
    const { boundaryBefore = true, trailingCommitted = false } = options

    if (!sourceText.includes('/')) {
      return []
    }

    const discoveredMatches: SlashCommandMatch[] = []

    for (const match of sourceText.matchAll(SLASH_COMMAND_DISCOVERY_REGEX)) {
      const matchStart = match.index ?? 0
      const matchedCommand = match[0]
      const matchEnd = matchStart + matchedCommand.length
      const trailingChar = sourceText[matchEnd]

      const hasValidBoundary = trailingChar === undefined ? trailingCommitted : /\s/.test(trailingChar)
      if (!hasValidBoundary) {
        continue
      }

      const isRootInvocation = matchStart === 0
      if (isRootInvocation && !boundaryBefore) {
        continue
      }

      const chipKind = this.resolveTokenChipKind(matchedCommand)
      if (chipKind && (isRootInvocation || chipKind === 'skill')) {
        discoveredMatches.push({
          command: matchedCommand,
          end: matchEnd,
          kind: chipKind,
          start: matchStart
        })
      }
    }

    return discoveredMatches
  }
}

export const slashCommandMatches = (
  text: string,
  options: SlashCommandScanOptions = {}
): SlashCommandMatch[] => SlashCommandBoundaryScanner.scanTextForCommandPills(text, options)
