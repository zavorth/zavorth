import type { KeyboardEvent } from 'react'

export function handleClarifySubmitShortcut(event: KeyboardEvent<HTMLFormElement>): void {
  if (
    event.key !== 'Enter' ||
    !(event.metaKey || event.ctrlKey) ||
    event.altKey ||
    event.shiftKey ||
    event.nativeEvent.isComposing ||
    event.defaultPrevented
  ) {
    return
  }

  event.preventDefault()
  event.stopPropagation()

  const submitButton = event.currentTarget.querySelector<HTMLButtonElement>('button[type="submit"]')

  if (submitButton && !submitButton.disabled && !event.repeat) {
    event.currentTarget.requestSubmit(submitButton)
  }
}
