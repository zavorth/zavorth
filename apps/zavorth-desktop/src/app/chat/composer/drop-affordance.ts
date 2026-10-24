export const COMPOSER_DROP_FADE_CLASS = 'transition-opacity duration-150 ease-out' as const
export const COMPOSER_DROP_ACTIVE_CLASS = 'opacity-60' as const

export interface ComposerDropVisualAffordance {
  readonly fadeClass: string
  readonly activeClass: string
}

export function getComposerDropAffordance(): ComposerDropVisualAffordance {
  return {
    fadeClass: COMPOSER_DROP_FADE_CLASS,
    activeClass: COMPOSER_DROP_ACTIVE_CLASS,
  }
}
