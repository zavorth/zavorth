import { useStore } from '@nanostores/react'
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { hiddenPaneProps, usePaneGroup, usePaneVisible } from '@/components/pane-shell/pane-visibility'
import { useStoreSelector } from '@/lib/use-session-slice'
import { $composerPopout, $composerPopoutGesturesEnabled } from '@/store/composer-popout'
import { isSecondaryWindow } from '@/store/windows'

import { $floatingComposerOwner } from './floating-state'
import { registerFloatingComposer } from './floating-target'
import { useComposerScope, useComposerSurfaceId } from './scope'
import { ComposerVisibleContext } from './visibility'

export interface FloatingComposerSurfaceProps {
  readonly children: ReactNode
}

export function FloatingComposerSurface({ children }: FloatingComposerSurfaceProps) {
  const mountAnchorRef = useRef<HTMLDivElement>(null)
  const surfaceIdentifier = useComposerSurfaceId()!
  const layoutGroupId = usePaneGroup()

  const [portalContainerElement] = useState(() => {
    const node = document.createElement('div')
    node.dataset.composerOwner = surfaceIdentifier
    node.dataset.treeGroup = layoutGroupId
    return node
  })

  const { target } = useComposerScope()
  const isPaneCurrentlyVisible = usePaneVisible()
  const areGesturesActive = useStore($composerPopoutGesturesEnabled)

  const isPoppedOutFloating =
    useStoreSelector($composerPopout, s => s.poppedOut) &&
    areGesturesActive &&
    !isSecondaryWindow()

  const isOwnerSelected = useStoreSelector(
    $floatingComposerOwner,
    owner => owner?.id === surfaceIdentifier
  )

  const isContentVisible = isPaneCurrentlyVisible && (!isPoppedOutFloating || isOwnerSelected)

  useLayoutEffect(() => {
    const parentSurface = mountAnchorRef.current?.closest<HTMLElement>('[data-chat-surface]')
    if (!parentSurface || !isPaneCurrentlyVisible) {
      return undefined
    }

    return registerFloatingComposer(surfaceIdentifier, { groupId: layoutGroupId, target })
  }, [layoutGroupId, surfaceIdentifier, isPaneCurrentlyVisible, target])

  useLayoutEffect(() => {
    portalContainerElement.dataset.composerOwner = surfaceIdentifier
    portalContainerElement.dataset.treeGroup = layoutGroupId

    if (isPoppedOutFloating) {
      portalContainerElement.dataset.floatingComposerTarget = target
    } else {
      delete portalContainerElement.dataset.floatingComposerTarget
    }

    portalContainerElement.style.display = isContentVisible ? 'contents' : 'none'
    portalContainerElement.toggleAttribute('data-pane-hidden', !isContentVisible)
    portalContainerElement.inert = !isContentVisible

    const designatedParent = isPoppedOutFloating ? document.body : mountAnchorRef.current
    if (designatedParent && portalContainerElement.parentElement !== designatedParent) {
      designatedParent.appendChild(portalContainerElement)
    }
  }, [isPoppedOutFloating, layoutGroupId, portalContainerElement, surfaceIdentifier, target, isContentVisible])

  useLayoutEffect(() => () => portalContainerElement.remove(), [portalContainerElement])

  return (
    <>
      <div className="contents" ref={mountAnchorRef} {...hiddenPaneProps(!isContentVisible)} />
      {createPortal(
        <ComposerVisibleContext value={isContentVisible}>
          {children}
        </ComposerVisibleContext>,
        portalContainerElement
      )}
    </>
  )
}
