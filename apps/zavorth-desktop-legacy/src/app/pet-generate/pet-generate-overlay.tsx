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
  const isOpen = useStore($petGenerateOpen)
  const status = useStore($petGenStatus)
  const error = useStore($petGenError)
  const drafts = useStore($petGenDrafts)

  if (useRouteOverlayActive()) {
    return null
  }

  const handleOpenChange = (nextState: boolean) => {
    if (!nextState) {
      cleanupPetGenOnClose(requestGateway)
      closePetGenerate()
    }
  }

  const isSingleCardPhase = status === 'hatching' || status === 'preview' || status === 'adopting'
  const copy = t.commandCenter.generatePet

  const isWorking = status === 'generating' || status === 'hatching'
  const hasEncounteredError = status === 'error' && drafts.length === 0
  const isInputPhase = status === 'idle' || status === 'ready'

  const bannerText = hasEncounteredError
    ? error || copy.genericError
    : isWorking
      ? copy.backgroundHint
      : isInputPhase
        ? copy.slowProviderHint
        : undefined

  return (
    <Dialog onOpenChange={handleOpenChange} open={isOpen}>
      <DialogContent
        aria-describedby={undefined}
        banner={bannerText}
        bannerTone={hasEncounteredError ? 'error' : 'info'}
        bodyClassName="gap-4 text-center"
        className={cn(
          'rounded-3xl border border-white/15 bg-background/85 shadow-2xl backdrop-blur-2xl',
          isSingleCardPhase ? 'min-w-[17rem] max-w-[20rem]' : 'min-w-[19rem] max-w-[22rem]'
        )}
        fitContent
      >
        {isOpen ? <PetGenerateContent /> : null}
      </DialogContent>
    </Dialog>
  )
}
