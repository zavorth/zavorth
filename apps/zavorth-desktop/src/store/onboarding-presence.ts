import { atom } from 'nanostores'

export type OnboardingSurface = 'intro' | 'solo-chat'

const IMMUTABLE_EMPTY_SURFACE_SET: ReadonlySet<OnboardingSurface> = new Set()

export const $onboardingSurfaces = atom<ReadonlySet<OnboardingSurface>>(IMMUTABLE_EMPTY_SURFACE_SET)

export function setOnboardingSurfaceActive(targetSurface: OnboardingSurface, isNowActive: boolean): void {
  const currentSet = $onboardingSurfaces.get()

  if (currentSet.has(targetSurface) === isNowActive) {
    return
  }

  const updatedSet = new Set(currentSet)

  if (isNowActive) {
    updatedSet.add(targetSurface)
  } else {
    updatedSet.delete(targetSurface)
  }

  $onboardingSurfaces.set(updatedSet.size === 0 ? IMMUTABLE_EMPTY_SURFACE_SET : updatedSet)
}

export function onboardingSurfaceActive(): boolean {
  return $onboardingSurfaces.get().size > 0
}

export function resetOnboardingPresenceForTests(): void {
  $onboardingSurfaces.set(IMMUTABLE_EMPTY_SURFACE_SET)
}
