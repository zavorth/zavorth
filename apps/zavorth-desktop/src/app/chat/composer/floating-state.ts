import { atom, type WritableAtom } from 'nanostores'
import type { ComposerTarget } from './focus'

export interface FloatingComposerOwner {
  readonly id: string
  readonly groupId: string
  readonly target: ComposerTarget
}

export class FloatingComposerStateRegistry {
  private readonly ownerAtom: WritableAtom<FloatingComposerOwner | null>

  constructor(ownerAtom: WritableAtom<FloatingComposerOwner | null>) {
    this.ownerAtom = ownerAtom
  }

  public getActiveOwner(): FloatingComposerOwner | null {
    return this.ownerAtom.get()
  }

  public setActiveOwner(newOwner: FloatingComposerOwner | null): void {
    this.ownerAtom.set(newOwner)
  }

  public clearOwner(): void {
    this.ownerAtom.set(null)
  }
}

export const $floatingComposerOwner = atom<FloatingComposerOwner | null>(null)

export const floatingComposerStateRegistry = new FloatingComposerStateRegistry($floatingComposerOwner)
