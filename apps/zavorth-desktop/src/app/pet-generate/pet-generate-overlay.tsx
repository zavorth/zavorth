import { useStore } from '@nanostores/react'

import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { useRouteOverlayActive } from '@/app/hooks/use-route-overlay-active'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import {
  $petGenDrafts,
  $petGenerateOpen,
  $petGenError,
  $petGenStatus,
  cleanupPetGenOnClose,
  closePetGenerate
} from '@/store/pet-generate'

import { PetGenerateContent } from './pet-generate-content'

export function PetGenerateOverlay() {
  const { t } = useI18n()
  const { requestGateway } = useGatewayRequest()
  const isOverlayOpen = useStore($petGenerateOpen)
  const currentGenStatus = useStore($petGenStatus)
  const lastGenError = useStore($petGenError)
  const activeDrafts = useStore($petGenDrafts)

  if (useRouteOverlayActive()) {
    return null
  }

  const handleOpenStateChange = (nextState: boolean) => {
    if (!nextState) {
      cleanupPetGenOnClose(requestGateway)
      closePetGenerate()
    }
  }

  const isSinglePetView =
    currentGenStatus === 'hatching' ||
    currentGenStatus === 'preview' ||
    currentGenStatus === 'adopting'
  const copy = t.commandCenter.generatePet

  const isAsyncWorkActive = currentGenStatus === 'generating' || currentGenStatus === 'hatching'
  const hasEncounteredTerminalError = currentGenStatus === 'error' && activeDrafts.length === 0
  const isInitialPromptPhase = currentGenStatus === 'idle' || currentGenStatus === 'ready'

  const bannerText = hasEncounteredTerminalError
    ? lastGenError || copy.genericError
    : isAsyncWorkActive
      ? copy.backgroundHint
      : isInitialPromptPhase
        ? copy.slowProviderHint
        : undefined

  return (
    <Dialog onOpenChange={handleOpenStateChange} open={isOverlayOpen}>
      <DialogContent
        aria-describedby={undefined}
        banner={bannerText}
        bannerTone={hasEncounteredTerminalError ? 'error' : 'info'}
        bodyClassName="gap-4 text-center"
        className={cn(isSinglePetView ? 'min-w-[17rem] max-w-[20rem]' : 'min-w-[19rem] max-w-[22rem]')}
        fitContent
      >
        {isOverlayOpen && <PetGenerateContent />}
      </DialogContent>
    </Dialog>
  )
}
