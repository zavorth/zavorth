type PaneSideAlignment = 'left' | 'right'

export type GroupSetter<T> = (
  identifier: string,
  items: readonly T[],
  side?: PaneSideAlignment
) => void
