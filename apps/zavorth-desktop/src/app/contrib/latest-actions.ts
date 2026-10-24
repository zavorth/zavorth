import type { ChatActions, SidebarActions } from './types'

function wrapLatestOptional<A extends unknown[], R>(
  reader: () => ((...args: A) => R) | undefined
): ((...args: A) => R) | undefined {
  return reader() ? (...args: A) => reader()!(...args) : undefined
}

export function latestChatActions(actions: ChatActions): ChatActions {
  return {
    onAddContextRef: (...args) => actions.onAddContextRef(...args),
    onAddUrl: (...args) => actions.onAddUrl(...args),
    onAttachDroppedItems: (...args) => actions.onAttachDroppedItems(...args),
    onAttachImageBlob: (...args) => actions.onAttachImageBlob(...args),
    onAttachPastedText: wrapLatestOptional(() => actions.onAttachPastedText),
    onAttachPrCommentUrl: wrapLatestOptional(() => actions.onAttachPrCommentUrl),
    onBranchInNewChat: wrapLatestOptional(() => actions.onBranchInNewChat),
    onCancel: (...args) => actions.onCancel(...args),
    onDeleteSelectedSession: (...args) => actions.onDeleteSelectedSession(...args),
    onDismissError: wrapLatestOptional(() => actions.onDismissError),
    onEdit: (...args) => actions.onEdit(...args),
    onPasteClipboardImage: (...args) => actions.onPasteClipboardImage(...args),
    onPickFiles: (...args) => actions.onPickFiles(...args),
    onPickFolders: (...args) => actions.onPickFolders(...args),
    onPickImages: (...args) => actions.onPickImages(...args),
    onReload: (...args) => actions.onReload(...args),
    onRemoveAttachment: (...args) => actions.onRemoveAttachment(...args),
    onRestoreToMessage: wrapLatestOptional(() => actions.onRestoreToMessage),
    onRetryResume: (...args) => actions.onRetryResume(...args),
    onSteer: (...args) => actions.onSteer(...args),
    onSteerHidden: wrapLatestOptional(() => actions.onSteerHidden),
    onSubmit: (...args) => actions.onSubmit(...args),
    onThreadMessagesChange: (...args) => actions.onThreadMessagesChange(...args),
    onToggleSelectedPin: (...args) => actions.onToggleSelectedPin(...args),
    onTranscribeAudio: wrapLatestOptional(() => actions.onTranscribeAudio)
  }
}

export function latestSidebarActions(actions: SidebarActions): SidebarActions {
  return {
    onArchiveSession: (...args) => actions.onArchiveSession(...args),
    onBranchSession: (...args) => actions.onBranchSession(...args),
    onDeleteSession: (...args) => actions.onDeleteSession(...args),
    onLoadMoreMessaging: wrapLatestOptional(() => actions.onLoadMoreMessaging),
    onLoadMoreSessions: (...args) => actions.onLoadMoreSessions(...args),
    onManageCronJob: (...args) => actions.onManageCronJob(...args),
    onNavigate: (...args) => actions.onNavigate(...args),
    onNewSessionInWorkspace: (...args) => actions.onNewSessionInWorkspace(...args),
    onNewSessionSplit: (...args) => actions.onNewSessionSplit(...args),
    onResumeSession: (...args) => actions.onResumeSession(...args),
    onTriggerCronJob: (...args) => actions.onTriggerCronJob(...args)
  }
}
