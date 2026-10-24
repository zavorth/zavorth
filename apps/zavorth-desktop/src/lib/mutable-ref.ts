import type { MutableRefObject } from 'react'

export function setMutableRef<T>(referenceContainer: MutableRefObject<T>, nextValue: T): void {
  referenceContainer.current = nextValue
}
