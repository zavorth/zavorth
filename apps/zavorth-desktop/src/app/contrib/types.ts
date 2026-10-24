import type { ComponentProps, ReactNode } from 'react'

import type { ChatView } from '../chat'
import type { ChatSidebar } from '../chat/sidebar'
import type { CommandCenterSection } from '../command-center'
import type { useGatewayRequest } from '../gateway/hooks/use-gateway-request'
import type { ModelMenuPanel } from '../shell/model-menu-panel'

export type GatewayRequester = ReturnType<typeof useGatewayRequest>['requestGateway']

export type SidebarActions = Pick<
  ComponentProps<typeof ChatSidebar>,
  | 'onArchiveSession'
  | 'onBranchSession'
  | 'onDeleteSession'
  | 'onLoadMoreMessaging'
  | 'onLoadMoreSessions'
  | 'onManageCronJob'
  | 'onNavigate'
  | 'onNewSessionInWorkspace'
  | 'onNewSessionSplit'
  | 'onResumeSession'
  | 'onTriggerCronJob'
>

export type ChatActions = Pick<
  ComponentProps<typeof ChatView>,
  | 'onAddContextRef'
  | 'onAddUrl'
  | 'onAttachDroppedItems'
  | 'onAttachImageBlob'
  | 'onAttachPrCommentUrl'
  | 'onAttachPastedText'
  | 'onBranchInNewChat'
  | 'onCancel'
  | 'onDeleteSelectedSession'
  | 'onDismissError'
  | 'onEdit'
  | 'onPasteClipboardImage'
  | 'onPickFiles'
  | 'onPickFolders'
  | 'onPickImages'
  | 'onReload'
  | 'onRemoveAttachment'
  | 'onRestoreToMessage'
  | 'onRetryResume'
  | 'onSteer'
  | 'onSteerHidden'
  | 'onSubmit'
  | 'onThreadMessagesChange'
  | 'onToggleSelectedPin'
  | 'onTranscribeAudio'
>

export interface WiringActions extends SidebarActions, ChatActions {
  readonly getGateway: () => ComponentProps<typeof ChatView>['gateway']
  readonly openAgents: () => void
  readonly openCommandCenterSection: (section: CommandCenterSection) => void
  readonly requestGateway: GatewayRequester
  readonly selectModel: ComponentProps<typeof ModelMenuPanel>['onSelectModel']
  readonly toggleCommandCenter: () => void
}

export interface WiringApi {
  readonly sidebar: ReactNode
  readonly chatRoutes: ReactNode
  readonly terminal: ReactNode
  readonly statusbar: ReactNode
}
