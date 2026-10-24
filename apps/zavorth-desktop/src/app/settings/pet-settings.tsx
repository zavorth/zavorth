import { useStore } from '@nanostores/react'
import { type ReactNode, useEffect, useState } from 'react'

import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { PetThumb } from '@/components/pet/pet-thumb'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { Download, Loader2, PawPrint, Pencil, Trash2 } from '@/lib/icons'
import { isSubmitEnter } from '@/lib/ime'
import { selectableCardClass } from '@/lib/selectable-card'
import { cn } from '@/lib/utils'
import { $petInfo, $petRoam, setPetRoam } from '@/store/pet'
import {
  $petBusy,
  $petGallery,
  $petGalleryError,
  $petGalleryStatus,
  adoptPet,
  exportPet as exportPetAction,
  type GalleryPet,
  loadPetGallery,
  loadPetThumb,
  PET_SCALE_DEFAULT,
  PET_SCALE_MAX,
  PET_SCALE_MIN,
  rankedGalleryPets,
  removePet as removePetAction,
  renamePet as renamePetAction,
  setPetEnabled,
  setPetScale
} from '@/store/pet-gallery'
import { $gatewayState } from '@/store/session'

import { ListRow, SectionHeading } from './primitives'

const GALLERY_RENDER_LIMIT = 60

export function PetSettings() {
  const { t } = useI18n()
  const copy = t.settings.appearance.pet
  const { requestGateway } = useGatewayRequest()
  const gatewayState = useStore($gatewayState)
  const petGalleryState = useStore($petGallery)
  const galleryLoadStatus = useStore($petGalleryStatus)
  const galleryErrorMessage = useStore($petGalleryError)
  const busyPetSlug = useStore($petBusy)
  const petInformation = useStore($petInfo)
  const isRoamActive = useStore($petRoam)

  const [searchQuery, setSearchQuery] = useState('')
  const [petPendingDeletion, setPetPendingDeletion] = useState<GalleryPet | null>(null)
  const [petBeingRenamed, setPetBeingRenamed] = useState<GalleryPet | null>(null)
  const [renameInputBuffer, setRenameInputBuffer] = useState('')
  const currentPetScale = petInformation.scale ?? PET_SCALE_DEFAULT

  useEffect(() => {
    if (gatewayState !== 'open') {
      return
    }

    void loadPetGallery(requestGateway)
  }, [gatewayState, requestGateway])

  const isMascotEnabled = petGalleryState?.enabled ?? false
  const activeMascotSlug = petGalleryState?.active ?? ''
  const mascotRoster = petGalleryState?.pets ?? []
  const hasStaleBackend = galleryLoadStatus === 'stale'

  const handleSelectMascot = (slug: string) => {
    void adoptPet(requestGateway, slug, copy.adoptFailed(slug)).then(success => {
      if (success) {
        triggerHaptic('crisp')
      }
    })
  }

  const handleRemoveMascot = (slug: string) => {
    void removePetAction(requestGateway, slug, copy.uninstallFailed(slug)).then(success => {
      if (success) {
        triggerHaptic('crisp')
      }
    })
  }

  const handleExportMascot = (slug: string) => {
    void exportPetAction(requestGateway, slug, copy.exportFailed(slug)).then(success => {
      if (success) {
        triggerHaptic('crisp')
      }
    })
  }

  const handleCommitRename = () => {
    if (!petBeingRenamed || !renameInputBuffer.trim()) {
      return
    }

    const { slug } = petBeingRenamed
    setPetBeingRenamed(null)
    triggerHaptic('crisp')
    void renamePetAction(requestGateway, slug, renameInputBuffer, copy.renameFailed(slug))
  }

  const handleToggleMascotPower = (powerOn: boolean) => {
    void setPetEnabled(requestGateway, powerOn, {
      noneAvailable: copy.noneAvailable,
      fallback: powerOn ? copy.turnOnFailed : copy.turnOffFailed
    }).then(success => {
      if (success) {
        triggerHaptic('crisp')
      }
    })
  }

  const orderedPets = rankedGalleryPets(petGalleryState, searchQuery)
  const visiblePets = orderedPets.slice(0, GALLERY_RENDER_LIMIT)

  return (
    <div>
      <SectionHeading icon={PawPrint} title={copy.title} />
      <p className="max-w-2xl text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height) text-(--ui-text-tertiary)">
        {copy.intro}
      </p>

      {hasStaleBackend && (
        <p className="mt-2 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-bg-quinary) px-3 py-2 text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height) text-(--ui-text-tertiary)">
          {copy.restartHint}
        </p>
      )}

      <div className="mt-2">
        <ListRow
          below={
            <>
              <input
                className="mt-3 w-full rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-bg-quinary) px-3 py-1.5 text-[length:var(--conversation-caption-font-size)] outline-none placeholder:text-(--ui-text-tertiary) focus:border-(--ui-stroke-secondary)"
                onChange={event => setSearchQuery(event.target.value)}
                placeholder={copy.searchPlaceholder}
                spellCheck={false}
                value={searchQuery}
              />
              <div className="mt-3 h-72 overflow-y-auto pr-1">
                {galleryLoadStatus === 'loading' && mascotRoster.length === 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {Array.from({ length: 6 }, (_, index) => (
                      <div className="flex items-center gap-2.5 px-2.5 py-2" key={index}>
                        <Skeleton className="size-10 shrink-0 rounded-md" />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <Skeleton className="h-3.5 w-24 max-w-full" />
                          <Skeleton className="h-3 w-16 max-w-full" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : mascotRoster.length === 0 ? (
                  <p className="text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
                    {copy.unreachable}
                  </p>
                ) : visiblePets.length === 0 ? (
                  <p className="wrap-anywhere text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
                    {copy.noMatch(searchQuery)}
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {visiblePets.map(pet => {
                      const isCurrentActive = isMascotEnabled && activeMascotSlug === pet.slug
                      const isCurrentlyBusy = busyPetSlug === pet.slug

                      return (
                        <div className="group relative" key={pet.slug}>
                          <button
                            className={cn(
                              'flex w-full items-center gap-2.5 px-2.5 py-2 text-left disabled:opacity-50',
                              selectableCardClass({ active: isCurrentActive, prominent: pet.installed })
                            )}
                            disabled={isCurrentlyBusy}
                            onClick={() => void handleSelectMascot(pet.slug)}
                            type="button"
                          >
                            <PetThumb
                              alt={pet.displayName}
                              load={(s, u) => loadPetThumb(requestGateway, s, u)}
                              slug={pet.slug}
                              url={pet.spritesheetUrl}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-[length:var(--conversation-text-font-size)] font-medium">
                                  {pet.displayName}
                                </span>
                                {pet.generated && (
                                  <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-px text-[0.625rem] font-medium text-primary">
                                    {copy.generatedTag}
                                  </span>
                                )}
                              </span>
                              <span className="block truncate text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
                                {pet.slug}
                                {pet.installed ? ` · ${copy.installedTag}` : ''}
                              </span>
                            </span>
                            {isCurrentlyBusy && (
                              <Loader2 className="size-4 shrink-0 animate-spin text-(--ui-text-tertiary)" />
                            )}
                          </button>
                          {!isCurrentlyBusy && (pet.installed || pet.generated) && (
                            <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
                              {pet.generated && (
                                <PetActionSlot
                                  icon={<Pencil className="size-3.5" />}
                                  label={copy.rename(pet.displayName)}
                                  onClick={() => {
                                    setRenameInputBuffer(pet.displayName)
                                    setPetBeingRenamed(pet)
                                  }}
                                />
                              )}
                              {pet.generated && (
                                <PetActionSlot
                                  icon={<Download className="size-3.5" />}
                                  label={copy.exportPet(pet.displayName)}
                                  onClick={() => handleExportMascot(pet.slug)}
                                />
                              )}
                              {pet.installed && (
                                <PetActionSlot
                                  danger
                                  icon={<Trash2 className="size-3.5" />}
                                  label={pet.generated ? copy.delete(pet.displayName) : copy.uninstall(pet.displayName)}
                                  onClick={() => (pet.generated ? setPetPendingDeletion(pet) : handleRemoveMascot(pet.slug))}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              <p className="mt-2 min-h-4 text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
                {galleryErrorMessage ? (
                  <span className="text-(--ui-red)">{galleryErrorMessage}</span>
                ) : orderedPets.length > GALLERY_RENDER_LIMIT ? (
                  copy.countCapped(GALLERY_RENDER_LIMIT, orderedPets.length)
                ) : (
                  copy.count(orderedPets.length)
                )}
              </p>
            </>
          }
          description={copy.chooseDesc}
          title={
            <div className="flex items-center justify-between gap-3">
              <span>{copy.chooseTitle}</span>
              <SegmentedControl
                onChange={id => void handleToggleMascotPower(id === 'on')}
                options={[
                  { id: 'off', label: copy.off },
                  { id: 'on', label: copy.on }
                ]}
                value={isMascotEnabled ? 'on' : 'off'}
              />
            </div>
          }
          wide
        />

        {isMascotEnabled && (
          <ListRow
            action={
              <div className="flex items-center gap-3">
                <input
                  aria-label={copy.scaleTitle}
                  className="h-1 w-40 cursor-pointer appearance-none rounded-full bg-(--ui-stroke-tertiary)"
                  max={PET_SCALE_MAX}
                  min={PET_SCALE_MIN}
                  onChange={event => {
                    triggerHaptic('selection')
                    setPetScale(requestGateway, Number(event.target.value))
                  }}
                  step={0.05}
                  style={{ accentColor: 'var(--dt-primary)' }}
                  type="range"
                  value={currentPetScale}
                />
                <span className="w-9 text-right text-[length:var(--conversation-caption-font-size)] tabular-nums text-(--ui-text-tertiary)">
                  {`${Math.round(currentPetScale * 100)}%`}
                </span>
              </div>
            }
            description={copy.scaleDesc}
            title={copy.scaleTitle}
          />
        )}

        {isMascotEnabled && (
          <ListRow
            action={
              <SegmentedControl
                onChange={id => {
                  setPetRoam(id === 'on')
                  triggerHaptic('crisp')
                }}
                options={[
                  { id: 'off', label: copy.off },
                  { id: 'on', label: copy.on }
                ]}
                value={isRoamActive ? 'on' : 'off'}
              />
            }
            description={copy.roamDesc}
            title={copy.roamTitle}
          />
        )}
      </div>

      <ConfirmDialog
        confirmLabel={copy.deleteConfirm}
        description={copy.deleteBody}
        destructive
        onClose={() => setPetPendingDeletion(null)}
        onConfirm={async () => {
          if (petPendingDeletion) {
            const ok = await removePetAction(
              requestGateway,
              petPendingDeletion.slug,
              copy.uninstallFailed(petPendingDeletion.slug)
            )

            if (!ok) {
              throw new Error(copy.uninstallFailed(petPendingDeletion.slug))
            }

            triggerHaptic('crisp')
          }
        }}
        open={petPendingDeletion !== null}
        title={petPendingDeletion ? copy.deleteTitle(petPendingDeletion.displayName) : ''}
      />

      <Dialog onOpenChange={isOpen => !isOpen && setPetBeingRenamed(null)} open={petBeingRenamed !== null}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{copy.renameTitle}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            onChange={event => setRenameInputBuffer(event.target.value)}
            onKeyDown={event => {
              if (isSubmitEnter(event)) {
                event.preventDefault()
                handleCommitRename()
              }
            }}
            placeholder={copy.renamePlaceholder}
            value={renameInputBuffer}
          />
          <DialogFooter>
            <Button onClick={() => setPetBeingRenamed(null)} type="button" variant="ghost">
              {t.common.cancel}
            </Button>
            <Button disabled={!renameInputBuffer.trim()} onClick={handleCommitRename}>
              {copy.renameSave}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function PetActionSlot({
  danger,
  icon,
  label,
  onClick
}: {
  readonly danger?: boolean
  readonly icon: ReactNode
  readonly label: string
  readonly onClick: () => void
}) {
  return (
    <Tip label={label}>
      <button
        aria-label={label}
        className={cn(
          'grid size-6 place-items-center rounded-md bg-(--ui-bg-elevated)/80 text-(--ui-text-tertiary) backdrop-blur-sm transition',
          danger ? 'hover:text-(--ui-red)' : 'hover:text-foreground'
        )}
        onClick={onClick}
        type="button"
      >
        {icon}
      </button>
    </Tip>
  )
}
