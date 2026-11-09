import { getActiveComposer } from '@/app/chat/composer/focus'
import { RICH_INPUT_SLOT } from '@/app/chat/composer/rich-editor'
import { queryAllVisible } from '@/components/pane-shell/pane-visibility'

import { isEditableTarget } from './combo'
import { composerFocusBlockedBySurface, isActivateOnEnterTarget } from './composer-focus-keys'

let activeHeldStack: HTMLElement | null = null

export function releaseApprovalKey(): void {
  activeHeldStack = null
}

function resolveActiveApprovalStack(): HTMLElement | undefined {
  const currentComposerTarget = getActiveComposer()

  return queryAllVisible<HTMLElement>('[data-approval-stack]').find(stack => {
    const surfaceHost = stack.closest<HTMLElement>('[data-composer-target]')

    return (
      Boolean(stack.querySelector('[data-stack-active="true"]')) &&
      !stack.closest('[inert]') &&
      (!surfaceHost || surfaceHost.dataset.composerTarget === currentComposerTarget)
    )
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
  const targetElement = event.target instanceof HTMLElement ? event.target : null
  const runActionTarget = targetElement?.closest<HTMLElement>('[data-approval-run]')
  const hasEmptyComposer = Boolean(
    targetElement?.closest(`[data-slot="${RICH_INPUT_SLOT}"]`) && !targetElement.textContent?.trim()
  )

  if (event.repeat) {
    if (!activeHeldStack) {
      return false
    }

    event.preventDefault()
    event.stopPropagation()

    if (stack !== activeHeldStack || event.key !== 'Enter') {
      return true
    }
  } else {
    if (!stack || (isEditableTarget(targetElement) && !hasEmptyComposer)) {
      return false
    }

    if (event.key === 'Enter' && isActivateOnEnterTarget(targetElement) && !runActionTarget && !hasEmptyComposer) {
      return false
    }

    if (runActionTarget && !stack.contains(runActionTarget)) {
      return false
    }

    activeHeldStack = stack
    event.preventDefault()
    event.stopPropagation()
  }

  const selector = event.key === 'Enter' ? '[data-approval-run]' : '[data-approval-deny]'

  const button =
    event.key === 'Enter' && !event.repeat && runActionTarget
      ? (runActionTarget as HTMLButtonElement)
      : Array.from(stack?.querySelectorAll<HTMLButtonElement>(selector) ?? []).find(
          btn => !btn.closest('[inert]')
        )

  if (button && !button.disabled) {
    button.click()
  }

  return true
}
