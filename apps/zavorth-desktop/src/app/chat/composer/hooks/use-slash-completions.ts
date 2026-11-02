import type { Unstable_TriggerAdapter, Unstable_TriggerItem } from '@assistant-ui/core'
import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useMemo } from 'react'

import type { ZavorthGateway } from '@/zavorth'
import { sessionTitle } from '@/lib/chat-runtime'
import {
  type CommandsCatalogLike,
  desktopOutputStyleSlashCompletions,
  desktopSkinSlashCompletions,
  desktopSlashDescription,
  type DesktopThemeCommandOption,
  filterDesktopCommandsCatalog,
  isDesktopSlashExtensionCommand,
  isDesktopSlashSuggestion,
  rankSkillCommands,
  slashCompletionGroup
} from '@/lib/desktop-slash-commands'
import { $slashCompletionsEpoch, cachedSlashCompletion, hasCachedSlashCompletion } from '@/lib/slash-completion-cache'
import { normalize } from '@/lib/text'
import { $sessions } from '@/store/session'
import { getSlashCommands, getCommand } from '@zavorth/shared/command-registry'

import type { CompletionEntry, CompletionPayload } from './use-live-completion-adapter'
import { useLiveCompletionAdapter } from './use-live-completion-adapter'

interface SlashItemMetadata extends Record<string, string> {
  command: string
  display: string
  meta: string
  group: string
  rawText: string
  /** Completion-action id; empty for ordinary insert-a-chip completions. */
  action: string
}

function textValue(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    return value
  }

  if (Array.isArray(value)) {
    return value
      .map(part => (Array.isArray(part) ? String(part[1] ?? '') : typeof part === 'string' ? part : ''))
      .join('')
      .trim()
  }

  return fallback
}

function commandText(value: string): string {
  return value.startsWith('/') ? value : `/${value}`
}

/** How many recent sessions to surface inline before the "Browse all…" entry. */
const SESSION_INLINE_LIMIT = 7

/** Live `/` completions backed by the gateway's `complete.slash` RPC, with local registry fallback. */
export function useSlashCompletions(options: {
  gateway: ZavorthGateway | null
  /** Desktop theme list — `/skin` is owned client-side, so its arg completions
   *  come from here, not the backend (whose skin list is CLI/TUI-only). */
  skinThemes?: DesktopThemeCommandOption[]
  activeSkin?: string
}): {
  adapter: Unstable_TriggerAdapter
  loading: boolean
} {
  const { gateway, skinThemes, activeSkin } = options
  const enabled = Boolean(gateway)
  const epoch = useStore($slashCompletionsEpoch)

  // Warm argument_mode before the first `/` so Space treats /review as text.
  useEffect(() => {
    if (!gateway) {
      return
    }

    void cachedSlashCompletion('catalog', () => gateway.request<CommandsCatalogLike>('commands.catalog'))
      .then(catalog => {
        filterDesktopCommandsCatalog(catalog)
      })
      .catch(() => {
        // Next keystroke retries; don't block the composer on a warm-up miss.
      })
  }, [gateway, epoch])

  const fetcher = useCallback(
    async (query: string): Promise<CompletionPayload> => {
      const text = `/${query}`

      // Client-side only completions (no gateway needed)
      const outputStyleArg = /^\/outputstyle\s+(.*)$/is.exec(text)
      if (outputStyleArg) {
        const items = desktopOutputStyleSlashCompletions(outputStyleArg[1] ?? '').map(entry => ({
          text: entry.text,
          display: entry.display,
          meta: entry.meta,
          group: 'Output Styles'
        })
        return { items, query }
      }

      const skinArg = /^\/skin\s+(.*)$/is.exec(text)
      if (skinArg && skinThemes) {
        const items = desktopSkinSlashCompletions(skinThemes, activeSkin ?? '', skinArg[1] ?? '').map(entry => ({
          text: entry.text,
          display: entry.display,
          meta: entry.meta,
          group: 'Themes'
        })
        return { items, query }
      }

      // /resume (and its aliases) completes recent sessions inline — the same
      // client-side list the picker overlay shows — instead of the backend
      // (whose /resume opens an interactive TUI picker we can't render here).
      const sessionArg = /^\/(?:resume|sessions|switch)\s+(.*)$/is.exec(text)
      if (sessionArg) {
        const needle = normalize(sessionArg[1])
        const matches = (
          needle
            ? $sessions.get().filter(session =>
                sessionTitle(session).toLowerCase().includes(needle) ||
                (session.preview ?? '').toLowerCase().includes(needle) ||
                session.id.toLowerCase().includes(needle)
              )
            : $sessions.get()
        ).slice(0, SESSION_INLINE_LIMIT)

        const items: CompletionEntry[] = matches.map(session => ({
          text: `/resume ${session.id}`,
          display: sessionTitle(session),
          meta: (session.preview ?? '').trim(),
          group: 'Sessions'
        })
        items.push({
          text: '/resume',
          display: 'Browse all sessions…',
          meta: '',
          group: 'Sessions',
          action: 'session-picker'
        })
        return { items, query }
      }

      // If no gateway, use local registry only
      if (!gateway) {
        const localCommands = getSlashCommands()
        const filtered = !query
          ? localCommands
          : localCommands.filter(cmd => cmd.toLowerCase().startsWith(query.toLowerCase()))

        const items: CompletionEntry[] = filtered.map(cmd => {
          const def = getCommand(cmd.slice(1))
          return {
            text: cmd,
            display: cmd,
            meta: def?.description ?? '',
            group: def?.category ?? 'Commands'
          }
        })
        return { items, query }
      }

      // Gateway available — merge gateway catalog with local registry
      try {
        if (!query) {
          const catalog = filterDesktopCommandsCatalog(
            await cachedSlashCompletion('catalog', () => gateway.request<CommandsCatalogLike>('commands.catalog'))
          )

          // Merge local registry commands into catalog
          const localSlashCommands = getSlashCommands()
          for (const cmd of localSlashCommands) {
            if (!catalog.pairs?.some(([c]) => c === cmd)) {
              const def = getCommand(cmd.slice(1))
              if (def) {
                catalog.pairs = catalog.pairs ?? []
                catalog.pairs.push([cmd, def.description])
              }
            }
            if (!catalog.categories?.some(c => c.name === 'Commands')) {
              catalog.categories = catalog.categories ?? []
              catalog.categories.unshift({ name: 'Commands', pairs: localSlashCommands.map(cmd => [cmd, getCommand(cmd.slice(1))?.description ?? '']) })
            }

            const sections = catalog.categories?.length ? catalog.categories : [{ name: '', pairs: catalog.pairs ?? [] }]
            const items = sections.flatMap<CompletionEntry>(section =>
              section.pairs.map(([command, meta]) => ({
                text: command,
                display: command,
                group: section.name || undefined,
                meta
              })
            )

            const categorized = new Set(items.map(item => item.text.toLowerCase()))
            const skillRows: CompletionEntry[] = []

            for (const [command, meta] of catalog.pairs ?? []) {
              if (!categorized.has(command.toLowerCase()) && isDesktopSlashExtensionCommand(command)) {
                skillRows.push({ text: command, display: command, group: 'Skills', meta })
              }
            }

            items.push(...rankSkillCommands(skillRows, catalog.skills, { pruneUnusedBuiltins: true }))
            return { items, query }
          }

        const result = await cachedSlashCompletion(`slash:${text.toLowerCase()}`, () =>
          gateway.request<{ items?: CompletionEntry[]; replace_from?: number }>('complete.slash', { text })
        )

        const replaceFrom = typeof result.replace_from === 'number' ? result.replace_from : 1
        const isArgCompletion = replaceFrom > 1
        const prefix = isArgCompletion ? text.slice(0, replaceFrom) : ''

        const decorated = (result.items ?? [])
          .map(item => {
            if (!isArgCompletion) return item
            const argText = typeof item.text === 'string' ? item.text : ''
            return { ...item, text: `${prefix}${argText}` }
          })
          .filter(item => isArgCompletion || isDesktopSlashSuggestion(item.text))
          .map(item => ({
            ...item,
            group: isArgCompletion ? 'Options' : slashCompletionGroup(item.text, item.kind),
            meta: isArgCompletion ? textValue(item.meta) : desktopSlashDescription(item.text, textValue(item.meta))
          ))

        const groupOrder = ['Commands', 'Skills', 'Options']
        if (isArgCompletion) return { items: decorated, query }

        const items = [...decorated].sort(
          (a, b) => groupOrder.indexOf(a.group ?? '') - groupOrder.indexOf(b.group ?? '')
        )
        return { items, query }
      } catch {
        // Fallback to local registry on gateway error
        const localCommands = getSlashCommands()
        const filtered = !query
          ? localCommands
          : localCommands.filter(cmd => cmd.toLowerCase().startsWith(query.toLowerCase()))
        const items: CompletionEntry[] = filtered.map(cmd => {
          const def = getCommand(cmd.slice(1))
          return {
            text: cmd,
            display: cmd,
            meta: def?.description ?? '',
            group: def?.category ?? 'Commands'
          }
        )
        return { items, query }
      }
    },
    [gateway, skinThemes, activeSkin]
  )

  const toItem = useCallback((entry: CompletionEntry, index: number): Unstable_TriggerItem => {
    const command = commandText(entry.text)
    const display = textValue(entry.display, commandText(entry.text))
    const meta = textValue(entry.meta)

    const metadata: SlashItemMetadata = {
      command,
      display,
      meta,
      group: textValue(entry.group),
      action: textValue(entry.action),
      // Provide rawText so zavorthDirectiveFormatter.serialize uses the
      // direct-insertion path instead of the legacy @type:id fallback.
      // Without this, the item.id (which includes a "|index" suffix for
      // trigger-adapter uniqueness) leaks into the serialized chip text
      // and the submitted command.
      rawText: command
    }

    return {
      id: `${entry.text}|${index}`,
      type: 'slash',
      label: display.startsWith('/') ? display.slice(1) : display,
      ...(meta ? { description: meta } : {}),
      metadata
    }
  }, [])

  // Mirrors the fetcher's branching: the `/skin` and `/resume` arg stages are
  // answered from client-side state, so they never wait on the network; every
  // other query is served from the completion cache when it's still warm.
  const isCached = useCallback(
    (query: string) => {
      const text = `/${query}`

      if ((skinThemes && /^\/skin\s+/is.test(text)) || /^\/(?:resume|sessions|switch)\s+/is.test(text)) {
        return true
      }

      return hasCachedSlashCompletion(query ? `slash:${text.toLowerCase()}` : 'catalog')
    },
    [skinThemes]
  )

  return useLiveCompletionAdapter({ enabled, epoch, fetcher, isCached, toItem })
}