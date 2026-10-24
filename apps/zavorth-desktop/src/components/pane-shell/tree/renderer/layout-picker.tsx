import { useStore } from '@nanostores/react'
import { type ReactNode, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Input } from '@/components/ui/input'
import { useContributions } from '@/contrib/react/use-contributions'
import type { Contribution } from '@/contrib/types'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

import type { LayoutNode } from '../model'
import { isLayoutNode } from '../model'
import { applyLayoutPreset, deleteUserPreset, isUserPreset, LAYOUTS_AREA, saveCurrentLayoutAs } from '../presets'
import { $activePresetId } from '../store'
import { $zoneEditorOpen } from '../zone-editor'

function TreeThumbnail({ node }: { node: LayoutNode }) {
  if (node.type === 'group') {
    return (
      <div
        className="min-h-0 min-w-0 flex-1 rounded-[2px]"
        style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)' }}
      />
    )
  }

  return (
    <div className={cn('flex min-h-0 min-w-0 flex-1 gap-px', node.orientation === 'row' ? 'flex-row' : 'flex-col')}>
      {node.children.map((child, idx) => (
        <div
          className="flex min-h-0 min-w-0"
          key={child.id}
          style={{ flex: `${node.weights[idx]} ${node.weights[idx]} 0px` }}
        >
          <TreeThumbnail node={child} />
        </div>
      ))}
    </div>
  )
}

function PickerSectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-(--ui-text-quaternary)">
      {children}
    </span>
  )
}

function PresetCard({ preset }: { preset: Contribution }) {
  const { t } = useI18n()
  const activePresetId = useStore($activePresetId)
  const layoutTree = isLayoutNode(preset.data) ? preset.data : null

  if (!layoutTree) {
    return null
  }

  const isSelected = preset.id === activePresetId

  return (
    <div className="group/preset relative">
      <button
        className={cn(
          'flex w-full flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-colors',
          isSelected
            ? 'border-(--ui-accent) bg-(--ui-row-active-background)'
            : 'border-(--ui-stroke-secondary) hover:border-(--ui-stroke-primary) hover:bg-(--ui-row-hover-background)'
        )}
        onClick={() => applyLayoutPreset(preset.id, layoutTree)}
        type="button"
      >
        <div className="flex h-12 w-full">
          <TreeThumbnail node={layoutTree} />
        </div>
        <span
          className={cn(
            'truncate text-[0.68rem] font-medium',
            isSelected ? 'text-foreground' : 'text-muted-foreground/80'
          )}
        >
          {preset.title ?? preset.id}
        </span>
      </button>
      {isUserPreset(preset.id) && (
        <button
          aria-label={t.zones.deletePreset(preset.title ?? preset.id)}
          className="absolute right-1 top-1 z-10 grid size-5 place-items-center rounded-md bg-(--ui-bg-elevated) text-(--ui-text-tertiary) opacity-0 transition-opacity hover:bg-(--ui-control-hover-background) hover:text-foreground focus-visible:opacity-100 group-hover/preset:opacity-100"
          onClick={() => deleteUserPreset(preset.id)}
          onPointerDown={e => e.stopPropagation()}
          type="button"
        >
          <Codicon name="close" size="0.7rem" />
        </button>
      )}
    </div>
  )
}

export function LayoutPicker() {
  const { t } = useI18n()
  const availablePresets = useContributions(LAYOUTS_AREA)
  const [customPresetName, setCustomPresetName] = useState('')
  const [isSavingInProgress, setIsSavingInProgress] = useState(false)

  const defaultTemplates = availablePresets.filter(p => !isUserPreset(p.id) && isLayoutNode(p.data))
  const customTemplates = availablePresets.filter(p => isUserPreset(p.id) && isLayoutNode(p.data))

  const handleCommitSave = (): void => {
    const trimmed = customPresetName.trim()
    if (!trimmed) {
      return
    }

    saveCurrentLayoutAs(trimmed)
    setCustomPresetName('')
    setIsSavingInProgress(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <PickerSectionLabel>{t.zones.templates}</PickerSectionLabel>
        <div className="grid grid-cols-4 gap-2">
          {defaultTemplates.map(item => (
            <PresetCard key={`${item.source ?? 'core'}:${item.id}`} preset={item} />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <PickerSectionLabel>{t.zones.custom}</PickerSectionLabel>
        {customTemplates.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {customTemplates.map(item => (
              <PresetCard key={`${item.source ?? 'core'}:${item.id}`} preset={item} />
            ))}
          </div>
        )}
        <Button
          className="h-8 w-full justify-center gap-1.5 border border-dashed border-(--ui-stroke-secondary) text-muted-foreground hover:border-(--ui-stroke-primary) hover:text-foreground"
          onClick={() => $zoneEditorOpen.set(true)}
          size="sm"
          variant="ghost"
        >
          <Codicon name="add" size="0.875rem" />
          {t.zones.newGridLayout}
        </Button>
      </section>

      {isSavingInProgress ? (
        <form
          className="flex items-center gap-1.5"
          onSubmit={e => {
            e.preventDefault()
            handleCommitSave()
          }}
        >
          <Input
            autoFocus
            className="h-7 flex-1 text-xs"
            onChange={e => setCustomPresetName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                setIsSavingInProgress(false)
                setCustomPresetName('')
              }
            }}
            placeholder={t.zones.nameLayoutPlaceholder}
            value={customPresetName}
          />
          <Button disabled={!customPresetName.trim()} size="sm" type="submit" variant="outline">
            {t.common.save}
          </Button>
          <Button onClick={() => setIsSavingInProgress(false)} size="sm" variant="ghost">
            {t.common.cancel}
          </Button>
        </form>
      ) : (
        <button
          className="flex items-center gap-1.5 self-start text-xs text-muted-foreground/80 transition-colors hover:text-foreground"
          onClick={() => setIsSavingInProgress(true)}
          type="button"
        >
          <Codicon name="save" size="0.8125rem" />
          {t.zones.saveCurrentAs}
        </button>
      )}
    </div>
  )
}
