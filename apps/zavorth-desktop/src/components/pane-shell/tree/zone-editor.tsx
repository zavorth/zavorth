import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { registry } from '@/contrib/registry'
import { useI18n } from '@/i18n'
import { ESCAPE_PRIORITY, isTopEscapeLayer, pushEscapeLayer } from '@/lib/escape-layers'
import { startPointerDrag } from '@/lib/pointer-drag'
import { cn } from '@/lib/utils'

import {
  canSplit,
  doMerge,
  dragResizer,
  type GridLayout,
  type GridResizer,
  type GridZone,
  initColumns,
  initGrid,
  initPriorityGrid,
  initRows,
  mergeClosureIndices,
  modelToResizers,
  modelToZones,
  MULTIPLIER,
  splitZone
} from './grid-model'
import { gridIsTreeExpressible, gridToTree, type PanePlacementHint } from './grid-to-tree'
import { allPaneIds } from './model'
import { applyLayoutPreset, saveLayoutPresetTree } from './presets'
import { $layoutTree } from './store'

export const $zoneEditorOpen = atom(false)

const SPLIT_SNAP_INTERVAL = 50

const formatPercentage = (value: number): string => `${(value / MULTIPLIER) * 100}%`

interface SplitPreviewState {
  zoneIndex: number
  orientation: 'horizontal' | 'vertical'
  position: number
}

interface SelectionBounds {
  x0: number
  y0: number
  x1: number
  y1: number
}

interface ResizerMetrics {
  at: number
  from: number
  to: number
}

function computeResizerMetrics(resizer: GridResizer, zones: GridZone[]): ResizerMetrics {
  const involvedZones = [...resizer.negativeSideIndices, ...resizer.positiveSideIndices].map(
    idx => zones[idx]
  )

  if (resizer.orientation === 'horizontal') {
    return {
      at: zones[resizer.positiveSideIndices[0]].top,
      from: Math.min(...involvedZones.map(z => z.left)),
      to: Math.max(...involvedZones.map(z => z.right))
    }
  }

  return {
    at: zones[resizer.positiveSideIndices[0]].left,
    from: Math.min(...involvedZones.map(z => z.top)),
    to: Math.max(...involvedZones.map(z => z.bottom))
  }
}

export function ZoneEditor() {
  const { t } = useI18n()
  const isEditorOpen = useStore($zoneEditorOpen)
  const [gridLayout, setGridLayout] = useState<GridLayout>(() => initPriorityGrid(3))
  const [templateZonesCount, setTemplateZonesCount] = useState(3)
  const [isShiftPressed, setIsShiftPressed] = useState(false)
  const [splitPreview, setSplitPreview] = useState<SplitPreviewState | null>(null)
  const [selectionBox, setSelectionBox] = useState<SelectionBounds | null>(null)
  const [selectedZoneIndices, setSelectedZoneIndices] = useState<number[]>([])
  const [mergeAnchor, setMergeAnchor] = useState<{ x: number; y: number } | null>(null)
  const [layoutPresetName, setLayoutPresetName] = useState('')
  const canvasElementRef = useRef<HTMLDivElement>(null)

  const activeZones = modelToZones(gridLayout) ?? []
  const activeResizers = modelToResizers(gridLayout)
  const isTreeValid = gridIsTreeExpressible(gridLayout)

  useEffect(() => {
    if (!isEditorOpen) {
      return
    }

    const unmountEscapeLayer = pushEscapeLayer(ESCAPE_PRIORITY.zoneEditor)

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Shift') {
        setIsShiftPressed(true)
      }

      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        isTopEscapeLayer(ESCAPE_PRIORITY.zoneEditor)
      ) {
        event.preventDefault()
        $zoneEditorOpen.set(false)
      }
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift') {
        setIsShiftPressed(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      unmountEscapeLayer()
    }
  }, [isEditorOpen])

  const convertClientPointToGrid = useCallback((clientX: number, clientY: number) => {
    if (!canvasElementRef.current) {
      return { x: 0, y: 0 }
    }
    const bounds = canvasElementRef.current.getBoundingClientRect()
    return {
      x: Math.round(((clientX - bounds.x) / bounds.width) * MULTIPLIER),
      y: Math.round(((clientY - bounds.y) / bounds.height) * MULTIPLIER)
    }
  }, [])

  if (!isEditorOpen) {
    return null
  }

  const findZoneUnderPoint = (x: number, y: number): GridZone | null =>
    activeZones.find(zone => x >= zone.left && x < zone.right && y >= zone.top && y < zone.bottom) ?? null

  const refreshSplitPreview = (clientX: number, clientY: number): void => {
    const point = convertClientPointToGrid(clientX, clientY)
    const targetZone = findZoneUnderPoint(point.x, point.y)

    if (!targetZone) {
      setSplitPreview(null)
      return
    }

    const orientation = isShiftPressed ? 'horizontal' : 'vertical'
    const rawCoord = orientation === 'horizontal' ? point.y : point.x
    const snappedPosition = Math.round(rawCoord / SPLIT_SNAP_INTERVAL) * SPLIT_SNAP_INTERVAL

    if (canSplit(gridLayout, targetZone.index, snappedPosition, orientation)) {
      setSplitPreview({
        zoneIndex: targetZone.index,
        orientation,
        position: snappedPosition
      })
    } else {
      setSplitPreview(null)
    }
  }

  const handleCanvasPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || (event.target as HTMLElement).dataset.resizer !== undefined) {
      return
    }

    event.preventDefault()
    setMergeAnchor(null)
    setSelectedZoneIndices([])

    const startPoint = convertClientPointToGrid(event.clientX, event.clientY)
    let isDragging = false

    const handlePointerMove = (moveEvent: PointerEvent): void => {
      const currentPoint = convertClientPointToGrid(moveEvent.clientX, moveEvent.clientY)

      if (!isDragging && Math.hypot(currentPoint.x - startPoint.x, currentPoint.y - startPoint.y) < 60) {
        return
      }

      isDragging = true

      const box: SelectionBounds = {
        x0: Math.min(startPoint.x, currentPoint.x),
        y0: Math.min(startPoint.y, currentPoint.y),
        x1: Math.max(startPoint.x, currentPoint.x),
        y1: Math.max(startPoint.y, currentPoint.y)
      }

      setSelectionBox(box)

      const intersectedIndices = activeZones
        .filter(z => z.left < box.x1 && z.right > box.x0 && z.top < box.y1 && z.bottom > box.y0)
        .map(z => z.index)

      setSelectedZoneIndices(mergeClosureIndices(gridLayout, intersectedIndices))
    }

    startPointerDrag(handlePointerMove, endEvent => {
      setSelectionBox(null)

      if (!isDragging) {
        if (splitPreview) {
          setGridLayout(prev =>
            splitZone(prev, splitPreview.zoneIndex, splitPreview.position, splitPreview.orientation)
          )
          setSplitPreview(null)
        }
        setSelectedZoneIndices([])
        return
      }

      if (canvasElementRef.current) {
        const bounds = canvasElementRef.current.getBoundingClientRect()
        setMergeAnchor({
          x: endEvent.clientX - bounds.x,
          y: endEvent.clientY - bounds.y
        })
      }
    })
  }

  const handleResizerPointerDown = (
    resizerIndex: number,
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    event.preventDefault()
    event.stopPropagation()

    if (!canvasElementRef.current) return
    const bounds = canvasElementRef.current.getBoundingClientRect()
    const targetResizer = activeResizers[resizerIndex]
    const isHorizontal = targetResizer.orientation === 'horizontal'
    const dragOrigin = isHorizontal ? event.clientY : event.clientX
    let appliedDelta = 0

    const handleResizerMove = (moveEvent: PointerEvent): void => {
      const currentPixel = isHorizontal ? moveEvent.clientY : moveEvent.clientX
      const pixelDiff = currentPixel - dragOrigin
      const dimensionSize = isHorizontal ? bounds.height : bounds.width
      const gridDelta = Math.round((pixelDiff / dimensionSize) * MULTIPLIER)
      const stepDelta = gridDelta - appliedDelta

      if (stepDelta !== 0) {
        setGridLayout(current => {
          const updated = dragResizer(current, resizerIndex, stepDelta)
          if (updated !== current) {
            appliedDelta = gridDelta
          }
          return updated
        })
      }
    }

    startPointerDrag(handleResizerMove)
  }

  const handleMergeAction = (): void => {
    setGridLayout(current => doMerge(current, selectedZoneIndices))
    setSelectedZoneIndices([])
    setMergeAnchor(null)
  }

  const handleSaveAndApply = (): void => {
    const rootTree = $layoutTree.get() ?? { type: 'group', id: 'tmp', panes: [], active: '' }
    const paneIds = allPaneIds(rootTree)
    const registeredPaneArea = registry.getArea('panes')

    const placements = paneIds.map(id => ({
      id,
      placement: (
        registeredPaneArea.find(c => c.id === id)?.data as { placement?: PanePlacementHint } | undefined
      )?.placement
    }))

    const tree = gridToTree(gridLayout, placements)
    if (!tree) {
      return
    }

    const fallbackName = t.zones.customZoneName(activeZones.length)
    const presetId = saveLayoutPresetTree(layoutPresetName || fallbackName, tree)

    if (presetId) {
      applyLayoutPreset(presetId, tree)
    }

    $zoneEditorOpen.set(false)
  }

  const templateOptions = [
    { label: t.zones.templateColumns, creator: initColumns },
    { label: t.zones.templateRows, creator: initRows },
    { label: t.zones.templateGrid, creator: initGrid },
    { label: t.zones.templatePriority, creator: initPriorityGrid }
  ]

  return (
    <div
      className="absolute inset-0 z-[70] flex flex-col gap-3 p-6 [-webkit-app-region:no-drag]"
      style={{
        background: 'color-mix(in srgb, var(--ui-bg-chrome) 88%, transparent)',
        backdropFilter: 'blur(6px)'
      }}
    >
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{t.zones.zoneEditorTitle}</h2>
          <p className="text-xs text-muted-foreground/80">
            {t.zones.editorHintPre}
            <kbd className="rounded border border-(--ui-stroke-secondary) bg-foreground/5 px-1 font-mono text-[10px]">
              Shift
            </kbd>
            {t.zones.editorHintPost}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {templateOptions.map(option => (
            <Button
              key={option.label}
              onClick={() => {
                setSelectedZoneIndices([])
                setMergeAnchor(null)
                setGridLayout(option.creator(templateZonesCount))
              }}
              size="sm"
              variant="outline"
            >
              {option.label}
            </Button>
          ))}
          <Input
            className="h-7 w-14 text-center text-xs"
            max={8}
            min={1}
            onChange={e =>
              setTemplateZonesCount(Math.max(1, Math.min(8, Number(e.target.value) || 1)))
            }
            type="number"
            value={templateZonesCount}
          />
        </div>
      </div>

      <div
        className="relative min-h-0 flex-1 cursor-crosshair overflow-hidden rounded-lg border border-(--ui-stroke-secondary)"
        onPointerDown={handleCanvasPointerDown}
        onPointerLeave={() => setSplitPreview(null)}
        onPointerMove={e => refreshSplitPreview(e.clientX, e.clientY)}
        ref={canvasElementRef}
      >
        {activeZones.map(zone => {
          const isSelected = selectedZoneIndices.includes(zone.index)

          return (
            <div
              className="absolute flex items-center justify-center rounded-[3px] border transition-colors"
              key={zone.index}
              style={{
                left: formatPercentage(zone.left),
                top: formatPercentage(zone.top),
                width: formatPercentage(zone.right - zone.left),
                height: formatPercentage(zone.bottom - zone.top),
                background: `color-mix(in srgb, var(--ui-accent) ${isSelected ? 34 : 12}%, var(--ui-bg-elevated))`,
                borderColor: `color-mix(in srgb, var(--ui-accent) ${isSelected ? 90 : 40}%, transparent)`
              }}
            >
              <span className="select-none text-[0.64rem] font-semibold uppercase tracking-[0.16em] text-(--ui-text-tertiary)">
                {t.zones.zoneTag(zone.index + 1)}
              </span>
            </div>
          )
        })}

        {splitPreview &&
          (() => {
            const previewZone = activeZones[splitPreview.zoneIndex]
            if (!previewZone) {
              return null
            }

            const isHorizontal = splitPreview.orientation === 'horizontal'

            return (
              <div
                className="pointer-events-none absolute"
                style={{
                  left: isHorizontal ? formatPercentage(previewZone.left) : formatPercentage(splitPreview.position),
                  top: isHorizontal ? formatPercentage(splitPreview.position) : formatPercentage(previewZone.top),
                  width: isHorizontal ? formatPercentage(previewZone.right - previewZone.left) : 2,
                  height: isHorizontal ? 2 : formatPercentage(previewZone.bottom - previewZone.top),
                  background: 'var(--ui-accent)'
                }}
              />
            )
          })()}

        {selectionBox && (
          <div
            className="pointer-events-none absolute border"
            style={{
              left: formatPercentage(selectionBox.x0),
              top: formatPercentage(selectionBox.y0),
              width: formatPercentage(selectionBox.x1 - selectionBox.x0),
              height: formatPercentage(selectionBox.y1 - selectionBox.y0),
              background: 'color-mix(in srgb, var(--ui-accent) 10%, transparent)',
              borderColor: 'var(--ui-accent)'
            }}
          />
        )}

        {activeResizers.map((resizer, idx) => {
          const metrics = computeResizerMetrics(resizer, activeZones)
          const isHorizontal = resizer.orientation === 'horizontal'

          return (
            <div
              className={cn(
                'absolute z-10 flex items-center justify-center',
                isHorizontal
                  ? 'h-[10px] -translate-y-1/2 cursor-row-resize'
                  : 'w-[10px] -translate-x-1/2 cursor-col-resize'
              )}
              data-resizer={idx}
              key={`resizer-${idx}`}
              onPointerDown={e => handleResizerPointerDown(idx, e)}
              style={
                isHorizontal
                  ? {
                      top: formatPercentage(metrics.at),
                      left: formatPercentage(metrics.from),
                      width: formatPercentage(metrics.to - metrics.from)
                    }
                  : {
                      left: formatPercentage(metrics.at),
                      top: formatPercentage(metrics.from),
                      height: formatPercentage(metrics.to - metrics.from)
                    }
              }
            >
              <span
                className={cn('pointer-events-none rounded-full', isHorizontal ? 'h-[4px] w-10' : 'h-10 w-[4px]')}
                style={{ background: 'color-mix(in srgb, var(--ui-text-primary) 55%, transparent)' }}
              />
            </div>
          )
        })}

        {mergeAnchor && selectedZoneIndices.length > 1 && (
          <div className="absolute z-20 flex gap-1" style={{ left: mergeAnchor.x, top: mergeAnchor.y }}>
            <Button
              className="shadow-lg"
              onClick={handleMergeAction}
              onPointerDown={e => e.stopPropagation()}
              size="sm"
              variant="outline"
            >
              {t.zones.mergeZones(selectedZoneIndices.length)}
            </Button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <Input
          className="h-7 w-64 text-xs"
          onChange={e => setLayoutPresetName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              setLayoutPresetName('')
              e.currentTarget.blur()
            }
          }}
          placeholder={t.zones.layoutNamePlaceholder(t.zones.customZoneName(activeZones.length))}
          value={layoutPresetName}
        />
        <Button disabled={!isTreeValid} onClick={handleSaveAndApply} size="sm" variant="outline">
          {t.zones.saveApply}
        </Button>
        <Button onClick={() => $zoneEditorOpen.set(false)} size="sm" variant="ghost">
          {t.common.cancel}
        </Button>
        {!isTreeValid && (
          <span className="text-xs text-muted-foreground/80">{t.zones.notExpressible}</span>
        )}
        <span className="ml-auto text-xs text-muted-foreground/60">
          {t.zones.zoneCount(activeZones.length)}
        </span>
      </div>
    </div>
  )
}
