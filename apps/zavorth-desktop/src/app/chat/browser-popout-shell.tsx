import type { CSSProperties } from 'react'

import { PanelEmpty } from '@/app/overlays/panel'
import { TITLEBAR_HEIGHT } from '@/app/shell/titlebar'
import { useI18n } from '@/i18n'
import { windowBrowserTabId } from '@/store/windows'

import { PreviewTilePane } from './right-rail/preview'

export function BrowserPopoutShell() {
  const { t } = useI18n()
  const activeBrowserTabId = windowBrowserTabId()

  const titlebarStyleDescriptor: CSSProperties = {
    '--titlebar-height': `${TITLEBAR_HEIGHT}px`
  } as CSSProperties

  return (
    <div
      className="flex h-screen min-h-0 w-screen flex-col bg-(--ui-bg-chrome) text-(--ui-text-primary) selection:bg-primary/20"
      data-contrib-shell=""
      style={titlebarStyleDescriptor}
    >
      <div
        aria-hidden="true"
        className="relative shrink-0 bg-(--ui-bg-chrome) border-b border-white/5 backdrop-blur-md"
        style={{ height: TITLEBAR_HEIGHT }}
      >
        <div className="pointer-events-none absolute inset-y-0 left-0 w-(--titlebar-controls-left,14px) [-webkit-app-region:drag]" />
        <div className="pointer-events-none absolute inset-y-0 left-[calc(var(--titlebar-controls-left,14px)+(var(--titlebar-control-size,24px)*2)+0.75rem)] right-[calc(var(--titlebar-tools-right,0.75rem)+0.75rem)] [-webkit-app-region:drag]" />
      </div>

      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-background">
        {activeBrowserTabId ? (
          <PreviewTilePane tabId={activeBrowserTabId} />
        ) : (
          <div className="grid h-full place-items-center">
            <PanelEmpty description={t.preview.web.blankPageBody} icon="globe" />
          </div>
        )}
      </div>
    </div>
  )
}
