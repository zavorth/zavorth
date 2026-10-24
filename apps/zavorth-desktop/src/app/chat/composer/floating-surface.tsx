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

interface ComposerSurfaceProps {
  children: ReactNode
}

export function FloatingComposerSurface({ children }: ComposerSurfaceProps) {
  const containerAnchorRef = useRef<HTMLDivElement>(null)
  const surfaceIdentifier = useComposerSurfaceId()!
  const currentGroupId = usePaneGroup()

  const [hostElement] = useState(() => {
    const el = document.createElement('div')
    el.dataset.composerOwner = surfaceIdentifier
    el.dataset.treeGroup = currentGroupId
    return el
  })

  const { target } = useComposerScope()
  const isPaneVisible = usePaneVisible()
  const areGesturesEnabled = useStore($composerPopoutGesturesEnabled)
  const isFloating =
    useStoreSelector($composerPopout, popoutState => popoutState.poppedOut) &&
    areGesturesEnabled &&
    !isSecondaryWindow()
  const isOwnerSelected = useStoreSelector(
    $floatingComposerOwner,
    currentOwner => currentOwner?.id === surfaceIdentifier
  )
  const isSurfaceVisible = isPaneVisible && (!isFloating || isOwnerSelected)

  useLayoutEffect(() => {
    const chatSurface = containerAnchorRef.current?.closest<HTMLElement>('[data-chat-surface]')
    if (!chatSurface || !isPaneVisible) {
      return undefined
    }

    return registerFloatingComposer(surfaceIdentifier, { groupId: currentGroupId, target })
  }, [currentGroupId, surfaceIdentifier, isPaneVisible, target])

  useLayoutEffect(() => {
    hostElement.dataset.composerOwner = surfaceIdentifier
    hostElement.dataset.treeGroup = currentGroupId

    if (isFloating) {
      hostElement.dataset.floatingComposerTarget = target
    } else {
      delete hostElement.dataset.floatingComposerTarget
    }

    hostElement.style.display = isSurfaceVisible ? 'contents' : 'none'
    hostElement.toggleAttribute('data-pane-hidden', !isSurfaceVisible)
    hostElement.inert = !isSurfaceVisible

    const targetContainer = isFloating ? document.body : containerAnchorRef.current

    if (targetContainer && hostElement.parentElement !== targetContainer) {
      targetContainer.appendChild(hostElement)
    }
  }, [isFloating, currentGroupId, hostElement, surfaceIdentifier, target, isSurfaceVisible])

  useLayoutEffect(() => () => hostElement.remove(), [hostElement])

  return (
    <>
      <div className="contents" ref={containerAnchorRef} {...hiddenPaneProps(!isSurfaceVisible)} />
      {createPortal(
        <ComposerVisibleContext value={isSurfaceVisible}>{children}</ComposerVisibleContext>,
        hostElement
      )}
    </>
  )
}
