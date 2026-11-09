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

export const TOGGLE_ON = '\u0000on'
export const TOGGLE_OFF = '\u0000off'

export const PET_SCALE_MIN = 0.1
export const PET_SCALE_MAX = 3.0
export const PET_SCALE_DEFAULT = 0.33
const WHEEL_SENSITIVITY_COEFFICIENT = 0.0015

export function clampPetScale(scaleValue: number): number {
  return Math.max(PET_SCALE_MIN, Math.min(PET_SCALE_MAX, scaleValue))
}

export function nextScaleFromWheel(currentScale: number | undefined, scrollDeltaY: number): number {
  const reference = currentScale ?? PET_SCALE_DEFAULT
  return clampPetScale(reference * Math.exp(-scrollDeltaY * WHEEL_SENSITIVITY_COEFFICIENT))
}

export class PetGalleryRankingEngine {
  public static computePetRank(pet: GalleryPet, activeSlug: string, isGalleryActive: boolean): number {
    let score = 0
    if (pet.generated) score += 8
    if (isGalleryActive && pet.slug === activeSlug) score += 4
    if (pet.installed) score += 2
    if (pet.curated) score += 1
    return score
  }

  public static rank(gallery: PetGallery | null, searchQuery = ''): GalleryPet[] {
    if (!gallery) {
      return []
    }

    const needle = normalize(searchQuery)
    const isGalleryActive = gallery.enabled
    const activeSlug = gallery.active

    return gallery.pets
      .filter(pet => {
        if (/^clawd(-|$)/i.test(pet.slug)) {
          return false
        }
        if (!needle) {
          return true
        }
        return pet.slug.toLowerCase().includes(needle) || pet.displayName.toLowerCase().includes(needle)
      })
      .sort((alpha, beta) => {
        const rankAlpha = this.computePetRank(alpha, activeSlug, isGalleryActive)
        const rankBeta = this.computePetRank(beta, activeSlug, isGalleryActive)
        return rankBeta - rankAlpha
      })
  }
}

export class PetGalleryGatewayBridge {
  private static readonly thumbnailPromiseCache = new Map<string, Promise<string | null>>()
  private static activeGalleryFetchPromise: Promise<void> | null = null
  private static scaleDebounceTimer: ReturnType<typeof setTimeout> | undefined

  public static reset(): void {
    this.activeGalleryFetchPromise = null
    this.thumbnailPromiseCache.clear()
    clearTimeout(this.scaleDebounceTimer)
  }

  public static callRpc<T>(request: GatewayRequest, method: string, params: Record<string, unknown> = {}): Promise<T> {
    return request<T>(method, { ...params, profile: petProfile() })
  }

  public static fetchThumbnail(request: GatewayRequest, slug: string, customUrl?: string): Promise<string | null> {
    let existingPromise = this.thumbnailPromiseCache.get(slug)
    if (!existingPromise) {
      existingPromise = this.callRpc<{ ok: boolean; dataUri?: string }>(request, 'pet.thumb', {
        slug,
        url: customUrl ?? ''
      })
        .then(res => (res?.ok && res.dataUri ? res.dataUri : null))
        .catch(() => null)

      this.thumbnailPromiseCache.set(slug, existingPromise)
    }
    return existingPromise
  }

  public static invalidateThumbnail(slug: string): void {
    this.thumbnailPromiseCache.delete(slug)
  }

  public static async synchronizeMascotInfo(request: GatewayRequest): Promise<void> {
    try {
      let metadata: PetInfoMeta | null = null

      try {
        metadata = await this.callRpc<PetInfoMeta>(request, 'pet.info.meta')
      } catch (err) {
        if (!isMissingRpcMethod(err)) {
          throw err
        }

        const fullInfo = await this.callRpc<PetInfo>(request, 'pet.info')
        if (fullInfo) {
          setPetInfo(fullInfo)
        }
        return
      }

      if (!metadata) {
        return
      }

      if (!metadata.enabled) {
        setPetInfo({ enabled: false })
        return
      }

      const activeLocalInfo = $petInfo.get()
      if (hasPetSpriteForMeta(activeLocalInfo, metadata)) {
        const merged = mergePetInfoMeta(activeLocalInfo, metadata)
        if (merged !== activeLocalInfo) {
          setPetInfo(merged)
        }
        return
      }

      const fullRefreshedInfo = await this.callRpc<PetInfo>(request, 'pet.info')
      if (fullRefreshedInfo) {
        setPetInfo(fullRefreshedInfo)
      }
    } catch {
      // Retain active mascot on communication hiccups
    }
  }

  public static async executeGalleryLoad(request: GatewayRequest, force = false): Promise<void> {
    if (!force && $petGallery.get() && $petGalleryStatus.get() === 'ready') {
      return
    }

    if (this.activeGalleryFetchPromise) {
      return this.activeGalleryFetchPromise
    }

    this.activeGalleryFetchPromise = (async () => {
      if (!$petGallery.get()) {
        $petGalleryStatus.set('loading')
      }

      let localTierSuccess = false

      try {
        const [localCatalog] = await Promise.all([
          this.callRpc<PetGallery>(request, 'pet.gallery', { localOnly: true }),
          this.synchronizeMascotInfo(request)
        ])

        if (localCatalog) {
          $petGallery.set(localCatalog)
          $petGalleryStatus.set('ready')
          $petGalleryError.set(null)
          localTierSuccess = true
        }
      } catch (err) {
        if (isMissingRpcMethod(err)) {
          $petGalleryStatus.set('stale')
        } else if (!$petGallery.get()) {
          $petGalleryStatus.set('error')
          $petGalleryError.set(err instanceof Error ? err.message : 'Could not reach the petdex gallery.')
        }
      } finally {
        this.activeGalleryFetchPromise = null
      }

      if (localTierSuccess) {
        try {
          const remoteCatalog = await this.callRpc<PetGallery>(request, 'pet.gallery')
          if (remoteCatalog) {
            $petGallery.set(remoteCatalog)
            $petGalleryStatus.set('ready')
          }
        } catch {
          // Keep local catalog intact
        }
      }
    })()

    return this.activeGalleryFetchPromise
  }

  public static debounceScalePersistence(request: GatewayRequest, targetScale: number): void {
    clearTimeout(this.scaleDebounceTimer)
    this.scaleDebounceTimer = setTimeout(() => {
      this.callRpc<{ ok: boolean; scale?: number }>(request, 'pet.scale', { scale: targetScale })
        .then(result => {
          if (typeof result?.scale === 'number' && result.scale !== $petInfo.get().scale) {
            setPetInfo({ ...$petInfo.get(), scale: result.scale })
          }
        })
        .catch(() => {})
    }, 200)
  }
}

export const $petGallery = atom<PetGallery | null>(null)
export const $petGalleryStatus = atom<PetGalleryStatus>('idle')
export const $petGalleryError = atom<string | null>(null)
export const $petBusy = atom<string | null>(null)

export function resetPetGallery(): void {
  PetGalleryGatewayBridge.reset()
  $petGallery.set(null)
  $petGalleryStatus.set('idle')
  $petGalleryError.set(null)
  $petBusy.set(null)
}

export function loadPetThumb(request: GatewayRequest, slug: string, url?: string): Promise<string | null> {
  return PetGalleryGatewayBridge.fetchThumbnail(request, slug, url)
}

export function loadPetGallery(request: GatewayRequest, options: { force?: boolean } = {}): Promise<void> {
  return PetGalleryGatewayBridge.executeGalleryLoad(request, options.force)
}

function updateGalleryOptimistically(modifier: (current: PetGallery) => PetGallery): void {
  const current = $petGallery.get()
  if (current) {
    $petGallery.set(modifier(current))
  }
}

export async function applyAdoptedPet(request: GatewayRequest, slug: string, displayName: string): Promise<void> {
  updateGalleryOptimistically(gallery => {
    const petExists = gallery.pets.some(p => p.slug === slug)
    const updatedPets = petExists
      ? gallery.pets.map(p => (p.slug === slug ? { ...p, installed: true, displayName } : p))
      : [...gallery.pets, { slug, displayName, installed: true, spritesheetUrl: '' }]

    return {
      ...gallery,
      enabled: true,
      active: slug,
      pets: updatedPets
    }
  })

  await PetGalleryGatewayBridge.synchronizeMascotInfo(request)
}

export function rankedGalleryPets(gallery: PetGallery | null, query = ''): GalleryPet[] {
  return PetGalleryRankingEngine.rank(gallery, query)
}

async function runMascotAction(
  busyToken: string,
  errorFallback: string,
  request: GatewayRequest,
  action: () => Promise<void>
): Promise<boolean> {
  $petBusy.set(busyToken)
  $petGalleryError.set(null)

  try {
    await action()
    await PetGalleryGatewayBridge.synchronizeMascotInfo(request)
    return true
  } catch (err) {
    if (isMissingRpcMethod(err)) {
      $petGalleryStatus.set('stale')
    } else {
      $petGalleryError.set(err instanceof Error ? err.message : errorFallback)
    }
    return false
  } finally {
    $petBusy.set(null)
  }
}

export function adoptPet(request: GatewayRequest, slug: string, fallback: string): Promise<boolean> {
  return runMascotAction(slug, fallback, request, async () => {
    await PetGalleryGatewayBridge.callRpc(request, 'pet.select', { slug })
    updateGalleryOptimistically(g => ({
      ...g,
      enabled: true,
      active: slug,
      pets: g.pets.map(p => (p.slug === slug ? { ...p, installed: true } : p))
    }))
  })
}

export function setPetEnabled(
  request: GatewayRequest,
  on: boolean,
  copy: { noneAvailable: string; fallback: string }
): Promise<boolean> {
  const gallery = $petGallery.get()

  if (!on && !(gallery?.enabled ?? false)) {
    return Promise.resolve(true)
  }

  let resolvedSlug = gallery?.active || ''

  if (on) {
    resolvedSlug = resolvedSlug || gallery?.pets.find(p => p.installed)?.slug || ''
    if (!resolvedSlug) {
      $petGalleryError.set(copy.noneAvailable)
      return Promise.resolve(false)
    }
  }

  return runMascotAction(on ? TOGGLE_ON : TOGGLE_OFF, copy.fallback, request, async () => {
    if (on) {
      await PetGalleryGatewayBridge.callRpc(request, 'pet.select', { slug: resolvedSlug })
    } else {
      await PetGalleryGatewayBridge.callRpc(request, 'pet.disable')
    }

    updateGalleryOptimistically(g => ({
      ...g,
      enabled: on,
      active: on ? resolvedSlug : g.active
    }))
  })
}

export function setPetScale(request: GatewayRequest, scale: number): void {
  const clamped = clampPetScale(scale)
  setPetInfo({ ...$petInfo.get(), scale: clamped })
  PetGalleryGatewayBridge.debounceScalePersistence(request, clamped)
}

export async function exportPet(request: GatewayRequest, slug: string, fallback: string): Promise<boolean> {
  $petBusy.set(slug)
  $petGalleryError.set(null)

  try {
    const outcome = await PetGalleryGatewayBridge.callRpc<{ ok: boolean; filename: string; zipBase64: string }>(
      request,
      'pet.export',
      { slug }
    )

    if (!outcome?.ok || !outcome.zipBase64) {
      throw new Error(fallback)
    }

    const binaryData = Uint8Array.from(atob(outcome.zipBase64), ch => ch.charCodeAt(0))
    const downloadBlob = new Blob([binaryData], { type: 'application/zip' })
    const objectUrl = URL.createObjectURL(downloadBlob)
    const downloadAnchor = document.createElement('a')
    downloadAnchor.href = objectUrl
    downloadAnchor.download = outcome.filename || `${slug}.zip`
    downloadAnchor.click()
    URL.revokeObjectURL(objectUrl)

    return true
  } catch (err) {
    $petGalleryError.set(err instanceof Error ? err.message : fallback)
    return false
  } finally {
    $petBusy.set(null)
  }
}

export function renamePet(request: GatewayRequest, slug: string, name: string, fallback: string): Promise<boolean> {
  const normalizedName = name.trim()
  if (!normalizedName) {
    return Promise.resolve(false)
  }

  const previousName = $petGallery.get()?.pets.find(p => p.slug === slug)?.displayName ?? ''

  updateGalleryOptimistically(g => ({
    ...g,
    pets: g.pets.map(p => (p.slug === slug ? { ...p, displayName: normalizedName } : p))
  }))
  $petGalleryError.set(null)

  return (async () => {
    try {
      const response = await PetGalleryGatewayBridge.callRpc<{ ok: boolean; slug: string; displayName: string }>(
        request,
        'pet.rename',
        { slug, name: normalizedName }
      )

      if (!response?.ok) {
        throw new Error(fallback)
      }

      const assignedSlug = response.slug || slug
      if (assignedSlug !== slug) {
        PetGalleryGatewayBridge.invalidateThumbnail(slug)
        updateGalleryOptimistically(g => ({
          ...g,
          active: g.active === slug ? assignedSlug : g.active,
          pets: g.pets
            .filter(p => p.slug !== assignedSlug || p.slug === slug)
            .map(p => (p.slug === slug ? { ...p, slug: assignedSlug, displayName: response.displayName || normalizedName } : p))
        }))
      }

      return true
    } catch (err) {
      updateGalleryOptimistically(g => ({
        ...g,
        pets: g.pets.map(p => (p.slug === slug ? { ...p, displayName: previousName } : p))
      }))
      $petGalleryError.set(err instanceof Error ? err.message : fallback)
      return false
    }
  })()
}

export function removePet(request: GatewayRequest, slug: string, fallback: string): Promise<boolean> {
  return runMascotAction(slug, fallback, request, async () => {
    await PetGalleryGatewayBridge.callRpc(request, 'pet.remove', { slug })
    PetGalleryGatewayBridge.invalidateThumbnail(slug)
    updateGalleryOptimistically(g => ({
      ...g,
      enabled: g.active === slug ? false : g.enabled,
      active: g.active === slug ? '' : g.active,
      pets: g.pets.flatMap(pet => {
        if (pet.slug !== slug) {
          return [pet]
        }
        return pet.generated || !pet.spritesheetUrl ? [] : [{ ...pet, installed: false }]
      })
    }))
  })
}
