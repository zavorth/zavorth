import { useStore } from '@nanostores/react'
import { useEffect, useMemo } from 'react'

import type { StatusbarItem } from '@/app/shell/statusbar-controls'
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/i18n'
import { Zap, ZapFilled } from '@/lib/icons'
import {
  $approvalModes,
  type ApprovalMode,
  type ApprovalModeRequester,
  setApprovalModeForProfile,
  syncApprovalModeForProfile
} from '@/store/approval-mode'

export function useApprovalModeStatusbarItem(
  profileIdentifier: string,
  requestGateway: ApprovalModeRequester
): StatusbarItem {
  const { t } = useI18n()
  const copy = t.shell.approvalMode
  const approvalModeMap = useStore($approvalModes)
  const currentMode = approvalModeMap[profileIdentifier.trim() || 'default'] ?? 'smart'

  const localizedLabels = useMemo<Record<ApprovalMode, string>>(
    () => ({ manual: copy.manual, smart: copy.smart, off: copy.off }),
    [copy.manual, copy.off, copy.smart]
  )

  const localizedDescriptions = useMemo<Record<ApprovalMode, string>>(
    () => ({
      manual: copy.manualDescription,
      smart: copy.smartDescription,
      off: copy.offDescription
    }),
    [copy.manualDescription, copy.offDescription, copy.smartDescription]
  )

  useEffect(() => {
    void syncApprovalModeForProfile(requestGateway, profileIdentifier).catch(() => undefined)
  }, [profileIdentifier, requestGateway])

  return {
    className: currentMode === 'off' ? 'bg-(--chrome-action-hover) text-foreground' : undefined,
    icon: currentMode === 'off' ? <ZapFilled className="size-3.5" /> : <Zap className="size-3.5 opacity-70" />,
    id: 'approval-mode',
    label: localizedLabels[currentMode],
    menuAlign: 'end',
    menuClassName: 'w-72 p-1',
    menuContent: (
      <>
        <DropdownMenuLabel>{copy.title}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          onValueChange={selectedMode => {
            void setApprovalModeForProfile(requestGateway, profileIdentifier, selectedMode as ApprovalMode).catch(
              () => undefined
            )
          }}
          value={currentMode}
        >
          {(['manual', 'smart', 'off'] as const).map(modeKey => (
            <DropdownMenuRadioItem className="items-start gap-2" key={modeKey} value={modeKey}>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-xs text-foreground">{localizedLabels[modeKey]}</span>
                <span className="text-[0.6875rem] leading-snug text-(--ui-text-tertiary)">
                  {localizedDescriptions[modeKey]}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </>
    ),
    title: copy.ariaLabel(localizedLabels[currentMode]),
    variant: 'menu'
  }
}
