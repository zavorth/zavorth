import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { SETTINGS_ROUTE } from '@/app/routes'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { GenerateButton } from '@/components/ui/generate-button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { Egg, ImageIcon } from '@/lib/icons'
import { isSubmitEnter } from '@/lib/ime'
import { cn } from '@/lib/utils'
import {
  $petGenAvailable,
  $petGenDrafts,
  $petGenError,
  $petGenInput,
  $petGenPreview,
  $petGenRefImage,
  $petGenRefName,
  $petGenRemixConfirmed,
  $petGenSelected,
  $petGenStage,
  $petGenStatus,
  adoptHatched,
  cancelGenerate,
  checkPetGenAvailable,
  cleanPetName,
  closePetGenerate,
  discardDrafts,
  discardHatched,
  generateDrafts,
  hatchSelected,
  markRemixConfirmed
} from '@/store/pet-generate'

import { DraftGrid } from './components/draft-grid'
import { EmptyHint } from './components/empty-hint'
import { GenerateUnavailable } from './components/generate-unavailable'
import { HatchPreview } from './components/hatch-preview'
import { HatchingView } from './components/hatching-view'
import { ProviderPicker } from './components/provider-picker'
import { ReferenceChip } from './components/reference-chip'
import { readReferenceImage } from './lib/read-reference-image'

export function PetGenerateContent() {
  const { t } = useI18n()
  const copy = t.commandCenter.generatePet
  const { requestGateway } = useGatewayRequest()
  const navigate = useNavigate()

  const status = useStore($petGenStatus)
  const error = useStore($petGenError)
  const available = useStore($petGenAvailable)
  const isBackendUnavailable = available === false
  const drafts = useStore($petGenDrafts)
  const selectedIndex = useStore($petGenSelected)
  const preview = useStore($petGenPreview)
  const stage = useStore($petGenStage)

  const promptInput = useStore($petGenInput)
  const refImage = useStore($petGenRefImage)
  const refName = useStore($petGenRefName)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [pendingRemixTarget, setPendingRemixTarget] = useState<{ dataUri: string } | null>(null)

  useEffect(() => {
    void checkPetGenAvailable(requestGateway)
  }, [requestGateway])

  const isOperationBusy = status === 'generating' || status === 'hatching'
  const hasExistingDrafts = drafts.length > 0
  const isGeneratingActive = status === 'generating'

  const isInitialEmptyView =
    !hasExistingDrafts &&
    !isGeneratingActive &&
    status !== 'hatching' &&
    status !== 'preview' &&
    status !== 'adopting' &&
    status !== 'stale'

  const executeGeneration = () => {
    if ((promptInput.trim() || refImage) && !isOperationBusy) {
      void generateDrafts(requestGateway, { prompt: promptInput.trim(), referenceImage: refImage ?? undefined })
    }
  }

  const handleClearReference = () => {
    $petGenRefImage.set(null)
    $petGenRefName.set('')
  }

  const handleSelectReference = (file: File | undefined) => {
    if (!file) {
      return
    }

    const parseReferenceError = (reason: unknown): string => {
      const msg = reason instanceof Error ? reason.message.toLowerCase() : ''
      return msg.includes('too large') ? copy.referenceImageTooLarge : copy.referenceImageInvalid
    }

    void readReferenceImage(file)
      .then(dataUri => {
        $petGenRefImage.set(dataUri)
        $petGenRefName.set(file.name)

        if ($petGenStatus.get() === 'error' && $petGenDrafts.get().length === 0) {
          $petGenStatus.set('idle')
          $petGenError.set(null)
        }
      })
      .catch(reason => {
        $petGenRefImage.set(null)
        $petGenRefName.set('')
        $petGenError.set(parseReferenceError(reason))

        if (!isOperationBusy) {
          $petGenStatus.set('error')
        }
      })
  }

  const handleApplyExamplePrompt = (example: string) => {
    $petGenInput.set(example)
    void generateDrafts(requestGateway, { prompt: example })
  }

  const handleExecuteRemix = (target: { dataUri: string }) => {
    void generateDrafts(requestGateway, { prompt: promptInput.trim(), referenceImage: target.dataUri })
  }

  const handleInitiateRemix = (target: { dataUri: string }) => {
    if (isOperationBusy) {
      return
    }

    if ($petGenRemixConfirmed.get()) {
      handleExecuteRemix(target)
      return
    }

    setPendingRemixTarget(target)
  }

  const handleHatchSelected = () => {
    if (selectedIndex === null) {
      return
    }

    if (isGeneratingActive) {
      cancelGenerate()
    }

    void hatchSelected(requestGateway, { name: cleanPetName(promptInput), prompt: promptInput.trim() })
  }

  const handleAdoptPet = (finalPetName: string) => {
    void adoptHatched(requestGateway, finalPetName).then(result => {
      if (result.ok) {
        triggerHaptic('crisp')
        closePetGenerate()
      }
    })
  }

  const currentHeaderTitle =
    status === 'hatching'
      ? copy.spawning
      : status === 'preview' || status === 'adopting'
        ? copy.hatched
        : copy.title

  const handleOpenProvidersSettings = () => navigate(`${SETTINGS_ROUTE}?tab=providers`)

  const shouldRenderPromptSection =
    !isBackendUnavailable && status !== 'hatching' && status !== 'preview' && status !== 'adopting'

  return (
    <>
      {isBackendUnavailable ? (
        <DialogTitle className="sr-only">{copy.title}</DialogTitle>
      ) : (
        <DialogHeader>
          <DialogTitle icon={Egg}>{currentHeaderTitle}</DialogTitle>
        </DialogHeader>
      )}

      <div className={cn('flex min-h-0 flex-1 flex-col', isInitialEmptyView ? 'gap-4' : 'gap-2.5')}>
        {shouldRenderPromptSection ? (
          <div className="flex flex-col gap-1.5">
            <div className="relative">
              <Input
                autoFocus
                className="pr-9 rounded-xl border border-white/10 bg-background/60 shadow-sm backdrop-blur-md"
                onChange={event => $petGenInput.set(event.target.value)}
                onKeyDown={event => {
                  if (isSubmitEnter(event)) {
                    event.preventDefault()
                    executeGeneration()
                  }
                }}
                placeholder={copy.placeholder}
                value={promptInput}
              />
              <GenerateButton
                className="absolute right-1 top-1/2 -translate-y-1/2"
                disabled={!promptInput.trim() && !refImage}
                generating={isGeneratingActive}
                generatingLabel={t.common.cancel}
                label={copy.generate}
                onCancel={discardDrafts}
                onGenerate={executeGeneration}
              />
            </div>

            <div className="flex items-center gap-2">
              <ProviderPicker />
              {refImage ? (
                <ReferenceChip name={refName} onRemove={handleClearReference} src={refImage} />
              ) : (
                <button
                  className="ml-auto flex h-6 items-center gap-1.5 text-[0.6875rem] text-(--ui-text-tertiary) transition-colors hover:text-foreground"
                  onClick={() => fileInputRef.current?.click()}
                  type="button"
                >
                  <ImageIcon className="size-3" />
                  Add a reference
                </button>
              )}
            </div>

            <Input
              accept="image/*"
              className="hidden"
              onChange={event => {
                handleSelectReference(event.target.files?.[0])
                event.target.value = ''
              }}
              ref={fileInputRef}
              type="file"
            />
          </div>
        ) : null}

        {status === 'error' && hasExistingDrafts ? (
          <Alert className="rounded-xl border border-red-500/20 bg-red-500/10 backdrop-blur-md" variant="destructive">
            <AlertDescription>{error || copy.genericError}</AlertDescription>
          </Alert>
        ) : null}

        {isBackendUnavailable ? (
          <GenerateUnavailable onSetup={handleOpenProvidersSettings} />
        ) : status === 'stale' ? (
          <Alert className="rounded-xl border border-red-500/20 bg-red-500/10 backdrop-blur-md" variant="destructive">
            <AlertDescription>{copy.staleBackend}</AlertDescription>
          </Alert>
        ) : status === 'hatching' ? (
          <HatchingView stage={stage} />
        ) : (status === 'preview' || status === 'adopting') && preview ? (
          <HatchPreview
            adopting={status === 'adopting'}
            error={error}
            onAdopt={handleAdoptPet}
            onDiscard={() => void discardHatched(requestGateway)}
            pet={preview}
          />
        ) : !hasExistingDrafts && !isGeneratingActive ? (
          <EmptyHint onExample={handleApplyExamplePrompt} />
        ) : (
          <DraftGrid
            drafts={drafts}
            generating={isGeneratingActive}
            hasDrafts={hasExistingDrafts}
            onCancel={discardDrafts}
            onHatch={handleHatchSelected}
            onRemix={handleInitiateRemix}
            onSelect={idx => $petGenSelected.set(idx)}
            selected={selectedIndex}
          />
        )}
      </div>

      <ConfirmDialog
        confirmLabel={copy.remix}
        description={copy.remixConfirmBody}
        onClose={() => setPendingRemixTarget(null)}
        onConfirm={() => {
          markRemixConfirmed()
          if (pendingRemixTarget) {
            handleExecuteRemix(pendingRemixTarget)
          }
        }}
        open={pendingRemixTarget !== null}
        title={copy.remixConfirmTitle}
      />
    </>
  )
}
