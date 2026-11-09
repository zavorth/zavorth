import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { DIRECTIVE_ACTIONS, type DirectiveAction } from '@/components/assistant-ui/directive-text'
import { composerFloatingPill } from '@/components/chat/composer-dock'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

const HOVER_GRACE_WINDOW_MS = 500

interface ActionableAnchor {
  action: DirectiveAction
  chip: HTMLElement
  left: number
  top: number
  value: string
}

class DirectiveChipAnchorInspector {
  public static findActionableChip(
    eventTarget: EventTarget | null,
    editorContainer: HTMLElement
  ): HTMLElement | null {
    if (!(eventTarget instanceof Element)) {
      return null
    }

    const matchedChip = eventTarget.closest<HTMLElement>('[data-ref-kind]')
    const chipKind = matchedChip?.dataset.refKind
    const refId = matchedChip?.dataset.refId

    if (matchedChip && chipKind && refId && editorContainer.contains(matchedChip) && DIRECTIVE_ACTIONS[chipKind]) {
      return matchedChip
    }

    return null
  }

  public static computeAnchorCoordinates(chipElement: HTMLElement): ActionableAnchor | null {
    const rawValue = chipElement.dataset.refId
    const kind = chipElement.dataset.refKind
    const actionDescriptor = kind ? DIRECTIVE_ACTIONS[kind] : undefined

    if (!rawValue || !actionDescriptor || !chipElement.isConnected) {
      return null
    }

    const boundingBox = chipElement.getBoundingClientRect()
    return {
      action: actionDescriptor,
      chip: chipElement,
      left: boundingBox.left,
      top: boundingBox.top,
      value: rawValue
    }
  }
}

export function ComposerDirectiveActions({ editorRef }: { editorRef: RefObject<HTMLElement | null> }) {
  const { t } = useI18n()
  const [activeAnchor, setActiveAnchor] = useState<ActionableAnchor | null>(null)
  const scheduledHideTimerRef = useRef<number | undefined>(undefined)

  const abortPendingDismissal = useCallback(() => {
    window.clearTimeout(scheduledHideTimerRef.current)
  }, [])

  const schedulePillDismissal = useCallback(() => {
    abortPendingDismissal()
    scheduledHideTimerRef.current = window.setTimeout(() => {
      setActiveAnchor(null)
    }, HOVER_GRACE_WINDOW_MS)
  }, [abortPendingDismissal])

  useEffect(() => {
    const handlePointerOver = (event: PointerEvent) => {
      const activeEditor = editorRef.current
      if (!activeEditor) {
        return
      }

      const actionableChip = DirectiveChipAnchorInspector.findActionableChip(event.target, activeEditor)
      if (!actionableChip) {
        return
      }

      abortPendingDismissal()
      setActiveAnchor(current =>
        current?.chip === actionableChip
          ? current
          : DirectiveChipAnchorInspector.computeAnchorCoordinates(actionableChip)
      )
    }

    const handlePointerOut = (event: PointerEvent) => {
      const activeEditor = editorRef.current
      if (!activeEditor) {
        return
      }

      const leavingChip = DirectiveChipAnchorInspector.findActionableChip(event.target, activeEditor)
      const enteringChip = DirectiveChipAnchorInspector.findActionableChip(event.relatedTarget, activeEditor)

      if (!leavingChip || leavingChip === enteringChip) {
        return
      }

      schedulePillDismissal()
    }

    const handleViewportTransform = () => {
      setActiveAnchor(current =>
        current ? DirectiveChipAnchorInspector.computeAnchorCoordinates(current.chip) : null
      )
    }

    document.addEventListener('pointerover', handlePointerOver)
    document.addEventListener('pointerout', handlePointerOut)
    window.addEventListener('scroll', handleViewportTransform, true)
    window.addEventListener('resize', handleViewportTransform)

    return () => {
      document.removeEventListener('pointerover', handlePointerOver)
      document.removeEventListener('pointerout', handlePointerOut)
      window.removeEventListener('scroll', handleViewportTransform, true)
      window.removeEventListener('resize', handleViewportTransform)
      window.clearTimeout(scheduledHideTimerRef.current)
    }
  }, [abortPendingDismissal, editorRef, schedulePillDismissal])

  if (!activeAnchor) {
    return null
  }

  return createPortal(
    <div
      className="fixed z-(--z-over-modal) -translate-y-full pb-1"
      data-slot="composer-directive-action"
      data-value={activeAnchor.value}
      onMouseEnter={abortPendingDismissal}
      onMouseLeave={schedulePillDismissal}
      style={{ left: activeAnchor.left, top: activeAnchor.top }}
    >
      <button
        className={cn(
          composerFloatingPill,
          'shadow-zavorth backdrop-blur-md border border-white/10 hover:border-white/20 transition-all'
        )}
        onClick={() => {
          activeAnchor.action.run(activeAnchor.value)
          setActiveAnchor(null)
        }}
        onMouseDown={event => event.preventDefault()}
        type="button"
      >
        <Codicon className="shrink-0 opacity-70" name={activeAnchor.action.icon} size="0.75rem" />
        {activeAnchor.action.label(t)}
      </button>
    </div>,
    document.body
  )
}
