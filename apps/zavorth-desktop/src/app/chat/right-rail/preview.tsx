import { useStore } from '@nanostores/react'
import type { ReactElement } from 'react'

import { $restartPreviewServer } from '@/app/contrib/panes'
import { $previewReloadRequest, $previewTabs } from '@/store/preview'

import { PreviewPane } from './preview-pane'

interface PreviewTilePaneProps {
  tabId: string
}

export function PreviewTilePane({ tabId }: PreviewTilePaneProps): ReactElement | null {
  const reloadTrigger = useStore($previewReloadRequest)
  const tabsList = useStore($previewTabs)
  const restartServerAction = useStore($restartPreviewServer)
  const currentTarget = tabsList.find(tab => tab.id === tabId)?.target

  if (!currentTarget) {
    return null
  }

  return (
    <PreviewPane
      embedded
      onRestartServer={currentTarget.kind === 'url' ? (restartServerAction ?? undefined) : undefined}
      reloadRequest={reloadTrigger}
      tabId={tabId}
      target={currentTarget}
    />
  )
}
