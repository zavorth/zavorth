import { useStore } from '@nanostores/react'
import { useEffect, useMemo } from 'react'

import { StatusRow } from '@/app/command-palette/status-row'
import { HUD_ITEM, HUD_TEXT } from '@/app/floating-hud'
import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { PetThumb } from '@/components/pet/pet-thumb'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { Check, Egg, Loader2, PawPrint } from '@/lib/icons'
import { cn } from '@/lib/utils'
import {
  $petBusy,
  $petGallery,
  $petGalleryError,
  $petGalleryStatus,
  adoptPet,
  loadPetGallery,
  loadPetThumb,
  rankedGalleryPets,
  setPetEnabled
} from '@/store/pet-gallery'

export interface PetPalettePageProps {
  readonly search: string
  readonly onGenerate?: () => void
}

export function PetPalettePage({ search, onGenerate }: PetPalettePageProps) {
  const { t } = useI18n()
  const copy = t.commandCenter.pets
  const { requestGateway } = useGatewayRequest()

  const petGalleryState = useStore($petGallery)
  const loadStatus = useStore($petGalleryStatus)
  const lastError = useStore($petGalleryError)
  const busySlug = useStore($petBusy)

  useEffect(() => {
    void loadPetGallery(requestGateway)
  }, [requestGateway])

  const isEnabled = petGalleryState?.enabled ?? false
  const currentActiveSlug = petGalleryState?.active ?? ''

  const visiblePetList = useMemo(
    () => rankedGalleryPets(petGalleryState, search).slice(0, 50),
    [petGalleryState, search]
  )

  const handleAdoptSlug = (slug: string) => {
    void adoptPet(requestGateway, slug, copy.adoptFailed).then(success => {
      if (success) {
        triggerHaptic('crisp')
      }
    })
  }

  if (loadStatus === 'loading' && !petGalleryState) {
    return <StatusRow icon={<Loader2 className="size-3.5 animate-spin" />} text={copy.loading} />
  }

  if (loadStatus === 'stale') {
    return <StatusRow text={copy.staleBackend} tone="error" />
  }

  if (!petGalleryState?.pets.length && lastError) {
    return <StatusRow text={lastError} tone="error" />
  }

  const isAnyMutationPending = Boolean(busySlug)

  return (
    <div role="listbox">
      {onGenerate && (
        <button
          className={cn(
            'flex w-full items-center gap-2 rounded-md text-left text-foreground transition-colors hover:bg-(--chrome-action-hover)',
            HUD_ITEM,
            HUD_TEXT
          )}
          onClick={onGenerate}
          onMouseDown={event => event.preventDefault()}
          type="button"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-(--chrome-action-hover)">
            <Egg className="size-4" />
          </span>
          <span className="font-medium">{t.commandCenter.generatePet.title}</span>
        </button>
      )}

      {lastError && <p className="px-2 pb-1 pt-1.5 text-[0.6875rem] text-(--ui-red)">{lastError}</p>}

      {visiblePetList.length === 0 ? (
        <StatusRow text={copy.empty} />
      ) : (
        visiblePetList.map(pet => {
          const isSelected = isEnabled && pet.slug === currentActiveSlug
          const isTargetBusy = busySlug === pet.slug

          return (
            <button
              className={cn(
                'flex w-full items-center gap-2 rounded-md text-left transition-colors hover:bg-(--chrome-action-hover) disabled:opacity-60',
                HUD_ITEM,
                HUD_TEXT,
                isSelected && 'bg-(--chrome-action-hover)/70'
              )}
              disabled={isAnyMutationPending && !isTargetBusy}
              key={pet.slug}
              onClick={() => handleAdoptSlug(pet.slug)}
              onMouseDown={event => event.preventDefault()}
              role="option"
              type="button"
            >
              <PetThumb
                alt={pet.displayName}
                load={(s, u) => loadPetThumb(requestGateway, s, u)}
                size={32}
                slug={pet.slug}
                url={pet.spritesheetUrl}
              />
              <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-1.5">
                  <span className="truncate font-medium">{pet.displayName}</span>
                  {pet.generated && (
                    <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-px text-[0.625rem] font-medium text-primary">
                      {copy.generatedTag}
                    </span>
                  )}
                </span>
                <span className="truncate text-[0.6875rem] text-muted-foreground/80">
                  {pet.slug}
                  {pet.installed ? ` · ${copy.installed}` : ''}
                </span>
              </span>
              <span className="ml-auto flex shrink-0 items-center text-[0.6875rem] text-muted-foreground">
                {isTargetBusy ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : isSelected ? (
                  <Check className="size-3.5 text-foreground" />
                ) : null}
              </span>
            </button>
          )
        })
      )}
    </div>
  )
}

export function PetInlineToggle() {
  const { t } = useI18n()
  const copy = t.commandCenter.pets
  const { requestGateway } = useGatewayRequest()
  const gallery = useStore($petGallery)
  const busy = useStore($petBusy)

  if (!gallery) {
    return null
  }

  const isEnabled = gallery.enabled

  const togglePower = () => {
    void setPetEnabled(requestGateway, !isEnabled, {
      noneAvailable: copy.noneAvailable,
      fallback: copy.toggleFailed(!isEnabled)
    }).then(success => {
      if (success) {
        triggerHaptic('crisp')
      }
    })
  }

  return (
    <button
      aria-label={isEnabled ? copy.turnOff : copy.turnOn}
      aria-pressed={isEnabled}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md p-1.5 transition-colors disabled:opacity-50',
        isEnabled
          ? 'bg-(--chrome-action-hover) text-foreground'
          : 'text-muted-foreground hover:bg-(--chrome-action-hover)/60'
      )}
      disabled={Boolean(busy)}
      onClick={togglePower}
      onMouseDown={event => event.preventDefault()}
      title={isEnabled ? copy.turnOff : copy.turnOn}
      type="button"
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : <PawPrint className="size-4" />}
    </button>
  )
}
