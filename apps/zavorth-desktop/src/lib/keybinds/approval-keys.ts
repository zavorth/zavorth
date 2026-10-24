import { getActiveComposer } from '@/app/chat/composer/focus'
import { RICH_INPUT_SLOT } from '@/app/chat/composer/rich-editor'
import { queryAllVisible } from '@/components/pane-shell/pane-visibility'

import { isEditableTarget } from './combo'
import { composerFocusBlockedBySurface, isActivateOnEnterTarget } from './composer-focus-keys'

let activeApprovalTargetStack: HTMLElement | null = null

export function releaseApprovalKey(): void {
  activeApprovalTargetStack = null
}

function resolveActiveApprovalStack(): HTMLElement | undefined {
  const currentComposer = getActiveComposer()
  const visibleStacks = queryAllVisible<HTMLElement>('[data-approval-stack]')

  return visibleStacks.find((stackElement: HTMLElement) => {
    const parentSurface = stackElement.closest<HTMLElement>('[data-composer-target]')
    const hasActiveItem = Boolean(stackElement.querySelector('[data-stack-active="true"]'))
    const isInert = Boolean(stackElement.closest('[inert]'))
    const surfaceMatches = !parentSurface || parentSurface.dataset.composerTarget === currentComposer

    return hasActiveItem && !isInert && surfaceMatches
  })
}

export function handleApprovalKey(event: KeyboardEvent): boolean {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.shiftKey ||
    (event.key !== 'Enter' && event.key !== 'Escape') ||
    composerFocusBlockedBySurface()
  ) {
    releaseApprovalKey()
    return false
  }

  const stack = resolveActiveApprovalStack()
  const eventTarget = event.target instanceof HTMLElement ? event.target : null
  const runElement = eventTarget?.closest<HTMLElement>('[data-approval-run]')
  const inEmptyComposer = Boolean(
    eventTarget?.closest(`[data-slot="${RICH_INPUT_SLOT}"]`) && !eventTarget.textContent?.trim()
  )

  if (event.repeat) {
    if (!activeApprovalTargetStack) {
      return false
    }

    event.preventDefault()
    event.stopPropagation()

    if (stack !== activeApprovalTargetStack || event.key !== 'Enter') {
      return true
    }
  } else {
    if (!stack || (isEditableTarget(eventTarget) && !inEmptyComposer)) {
      return false
    }

    if (event.key === 'Enter' && isActivateOnEnterTarget(eventTarget) && !runElement && !inEmptyComposer) {
      return false
    }

    if (runElement && !stack.contains(runElement)) {
      return false
    }

    activeApprovalTargetStack = stack
    event.preventDefault()
    event.stopPropagation()
  }

  const querySelector = event.key === 'Enter' ? '[data-approval-run]' : '[data-approval-deny]'

  const targetButton =
    event.key === 'Enter' && !event.repeat && runElement
      ? (runElement as HTMLButtonElement)
      : Array.from(stack?.querySelectorAll<HTMLButtonElement>(querySelector) ?? []).find(
          (btn: HTMLButtonElement) => !btn.closest('[inert]')
        )

  if (targetButton && !targetButton.disabled) {
    targetButton.click()
  }

  return true
}
