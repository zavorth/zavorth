import { useStore } from '@nanostores/react'
import { useEffect, useId } from 'react'

import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { StatusRow } from '@/components/chat/status-row'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import { ackFreeTierNotice, claimFreeTierNotice, freeTierNoticeClaim, releaseFreeTierNotice } from '@/store/free-tier'
import { openFreeTierSignIn } from '@/store/free-tier-sign-in'
import { setModelPickerOpen } from '@/store/session'

export function useFreeTierNoticeOwner(): boolean {
  const instanceId = useId()
  const activeClaimOwner = useStore(freeTierNoticeClaim())

  useEffect(() => {
    claimFreeTierNotice(instanceId)

    return () => releaseFreeTierNotice(instanceId)
  }, [instanceId])

  useEffect(() => {
    if (activeClaimOwner === null) {
      claimFreeTierNotice(instanceId)
    }
  }, [activeClaimOwner, instanceId])

  return activeClaimOwner === instanceId
}

export function FreeTierNoticeStrip() {
  const { requestGateway } = useGatewayRequest()
  const { t } = useI18n()
  const localizedCopy = t.freeTier

  const handleActionClick = (callbackAction?: () => void) => {
    void ackFreeTierNotice(requestGateway)
    callbackAction?.()
  }

  return (
    <StatusRow
      leading={<Codicon aria-hidden className="text-(--ui-text-tertiary)" name="account" size="0.8rem" />}
      trailing={
        <>
          <Button
            className="text-foreground/90 hover:text-foreground"
            onClick={() => handleActionClick(() => setModelPickerOpen(true))}
            size="micro"
            type="button"
            variant="text"
          >
            {localizedCopy.openModelPicker}
          </Button>
          <Button
            className="text-foreground/90 hover:text-foreground"
            onClick={() => handleActionClick(() => openFreeTierSignIn())}
            size="micro"
            type="button"
            variant="text"
          >
            {localizedCopy.signIn}
          </Button>
          <Button
            className="text-muted-foreground/75 hover:text-foreground/90"
            onClick={() => handleActionClick()}
            size="micro"
            type="button"
            variant="text"
          >
            {localizedCopy.dismiss}
          </Button>
        </>
      }
      trailingVisible
    >
      <span className="min-w-0 truncate text-[0.73rem] leading-4 text-foreground/92">
        <span className="font-medium">{localizedCopy.stripTitle}</span>
        <span className="text-muted-foreground/80"> {localizedCopy.stripBody}</span>
      </span>
    </StatusRow>
  )
}
