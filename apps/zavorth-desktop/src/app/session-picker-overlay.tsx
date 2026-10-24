import { useStore } from '@nanostores/react'

import { SessionPickerDialog } from '@/components/session-picker'
import { $gatewayState, $selectedStoredSessionId, $sessionPickerOpen, setSessionPickerOpen } from '@/store/session'

interface SessionPickerOverlayProps {
  onResume: (storedSessionId: string) => void
}

export function SessionPickerOverlay({ onResume }: SessionPickerOverlayProps) {
  const isPickerOpen = useStore($sessionPickerOpen)
  const isGatewayConnected = useStore($gatewayState) === 'open'
  const activeSessionIdentifier = useStore($selectedStoredSessionId)

  if (!isGatewayConnected) {
    return null
  }

  return (
    <SessionPickerDialog
      activeStoredSessionId={activeSessionIdentifier}
      onOpenChange={setSessionPickerOpen}
      onResume={onResume}
      open={isPickerOpen}
    />
  )
}
