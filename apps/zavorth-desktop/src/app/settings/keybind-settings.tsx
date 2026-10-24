import { useStore } from '@nanostores/react'
import { useMemo, useState } from 'react'

import { Codicon } from '@/components/ui/codicon'
import { DisclosureCaret } from '@/components/ui/disclosure-caret'
import { Kbd, KbdCombo } from '@/components/ui/kbd'
import { SearchField } from '@/components/ui/search-field'
import { Tip } from '@/components/ui/tooltip'
import { useContributions } from '@/contrib/react/use-contributions'
import { useI18n } from '@/i18n'
import {
  allKeybindActions,
  KEYBIND_CATEGORIES,
  KEYBIND_PANEL_ACTION,
  KEYBIND_READONLY,
  type KeybindActionMeta,
  type KeybindReadonly,
  KEYBINDS_AREA
} from '@/lib/keybinds/actions'
import { formatCombo } from '@/lib/keybinds/combo'
import { arraysEqual } from '@/lib/storage'
import {
  $bindings,
  $capture,
  beginCapture,
  bindingsFor,
  conflictsFor,
  endCapture,
  resetAllBindings,
  resetBinding
} from '@/store/keybinds'

import { SettingsContent } from './primitives'

export function KeybindSettings() {
  const { t } = useI18n()
  const keybindRegistry = useStore($bindings)
  const strings = t.keybinds
  const [collapsedSections, setCollapsedSections] = useState<ReadonlySet<string>>(new Set())
  const activeContributions = useContributions(KEYBINDS_AREA)
  const completeActionList = allKeybindActions(activeContributions)
  const [searchFilter, setSearchFilter] = useState('')

  const activePanelChord = keybindRegistry[KEYBIND_PANEL_ACTION]?.[0]

  const handleToggleCategory = (catName: string) =>
    setCollapsedSections(previous => {
      const updated = new Set(previous)
      if (updated.has(catName)) {
        updated.delete(catName)
      } else {
        updated.add(catName)
      }
      return updated
    })

  const hasSearchQuery = searchFilter.trim().length > 0

  const filteredActionList = useMemo(() => {
    if (!hasSearchQuery) {
      return null
    }

    const lowerQuery = searchFilter.toLowerCase()

    return completeActionList.filter(item => {
      if (item.id === KEYBIND_PANEL_ACTION) {
        return false
      }

      const localizedTitle = strings.actions[item.id] ?? item.id
      return localizedTitle.toLowerCase().includes(lowerQuery) || item.id.includes(lowerQuery)
    })
  }, [completeActionList, hasSearchQuery, searchFilter, strings.actions])

  const filteredReadonlyList = useMemo(() => {
    if (!hasSearchQuery) {
      return null
    }

    const lowerQuery = searchFilter.toLowerCase()

    return KEYBIND_READONLY.filter(shortcut => {
      const localizedTitle = strings.actions[shortcut.id] ?? shortcut.id
      return localizedTitle.toLowerCase().includes(lowerQuery) || shortcut.id.includes(lowerQuery)
    })
  }, [hasSearchQuery, searchFilter, strings.actions])

  return (
    <SettingsContent>
      <div className="flex items-center justify-between gap-3 pb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{strings.title}</h2>
          <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
            {strings.subtitle(activePanelChord ? formatCombo(activePanelChord) : '')}
          </p>
        </div>
        <button
          className="flex shrink-0 items-center gap-1 rounded-md text-[0.72rem] text-muted-foreground hover:text-foreground"
          onClick={resetAllBindings}
          type="button"
        >
          <Codicon name="discard" size="0.8125rem" />
          {strings.resetAll}
        </button>
      </div>

      <div className="pb-3">
        <SearchField
          aria-label={strings.search}
          containerClassName="w-full"
          onChange={setSearchFilter}
          placeholder={strings.search}
          value={searchFilter}
        />
      </div>

      {hasSearchQuery ? (
        <div className="px-2 py-1.5">
          {filteredActionList?.length === 0 && filteredReadonlyList?.length === 0 ? (
            <p className="px-2.5 py-4 text-center text-[0.82rem] text-muted-foreground">—</p>
          ) : (
            <>
              {filteredActionList?.map(act => (
                <KeybindActionRow action={act} key={act.id} />
              ))}
              {filteredReadonlyList?.map(ro => (
                <KeybindReadonlyRow key={ro.id} shortcut={ro} />
              ))}
            </>
          )}
        </div>
      ) : (
        <div className="px-2 py-1.5">
          {KEYBIND_CATEGORIES.map(category => {
            const actionsInCategory = completeActionList.filter(
              act => act.category === category && act.id !== KEYBIND_PANEL_ACTION
            )

            const readonlyInCategory = KEYBIND_READONLY.filter(ro => ro.category === category)

            if (actionsInCategory.length === 0 && readonlyInCategory.length === 0) {
              return null
            }

            const isSectionOpen = !collapsedSections.has(category)

            return (
              <section key={category}>
                <CategorySectionHeader
                  label={strings.categories[category] ?? category}
                  onToggle={() => handleToggleCategory(category)}
                  open={isSectionOpen}
                />
                {isSectionOpen && actionsInCategory.map(act => <KeybindActionRow action={act} key={act.id} />)}
                {isSectionOpen && readonlyInCategory.map(ro => <KeybindReadonlyRow key={ro.id} shortcut={ro} />)}
              </section>
            )
          })}
        </div>
      )}
    </SettingsContent>
  )
}

interface CategorySectionHeaderProps {
  readonly label: string
  readonly onToggle: () => void
  readonly open: boolean
}

function CategorySectionHeader({ label, onToggle, open }: CategorySectionHeaderProps) {
  return (
    <button
      className="group/kbd-cat flex w-fit min-w-0 items-center gap-1 px-2.5 pb-1 pt-3 text-left leading-none"
      onClick={onToggle}
      type="button"
    >
      <span className="min-w-0 truncate text-[0.64rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">
        {label}
      </span>
      <DisclosureCaret
        className="text-(--ui-text-tertiary) opacity-0 transition group-hover/kbd-cat:opacity-100"
        open={open}
        size="0.6875rem"
      />
    </button>
  )
}

function KeybindActionRow({ action }: { readonly action: KeybindActionMeta }) {
  const { t } = useI18n()
  const strings = t.keybinds
  const bindingsState = useStore($bindings)
  const activeCaptureId = useStore($capture)

  const registeredCombos = bindingsFor(action.id, bindingsState)
  const isCapturing = activeCaptureId === action.id
  const displayLabel = strings.actions[action.id] ?? action.label ?? action.id
  const matchesDefault = arraysEqual(registeredCombos, [...action.defaults])

  const detectedConflict = registeredCombos
    .flatMap(combo => conflictsFor(action.id, combo).map(other => strings.actions[other] ?? other))
    .find(Boolean)

  return (
    <div className="group flex items-center gap-2.5 rounded-lg px-2.5 py-1 transition-colors hover:bg-(--chrome-action-hover)">
      <span className="min-w-0 flex-1 truncate text-[0.82rem] text-foreground/90">{displayLabel}</span>

      {detectedConflict && (
        <span
          className="flex size-4 items-center justify-center text-amber-500/90"
          title={strings.conflictWith(detectedConflict)}
        >
          <Codicon name="warning" size="0.8125rem" />
        </span>
      )}

      <Tip label={strings.rebind}>
        <button
          aria-label={strings.rebind}
          className="flex shrink-0 items-center gap-1 rounded-lg outline-none"
          onClick={() => (isCapturing ? endCapture() : beginCapture(action.id))}
          type="button"
        >
          {isCapturing ? (
            <Kbd variant="capturing">{strings.pressKey}</Kbd>
          ) : registeredCombos.length > 0 ? (
            registeredCombos.map(combo => <KbdCombo combo={combo} key={combo} />)
          ) : (
            <Kbd variant="ghost">{strings.set}</Kbd>
          )}
        </button>
      </Tip>

      {matchesDefault ? (
        <span aria-hidden className="size-6 shrink-0" />
      ) : (
        <Tip label={strings.reset}>
          <button
            aria-label={strings.reset}
            className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground/70 opacity-0 transition-all hover:bg-(--ui-control-active-background) hover:text-foreground group-hover:opacity-100"
            onClick={() => resetBinding(action.id)}
            type="button"
          >
            <Codicon name="discard" size="0.8125rem" />
          </button>
        </Tip>
      )}
    </div>
  )
}

function KeybindReadonlyRow({ shortcut }: { readonly shortcut: KeybindReadonly }) {
  const { t } = useI18n()
  const strings = t.keybinds
  const title = strings.actions[shortcut.id] ?? shortcut.id

  return (
    <div className="flex items-center gap-2.5 rounded-lg px-2.5 py-1">
      <span className="min-w-0 flex-1 truncate text-[0.82rem] text-foreground/75">{title}</span>
      <div className="flex shrink-0 items-center gap-1">
        {shortcut.keys.map(key => (
          <KbdCombo combo={key} key={key} />
        ))}
      </div>
      <span aria-hidden className="size-6 shrink-0" />
    </div>
  )
}
