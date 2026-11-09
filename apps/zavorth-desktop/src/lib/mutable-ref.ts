import type { MutableRefObject } from 'react'

export function setMutableRef<TValue>(targetRef: MutableRefObject<TValue>, nextValue: TValue): void {
  targetRef.current = nextValue
}
