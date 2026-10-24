import { atom } from 'nanostores'
import { isMissingRpcMethod } from '@/lib/gateway-rpc'
import { normalize } from '@/lib/text'
import {
  $petInfo,
  hasPetSpriteForMeta,
  mergePetInfoMeta,
  type PetInfo,
  type PetInfoMeta,
  petProfile,
  setPetInfo
} from '@/store/pet'

export interface GalleryPet {
  slug: string
  displayName: string
  installed: boolean
  spritesheetUrl?: string
  curated?: boolean
  generated?: boolean
}

export interface PetGallery {
  enabled: boolean
  active: string
  pets: GalleryPet[]
}

export type PetGalleryStatus = 'idle' | 'loading' | 'ready' | 'stale' | 'error'

export type GatewayRequest = <T>(
  method: string,
  params?: Record<string, unknown>,
  timeoutMs?: number,
  signal?: AbortSignal
) => Promise<T>

const petRpc = <T>(request: GatewayRequest, method: string, params: Record<string, unknown> = {}): Promise<T> =>
  request<T>(method, { ...params, profile: petProfile() })

export const $petGallery = atom<PetGallery | null>(null)
export const $petGalleryStatus = atom<PetGalleryStatus>('idle')
export const $petGalleryError = atom<string | null>(null)

export const TOGGLE_ON = '\u0000on'
export const TOGGLE_OFF = '\u0000off'
export const $petBusy = atom<string | null>(null)

const processThumbnailCache = new Map<string, Promise<string | null>>()
let ongoingGalleryFetch: Promise<void> | null = null

export function resetPetGallery(): void {
  ongoingGalleryFetch = null
  processThumbnailCache.clear()
  $petGallery.set(null)
  $petGalleryStatus.set('idle')
  $petGalleryError.set(null)
  $petBusy.set(null)
}

export function loadPetThumb(request: GatewayRequest, slug: string, url?: string): Promise<string | null> {
  let inFlightPromise = processThumbnailCache.get(slug)

  if (!inFlightPromise) {
    inFlightPromise = petRpc<{ ok: boolean; dataUri?: string }>(request, 'pet.thumb', { slug, url: url ?? '' })
      .then(result => (result?.ok && result.dataUri ? result.dataUri : null))
      .catch(() => null)
    processThumbnailCache.set(slug, inFlightPromise)
  }

  return inFlightPromise
}

export function loadPetGallery(request: GatewayRequest, options: { force?: boolean } = {}): Promise<void> {
  if (!options.force && $petGallery.get() && $petGalleryStatus.get() === 'ready') {
    return Promise.resolve()
  }

  if (ongoingGalleryFetch) {
    return ongoingGalleryFetch
  }

  ongoingGalleryFetch = (async () => {
    if (!$petGallery.get()) {
      $petGalleryStatus.set('loading')
    }

    let localCompleted = false

    try {
      const [localResults] = await Promise.all([
        petRpc<PetGallery>(request, 'pet.gallery', { localOnly: true }),
        synchronizePetMetadata(request)
      ])

      if (localResults) {
        $petGallery.set(localResults)
        $petGalleryStatus.set('ready')
        $petGalleryError.set(null)
        localCompleted = true
      }
    } catch (err) {
      if (isMissingRpcMethod(err)) {
        $petGalleryStatus.set('stale')
      } else if (!$petGallery.get()) {
        $petGalleryStatus.set('error')
        $petGalleryError.set(err instanceof Error ? err.message : 'Could not reach the petdex gallery.')
      }
    } finally {
      ongoingGalleryFetch = null
    }

    if (localCompleted) {
      try {
        const comprehensiveCatalog = await petRpc<PetGallery>(request, 'pet.gallery')
        if (comprehensiveCatalog) {
          $petGallery.set(comprehensiveCatalog)
          $petGalleryStatus.set('ready')
        }
      } catch {
        // Fallback gracefully to locally loaded items
      }
    }
  })()

  return ongoingGalleryFetch
}

async function synchronizePetMetadata(request: GatewayRequest): Promise<void> {
  try {
    const metaResponse = await petRpc<{ ok: boolean; meta?: PetInfoMeta }>(request, 'pet.info')
    if (metaResponse?.ok && metaResponse.meta) {
      const currentInfo = $petInfo.get()
      const merged = mergePetInfoMeta(currentInfo, metaResponse.meta)
      setPetInfo(merged)
    }
  } catch {
    // Graceful no-op on older backends
  }
}

export async function applyAdoptedPet(
  request: GatewayRequest,
  slug: string,
  displayName: string
): Promise<void> {
  updateLocalGallery(gallery => ({
    ...gallery,
    active: slug,
    enabled: true,
    pets: gallery.pets.some(p => p.slug === slug)
      ? gallery.pets.map(p => (p.slug === slug ? { ...p, displayName, installed: true } : p))
      : [...gallery.pets, { displayName, installed: true, slug, spritesheetUrl: '' }]
  }))
  await synchronizePetMetadata(request)
}

export function rankedGalleryPets(gallery: PetGallery | null, filterQuery = ''): GalleryPet[] {
  if (!gallery) {
    return []
  }

  const normalizedFilter = normalize(filterQuery)

  const calculateRank = (pet: GalleryPet): number =>
    (pet.generated ? 8 : 0) +
    (gallery.enabled && pet.slug === gallery.active ? 4 : 0) +
    (pet.installed ? 2 : 0) +
    (pet.curated ? 1 : 0)

  return gallery.pets
    .filter(pet => {
      if (/^clawd(-|$)/i.test(pet.slug)) {
        return false
      }
      if (!normalizedFilter) {
        return true
      }
      const slugMatch = pet.slug.toLowerCase().includes(normalizedFilter)
      const nameMatch = pet.displayName.toLowerCase().includes(normalizedFilter)
      return slugMatch || nameMatch
    })
    .sort((first, second) => calculateRank(second) - calculateRank(first))
}

function updateLocalGallery(updater: (current: PetGallery) => PetGallery): void {
  const currentSnapshot = $petGallery.get()
  if (currentSnapshot) {
    $petGallery.set(updater(currentSnapshot))
  }
}

async function executePetMutation(
  busyToken: string,
  fallbackMessage: string,
  request: GatewayRequest,
  action: () => Promise<void>
): Promise<boolean> {
  $petBusy.set(busyToken)
  $petGalleryError.set(null)

  try {
    await action()
    await synchronizePetMetadata(request)
    return true
  } catch (error) {
    if (isMissingRpcMethod(error)) {
      $petGalleryStatus.set('stale')
    } else {
      $petGalleryError.set(error instanceof Error ? error.message : fallbackMessage)
    }
    return false
  } finally {
    $petBusy.set(null)
  }
}

export function adoptPet(request: GatewayRequest, slug: string, fallbackMessage: string): Promise<boolean> {
  return executePetMutation(slug, fallbackMessage, request, async () => {
    await petRpc(request, 'pet.select', { slug })
    updateLocalGallery(g => ({
      ...g,
      enabled: true,
      active: slug,
      pets: g.pets.map(p => (p.slug === slug ? { ...p, installed: true } : p))
    }))
  })
}

export function setPetEnabled(
  request: GatewayRequest,
  enableMascot: boolean,
  copyContext: { noneAvailable: string; fallback: string }
): Promise<boolean> {
  const currentGallery = $petGallery.get()

  if (!enableMascot && !(currentGallery?.enabled ?? false)) {
    return Promise.resolve(true)
  }

  let selectedSlug = currentGallery?.active || ''

  if (enableMascot) {
    selectedSlug = selectedSlug || currentGallery?.pets.find(p => p.installed)?.slug || ''

    if (!selectedSlug) {
      $petGalleryError.set(copyContext.noneAvailable)
      return Promise.resolve(false)
    }
  }

  const token = enableMascot ? TOGGLE_ON : TOGGLE_OFF

  return executePetMutation(token, copyContext.fallback, request, async () => {
    if (enableMascot) {
      await petRpc(request, 'pet.select', { slug: selectedSlug })
    } else {
      await petRpc(request, 'pet.disable')
    }

    updateLocalGallery(g => ({
      ...g,
      enabled: enableMascot,
      active: enableMascot ? selectedSlug : g.active
    }))
  })
}

export const PET_SCALE_MIN = 0.1
export const PET_SCALE_MAX = 3.0
export const PET_SCALE_DEFAULT = 0.33

export const clampPetScale = (scaleValue: number): number =>
  Math.max(PET_SCALE_MIN, Math.min(PET_SCALE_MAX, scaleValue))

const WHEEL_RESCALE_CONSTANT = 0.0015

export function nextScaleFromWheel(currentScale: number | undefined, deltaY: number): number {
  const reference = currentScale ?? PET_SCALE_DEFAULT
  return clampPetScale(reference * Math.exp(-deltaY * WHEEL_RESCALE_CONSTANT))
}

let scaleDebounceTimer: ReturnType<typeof setTimeout> | undefined

export function setPetScale(request: GatewayRequest, targetScale: number): void {
  const normalizedScale = clampPetScale(targetScale)
  setPetInfo({ ...$petInfo.get(), scale: normalizedScale })

  clearTimeout(scaleDebounceTimer)
  scaleDebounceTimer = setTimeout(() => {
    petRpc<{ ok: boolean; scale?: number }>(request, 'pet.scale', { scale: normalizedScale })
      .then(res => {
        if (typeof res?.scale === 'number' && res.scale !== $petInfo.get().scale) {
          setPetInfo({ ...$petInfo.get(), scale: res.scale })
        }
      })
      .catch(() => {
        // Persistence auto-heals on succeeding interactions
      })
  }, 200)
}

export async function exportPet(
  request: GatewayRequest,
  slug: string,
  fallbackMessage: string
): Promise<boolean> {
  $petBusy.set(slug)
  $petGalleryError.set(null)

  try {
    const outcome = await petRpc<{ ok: boolean; filename: string; zipBase64: string }>(request, 'pet.export', { slug })

    if (!outcome?.ok || !outcome.zipBase64) {
      throw new Error(fallbackMessage)
    }

    const binaryData = Uint8Array.from(atob(outcome.zipBase64), ch => ch.charCodeAt(0))
    const temporaryObjectUrl = URL.createObjectURL(new Blob([binaryData], { type: 'application/zip' }))
    const downloadAnchor = document.createElement('a')
    downloadAnchor.href = temporaryObjectUrl
    downloadAnchor.download = outcome.filename || `${slug}.zip`
    downloadAnchor.click()
    URL.revokeObjectURL(temporaryObjectUrl)

    return true
  } catch (error) {
    $petGalleryError.set(error instanceof Error ? error.message : fallbackMessage)
    return false
  } finally {
    $petBusy.set(null)
  }
}

export function renamePet(
  request: GatewayRequest,
  slug: string,
  updatedName: string,
  fallbackMessage: string
): Promise<boolean> {
  const cleanTitle = updatedName.trim()

  if (!cleanTitle) {
    return Promise.resolve(false)
  }

  const previousTitle = $petGallery.get()?.pets.find(p => p.slug === slug)?.displayName ?? ''

  updateLocalGallery(g => ({
    ...g,
    pets: g.pets.map(p => (p.slug === slug ? { ...p, displayName: cleanTitle } : p))
  }))
  $petGalleryError.set(null)

  return (async () => {
    try {
      const outcome = await petRpc<{ ok: boolean; slug: string; displayName: string }>(request, 'pet.rename', {
        name: cleanTitle,
        slug
      })

      if (!outcome?.ok) {
        throw new Error(fallbackMessage)
      }

      const assignedSlug = outcome.slug || slug

      if (assignedSlug !== slug) {
        processThumbnailCache.delete(slug)
        updateLocalGallery(g => ({
          ...g,
          active: g.active === slug ? assignedSlug : g.active,
          pets: g.pets
            .filter(p => p.slug !== assignedSlug || p.slug === slug)
            .map(p => (p.slug === slug ? { ...p, displayName: outcome.displayName || cleanTitle, slug: assignedSlug } : p))
        }))
      }

      return true
    } catch (err) {
      updateLocalGallery(g => ({
        ...g,
        pets: g.pets.map(p => (p.slug === slug ? { ...p, displayName: previousTitle } : p))
      }))
      $petGalleryError.set(err instanceof Error ? err.message : fallbackMessage)
      return false
    }
  })()
}

export function removePet(
  request: GatewayRequest,
  slug: string,
  fallbackMessage: string
): Promise<boolean> {
  return executePetMutation(slug, fallbackMessage, request, async () => {
    await petRpc(request, 'pet.remove', { slug })
    processThumbnailCache.delete(slug)

    updateLocalGallery(g => ({
      ...g,
      active: g.active === slug ? '' : g.active,
      enabled: g.active === slug ? false : g.enabled,
      pets: g.pets.flatMap(p => {
        if (p.slug !== slug) {
          return [p]
        }
        return p.generated || !p.spritesheetUrl ? [] : [{ ...p, installed: false }]
      })
    }))
  })
}
