import type { ReadableAtom } from 'nanostores'
import type { PointerEvent as ReactPointerEvent, ReactElement, ReactNode } from 'react'

import { registerPaneCloser, removeTreePane, treePanesWithPrefix } from '@/components/pane-shell/tree/store'
import type { MenuKit } from '@/components/ui/actions-menu'
import { registry } from '@/contrib/registry'
import type { TileDock } from '@/store/session-states'

export interface PaneMirror<T> {
  source: ReadableAtom<T[]>
  also?: ReadableAtom<unknown>[]
  key: (tile: T) => string
  prefix: string
  dir?: (tile: T) => TileDock | undefined
  anchor?: (tile: T) => string | undefined
  before?: (tile: T) => string | null | undefined
  minWidth: string
  title: (key: string) => string
  tabLead?: (key: string) => ReactNode
  tabTitle?: (key: string) => ReactNode
  newTab?: (key: string) => (() => void) | undefined
  render: (key: string) => ReactNode
  tabMenuPrefix?: (key: string) => ((kit: MenuKit) => ReactNode) | undefined
  tabWrap?: (key: string, tab: ReactElement) => ReactNode
  tabDrag?: (key: string, event: ReactPointerEvent<HTMLElement>, onTap: () => void) => boolean
  close: (key: string) => void
}

export function paneMirror<T>(config: PaneMirror<T>): () => void {
  const activeEntries = new Map<string, { dispose: () => void; title: string }>()

  const buildPaneIdentifier = (key: string) => `${config.prefix}:${key}`

  const synchronizePanes = () => {
    const currentTiles = config.source.get()
    const wantedTileKeys = new Set(currentTiles.map(config.key))

    for (const tile of currentTiles) {
      const tileKey = config.key(tile)
      const currentTitle = config.title(tileKey)
      const existingEntry = activeEntries.get(tileKey)

      if (existingEntry && existingEntry.title === currentTitle) {
        continue
      }

      const paneId = buildPaneIdentifier(tileKey)

      const dispose = registry.register({
        area: 'panes',
        data: {
          dock: {
            before: config.before?.(tile),
            pane: config.anchor?.(tile) ?? 'workspace',
            pos: config.dir?.(tile) ?? 'right'
          },
          minWidth: config.minWidth,
          newTab: config.newTab?.(tileKey),
          placement: 'main',
          tabDrag: config.tabDrag
            ? (event: ReactPointerEvent<HTMLElement>, onTap: () => void) =>
                config.tabDrag!(tileKey, event, onTap)
            : undefined,
          tabLead: config.tabLead ? () => config.tabLead!(tileKey) : undefined,
          tabMenuPrefix: config.tabMenuPrefix?.(tileKey),
          tabTitle: config.tabTitle ? () => config.tabTitle!(tileKey) : undefined,
          tabWrap: config.tabWrap ? (tab: ReactElement) => config.tabWrap!(tileKey, tab) : undefined
        },
        id: paneId,
        render: () => config.render(tileKey),
        title: currentTitle
      })

      activeEntries.set(tileKey, { dispose, title: currentTitle })

      if (!existingEntry) {
        registerPaneCloser(paneId, () => config.close(tileKey))
      }
    }

    for (const [key, entry] of activeEntries) {
      if (!wantedTileKeys.has(key)) {
        entry.dispose()
        activeEntries.delete(key)
        removeTreePane(buildPaneIdentifier(key))
      }
    }

    const namespacePrefix = `${config.prefix}:`
    for (const paneIdentifier of treePanesWithPrefix(namespacePrefix)) {
      const parsedKey = paneIdentifier.slice(namespacePrefix.length)
      if (!wantedTileKeys.has(parsedKey)) {
        removeTreePane(paneIdentifier)
      }
    }
  }

  return () => {
    synchronizePanes()
    config.source.listen(synchronizePanes)
    config.also?.forEach(atom => atom.listen(synchronizePanes))
  }
}
