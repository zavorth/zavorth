export interface ImeAwareKeyEvent {
  key: string
  isComposing?: boolean
  keyCode?: number
  nativeEvent?: {
    isComposing?: boolean
    keyCode?: number
  }
}

const IME_PROCESS_KEY_CODE = 229

export function isImeComposing(event: ImeAwareKeyEvent): boolean {
  const underlyingNative = event.nativeEvent ?? event

  const isComposingFlag = Boolean(underlyingNative.isComposing || event.isComposing)
  const isProcessKeyCode = underlyingNative.keyCode === IME_PROCESS_KEY_CODE || event.keyCode === IME_PROCESS_KEY_CODE

  return isComposingFlag || isProcessKeyCode
}

export function isSubmitEnter(event: ImeAwareKeyEvent): boolean {
  return event.key === 'Enter' && !isImeComposing(event)
}
