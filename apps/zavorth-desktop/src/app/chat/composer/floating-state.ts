import { atom } from 'nanostores'

import type { ComposerTarget } from './focus'

export interface FloatingComposerOwner {
  groupId: string
  id: string
  target: ComposerTarget
}

export const $floatingComposerOwner = atom<FloatingComposerOwner | null>(null)
