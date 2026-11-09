import { atom, type WritableAtom } from 'nanostores'
import { chatSurfaceRoot } from '@/app/chat/surface-vars'
import { persistBoolean, persistString, storedBoolean, storedString } from '@/lib/storage'

const STORAGE_KEYS = {
  activeWindow: 'zavorth.composer.popout_window.v1',
  gesturesToggle: 'zavorth.composer.popout_gestures_enabled',
  zoneLayouts: 'zavorth.composer.popout_zones.v1',
  legacyToggle: 'zavorth.composer.popout_enabled',
  legacyCoordinate: 'zavorth.composer.popout_position'
} as const

export interface PopoutPosition {
  readonly bottom: number
  readonly right: number
}

export interface ComposerPopoutState {
  readonly poppedOut: boolean
  readonly position: PopoutPosition
}

export interface PopoutSize {
  readonly height: number
  readonly width: number
}

export interface PopoutBounds {
  readonly bottom: number
  readonly left: number
  readonly right: number
  readonly top: number
}

export interface SetPositionOptions {
  area?: PopoutBounds
  persist?: boolean
  size?: PopoutSize
}

export const POPOUT_WIDTH_REM = 19.5
export const POPOUT_ESTIMATED_HEIGHT = 56
const BASELINE_POSITION: PopoutPosition = Object.freeze({ bottom: 24, right: 24 })
const BOUNDARY_GUTTER_PX = 8

export class ComposerPopoutGeometryCoordinator {
  public static clampCoordinate(val: number, minBound: number, maxBound: number): number {
    return Math.min(Math.max(val, minBound), Math.max(minBound, maxBound))
  }

  public static determineBaseFontSize(): number {
    if (typeof document === 'undefined') {
      return 16
    }
    return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  }

  public static clamp(
    targetPosition: PopoutPosition,
    boxDimensions?: PopoutSize,
    boundaryRect?: PopoutBounds
  ): PopoutPosition {
    const computedWidth = boxDimensions?.width || POPOUT_WIDTH_REM * this.determineBaseFontSize()
    const computedHeight = boxDimensions?.height || POPOUT_ESTIMATED_HEIGHT

    const windowViewport = typeof window !== 'undefined'
      ? { height: window.innerHeight, width: window.innerWidth }
      : { height: 768, width: 1024 }

    const activeBounds: PopoutBounds = boundaryRect ?? {
      bottom: windowViewport.height,
      left: 0,
      right: windowViewport.width,
      top: 0
    }

    const minBottom = windowViewport.height - activeBounds.bottom + BOUNDARY_GUTTER_PX
    const maxBottom = windowViewport.height - activeBounds.top - computedHeight - BOUNDARY_GUTTER_PX

    const minRight = windowViewport.width - activeBounds.right + BOUNDARY_GUTTER_PX
    const maxRight = windowViewport.width - activeBounds.left - computedWidth - BOUNDARY_GUTTER_PX

    return {
      bottom: this.clampCoordinate(targetPosition.bottom, minBottom, maxBottom),
      right: this.clampCoordinate(targetPosition.right, minRight, maxRight)
    }
  }

  public static inspectBounds(anchorNode: Element | null): PopoutBounds | undefined {
    if (!anchorNode) {
      return undefined
    }
    const container = chatSurfaceRoot(anchorNode)?.querySelector('[data-slot="composer-bounds"]')
    if (!container) {
      return undefined
    }
    const rect = container.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
      ? { bottom: rect.bottom, left: rect.left, right: rect.right, top: rect.top }
      : undefined
  }
}

export class ComposerPopoutPersistenceGateway {
  public static isValidPosition(candidate: unknown): candidate is PopoutPosition {
    const pos = candidate as Partial<PopoutPosition> | null
    return typeof pos === 'object' && pos !== null && Number.isFinite(pos.bottom) && Number.isFinite(pos.right)
  }

  public static isValidState(candidate: unknown): candidate is ComposerPopoutState {
    const st = candidate as Partial<ComposerPopoutState> | null
    return typeof st === 'object' && st !== null && typeof st.poppedOut === 'boolean' && this.isValidPosition(st.position)
  }

  public static parseJson<T>(key: string): T | null {
    try {
      const raw = storedString(key)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }

  public static restoreInitialState(gesturesAllowed: boolean): ComposerPopoutState {
    const savedActive = this.parseJson<ComposerPopoutState>(STORAGE_KEYS.activeWindow)
    if (this.isValidState(savedActive)) {
      return {
        ...savedActive,
        poppedOut: gesturesAllowed && savedActive.poppedOut
      }
    }

    const zoneMap = this.parseJson<Record<string, unknown>>(STORAGE_KEYS.zoneLayouts)
    if (zoneMap && typeof zoneMap === 'object') {
      const parsedZones = Object.values(zoneMap).filter(this.isValidState.bind(this))
      const prioritizedZone = parsedZones.find(z => z.poppedOut) ?? parsedZones[0]
      return {
        poppedOut: gesturesAllowed && Boolean(prioritizedZone?.poppedOut),
        position: prioritizedZone?.position ?? BASELINE_POSITION
      }
    }

    const legacyCoord = this.parseJson<PopoutPosition>(STORAGE_KEYS.legacyCoordinate)
    return {
      poppedOut: gesturesAllowed && storedBoolean(STORAGE_KEYS.legacyToggle, false),
      position: this.isValidPosition(legacyCoord) ? legacyCoord : BASELINE_POSITION
    }
  }

  public static persistState(state: ComposerPopoutState): void {
    persistString(STORAGE_KEYS.activeWindow, JSON.stringify(state))
  }

  public static persistGesturesEnabled(enabled: boolean): void {
    persistBoolean(STORAGE_KEYS.gesturesToggle, enabled)
  }
}

const initialGesturesActive = storedBoolean(STORAGE_KEYS.gesturesToggle, true)
export const $composerPopout = atom<ComposerPopoutState>(
  ComposerPopoutPersistenceGateway.restoreInitialState(initialGesturesActive)
)
export const $composerPopoutGesturesEnabled = atom<boolean>(initialGesturesActive)

export function readPopoutBounds(composer: Element | null): PopoutBounds | undefined {
  return ComposerPopoutGeometryCoordinator.inspectBounds(composer)
}

export function clampPopoutPosition(
  position: PopoutPosition,
  size?: PopoutSize,
  area?: PopoutBounds
): PopoutPosition {
  return ComposerPopoutGeometryCoordinator.clamp(position, size, area)
}

export function setComposerPoppedOut(poppedOut: boolean): void {
  const previous = $composerPopout.get()
  if (previous.poppedOut !== poppedOut) {
    const updated = { ...previous, poppedOut }
    $composerPopout.set(updated)
    ComposerPopoutPersistenceGateway.persistState(updated)
  }
}

export function setComposerPopoutGesturesEnabled(value: boolean): void {
  $composerPopoutGesturesEnabled.set(value)
  ComposerPopoutPersistenceGateway.persistGesturesEnabled(value)
  if (!value) {
    setComposerPoppedOut(false)
  }
}

export function setComposerPopoutPosition(
  position: PopoutPosition,
  { area, persist: shouldPersist, size }: SetPositionOptions = {}
): PopoutPosition {
  const boundedPosition = clampPopoutPosition(position, size, area)
  const current = $composerPopout.get()

  if (current.position.bottom !== boundedPosition.bottom || current.position.right !== boundedPosition.right) {
    $composerPopout.set({ ...current, position: boundedPosition })
  }

  if (shouldPersist) {
    ComposerPopoutPersistenceGateway.persistState($composerPopout.get())
  }

  return boundedPosition
}
