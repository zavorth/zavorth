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
import { ImageIcon, Sparkles } from '@/lib/icons'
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

  const genStatus = useStore($petGenStatus)
  const genError = useStore($petGenError)
  const isBackendAvailable = useStore($petGenAvailable)
  const isUnavailable = isBackendAvailable === false
  const draftsRoster = useStore($petGenDrafts)
  const selectedDraftIndex = useStore($petGenSelected)
  const previewPet = useStore($petGenPreview)
  const currentStage = useStore($petGenStage)

  const promptInput = useStore($petGenInput)
  const referenceDataUri = useStore($petGenRefImage)
  const referenceFileName = useStore($petGenRefName)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [pendingRemixDraft, setPendingRemixDraft] = useState<{ dataUri: string } | null>(null)

  useEffect(() => {
    void checkPetGenAvailable(requestGateway)
  }, [requestGateway])

  const isOperationBusy = genStatus === 'generating' || genStatus === 'hatching'
  const hasLoadedDrafts = draftsRoster.length > 0
  const isCurrentlyGenerating = genStatus === 'generating'

  const isDefaultEmptyView =
    !hasLoadedDrafts &&
    !isCurrentlyGenerating &&
    genStatus !== 'hatching' &&
    genStatus !== 'preview' &&
    genStatus !== 'adopting' &&
    genStatus !== 'stale'

  const triggerDraftGeneration = () => {
    if ((promptInput.trim() || referenceDataUri) && !isOperationBusy) {
      void generateDrafts(requestGateway, {
        prompt: promptInput.trim(),
        referenceImage: referenceDataUri ?? undefined
      })
    }
  }

  const handleClearReferenceImage = () => {
    $petGenRefImage.set(null)
    $petGenRefName.set('')
  }

  const handleSelectReferenceImage = (file: File | undefined) => {
    if (!file) {
      return
    }

    const formatReferenceError = (reason: unknown): string => {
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
        $petGenError.set(formatReferenceError(reason))

        if (!isOperationBusy) {
          $petGenStatus.set('error')
        }
      })
  }

  const handleSelectExamplePrompt = (exampleText: string) => {
    $petGenInput.set(exampleText)
    void generateDrafts(requestGateway, { prompt: exampleText })
  }

  const executeRemixDraft = (targetDraft: { dataUri: string }) => {
    void generateDrafts(requestGateway, {
      prompt: promptInput.trim(),
      referenceImage: targetDraft.dataUri
    })
  }

  const handleInitiateRemix = (targetDraft: { dataUri: string }) => {
    if (isOperationBusy) {
      return
    }

    if ($petGenRemixConfirmed.get()) {
      executeRemixDraft(targetDraft)
      return
    }

    setPendingRemixDraft(targetDraft)
  }

  const handleHatchSelectedDraft = () => {
    if (selectedDraftIndex === null) {
      return
    }

    if (isCurrentlyGenerating) {
      cancelGenerate()
    }

    void hatchSelected(requestGateway, {
      name: cleanPetName(promptInput),
      prompt: promptInput.trim()
    })
  }

  const handleAdoptPet = (nameString: string) => {
    void adoptHatched(requestGateway, nameString).then(result => {
      if (result.ok) {
        triggerHaptic('crisp')
        closePetGenerate()
      }
    })
  }

  const contextualDialogTitle =
    genStatus === 'hatching'
      ? copy.spawning
      : genStatus === 'preview' || genStatus === 'adopting'
        ? copy.hatched
        : copy.title

  const navigateToProvidersSettings = () => navigate(`${SETTINGS_ROUTE}?tab=providers`)

  const shouldRenderPromptInput =
    !isUnavailable &&
    genStatus !== 'hatching' &&
    genStatus !== 'preview' &&
    genStatus !== 'adopting'

  return (
    <>
      {isUnavailable ? (
        <DialogTitle className="sr-only">{copy.title}</DialogTitle>
      ) : (
        <DialogHeader>
          <DialogTitle icon={Sparkles}>{contextualDialogTitle}</DialogTitle>
        </DialogHeader>
      )}

      <div className={cn('flex min-h-0 flex-1 flex-col', isDefaultEmptyView ? 'gap-4' : 'gap-2.5')}>
        {shouldRenderPromptInput && (
          <div className="flex flex-col gap-1.5">
            <div className="relative">
              <Input
                autoFocus
                className="pr-9"
                onChange={event => $petGenInput.set(event.target.value)}
                onKeyDown={event => {
                  if (isSubmitEnter(event)) {
                    event.preventDefault()
                    triggerDraftGeneration()
                  }
                }}
                placeholder={copy.placeholder}
                value={promptInput}
              />
              <GenerateButton
                className="absolute right-1 top-1/2 -translate-y-1/2"
                disabled={!promptInput.trim() && !referenceDataUri}
                generating={isCurrentlyGenerating}
                generatingLabel={t.common.cancel}
                label={copy.generate}
                onCancel={discardDrafts}
                onGenerate={triggerDraftGeneration}
              />
            </div>

            <div className="flex items-center gap-2">
              <ProviderPicker />
              {referenceDataUri ? (
                <ReferenceChip
                  name={referenceFileName}
                  onRemove={handleClearReferenceImage}
                  src={referenceDataUri}
                />
              ) : (
                <button
                  className="ml-auto flex h-6 items-center gap-1.5 text-[0.6875rem] text-(--ui-text-tertiary) transition hover:text-foreground"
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
                handleSelectReferenceImage(event.target.files?.[0])
                event.target.value = ''
              }}
              ref={fileInputRef}
              type="file"
            />
          </div>
        )}

        {genStatus === 'error' && hasLoadedDrafts && (
          <Alert variant="destructive">
            <AlertDescription>{genError || copy.genericError}</AlertDescription>
          </Alert>
        )}

        {isUnavailable ? (
          <GenerateUnavailable onSetup={navigateToProvidersSettings} />
        ) : genStatus === 'stale' ? (
          <Alert variant="destructive">
            <AlertDescription>{copy.staleBackend}</AlertDescription>
          </Alert>
        ) : genStatus === 'hatching' ? (
          <HatchingView stage={currentStage} />
        ) : (genStatus === 'preview' || genStatus === 'adopting') && previewPet ? (
          <HatchPreview
            adopting={genStatus === 'adopting'}
            error={genError}
            onAdopt={handleAdoptPet}
            onDiscard={() => void discardHatched(requestGateway)}
            pet={previewPet}
          />
        ) : !hasLoadedDrafts && !isCurrentlyGenerating ? (
          <EmptyHint onExample={handleSelectExamplePrompt} />
        ) : (
          <DraftGrid
            drafts={draftsRoster}
            generating={isCurrentlyGenerating}
            hasDrafts={hasLoadedDrafts}
            onCancel={discardDrafts}
            onHatch={handleHatchSelectedDraft}
            onRemix={handleInitiateRemix}
            onSelect={index => $petGenSelected.set(index)}
            selected={selectedDraftIndex}
          />
        )}
      </div>

      <ConfirmDialog
        confirmLabel={copy.remix}
        description={copy.remixConfirmBody}
        onClose={() => setPendingRemixDraft(null)}
        onConfirm={() => {
          markRemixConfirmed()
          if (pendingRemixDraft) {
            executeRemixDraft(pendingRemixDraft)
          }
        }}
        open={pendingRemixDraft !== null}
        title={copy.remixConfirmTitle}
      />
    </>
  )
}
