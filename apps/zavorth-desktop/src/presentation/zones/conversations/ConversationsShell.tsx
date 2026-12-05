import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { MediaLightbox } from '@zavorth/ui/features/chat';
import type {
  Channel,
  ConversationCategory,
  ConversationId,
  ConversationMember,
  ConversationMemberRole,
  ConversationSpace,
  ConversationTarget,
  FederatedPeerPingResult,
  HostEndpointCandidate,
  HostTransportAdapterKind,
  Message,
  MessageId,
  OrgId,
  PermissionFlag,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
  PresenceStatus,
  SpaceInvite,
  SpaceInviteKind,
  SpaceMember,
} from '@zavorth/gateway-client-core';
import type { ConversationApprovalItem } from '@/core/approval/ConversationApprovalContract';
import type { ConversationService, ConversationServiceSendResult } from '@/core/conversation/ConversationService';
import {
  selectDirectConversation,
  selectedConversationStore,
  selectRoomConversation,
} from '@/core/conversation/ConversationStore';
import {
  $lightboxRequest,
  openMediaLightbox,
  openUrlExternally,
  openUrlInEmbeddedBrowser,
} from '@/core/workspace/surfaceNavigationStore';
import { AccessContextPanel } from './AccessContextPanel';
import { ActiveConversation, type LiveConversationAgentRun } from './ActiveConversation';
import type { AwaitingReplyItem } from './AwaitingRepliesBar';
import { ChannelSettingsDialog, type AddMemberInput, type UpdateChannelInput } from './ChannelSettingsDialog';
import type { SaveCategoryInput } from './CategorySettingsDialog';
import type { MentionInboxItem } from './ConversationHeader';
import type { ReactionEntry } from './MessageReactions';
import {
  ConversationList,
  type CreateChannelInput,
  type CreateDmInput,
  type FollowedThreadSummary,
} from './ConversationList';
import type { MentionOption } from './MentionAutocomplete';
import { QuickChannelSwitcher } from './QuickChannelSwitcher';
import { ThreadPanel } from './ThreadPanel';

export interface ConversationsShellProps {
  readonly channels: readonly Channel[];
  readonly categories?: readonly ConversationCategory[];
  readonly spaces?: readonly ConversationSpace[];
  readonly activeSpaceId?: OrgId | null;
  readonly onSelectSpace?: (spaceId: OrgId) => void;
  readonly onCreateSpace?: (input: {
    readonly name: string;
    readonly description?: string;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly allowExternalZavorthPeers?: boolean;
  }) => Promise<void>;
  readonly onUpdateSpace?: (params: {
    readonly spaceId: string;
    readonly name?: string;
    readonly description?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly allowExternalZavorthPeers?: boolean;
    readonly transportAdapter?: HostTransportAdapterKind | null;
    readonly hostEndpoint?: string | null;
  }) => Promise<void>;
  readonly onLoadSpaceMembers?: (spaceId: string) => Promise<readonly SpaceMember[]>;
  readonly onLoadTransportEndpoints?: (spaceId: string) => Promise<readonly HostEndpointCandidate[]>;
  readonly onDeleteSpace?: (spaceId: string) => Promise<void>;
  readonly onUpdateSpaceMemberRole?: (params: {
    readonly spaceId: string;
    readonly memberType: 'person' | 'zavorth_peer';
    readonly memberId: string;
    readonly role: ConversationMemberRole;
  }) => Promise<SpaceMember | null>;
  readonly onRemoveSpaceMember?: (params: {
    readonly spaceId: string;
    readonly memberType: 'person' | 'zavorth_peer';
    readonly memberId: string;
  }) => Promise<boolean>;
  readonly onPingSpacePeer?: (params: {
    readonly spaceId: string;
    readonly memberId: string;
  }) => Promise<FederatedPeerPingResult | null>;
  readonly onLoadSpaceInvites?: (spaceId: string) => Promise<readonly SpaceInvite[]>;
  readonly onCreateSpaceInvite?: (params: {
    readonly spaceId: string;
    readonly kind: SpaceInviteKind;
    readonly role: ConversationMemberRole;
    readonly label?: string;
    readonly expiresInHours?: number | null;
  }) => Promise<SpaceInvite | null>;
  readonly onRevokeSpaceInvite?: (code: string) => Promise<void>;
  readonly onAcceptSpaceInvite?: (code: string) => Promise<void>;
  readonly members: readonly ConversationMember[];
  readonly messages: readonly Message[];
  readonly followedThreads?: readonly FollowedThreadSummary[];
  readonly pinnedMessageIds?: ReadonlySet<MessageId>;
  readonly threadReplyCounts?: ReadonlyMap<MessageId, number>;
  readonly reactionsByMessage?: Readonly<Record<string, readonly ReactionEntry[]>>;
  readonly mentions?: readonly MentionInboxItem[];
  readonly approvals?: readonly ConversationApprovalItem[];
  readonly busyApprovalIds?: ReadonlySet<string>;
  readonly unreadByConversation?: ReadonlyMap<ConversationId, number>;
  readonly presenceBySubject?: ReadonlyMap<string, PresenceStatus>;
  readonly typers?: readonly string[];
  readonly liveAgentRun?: LiveConversationAgentRun | null;
  readonly awaitingReplies?: readonly AwaitingReplyItem[];
  readonly mentionOptions?: readonly MentionOption[];
  readonly onTypingChange?: (typing: boolean) => void;
  readonly onStopAgentRun?: (agentId?: string) => void;
  readonly onSelectBot?: (botId: string) => void;
  readonly activeThread?: {
    readonly rootMessage: Message;
    readonly replies: readonly Message[];
    readonly followed: boolean;
    readonly unreadCount: number;
  } | null;
  readonly service: Pick<ConversationService, 'send'>;
  readonly loading?: boolean;
  readonly hasMore?: boolean;
  readonly reconnecting?: boolean;
  readonly error?: string | null;
  readonly onSelectChannel?: (channel: Channel) => void;
  readonly onSelectThread?: (conversationId: ConversationId, threadId: MessageId) => void;
  readonly onCreateChannel?: (input: CreateChannelInput) => Promise<void> | void;
  readonly onCreateDm?: (input: CreateDmInput) => Promise<void> | void;
  readonly onCreateCategory?: (input: SaveCategoryInput) => Promise<void> | void;
  readonly onUpdateCategory?: (categoryId: string, input: SaveCategoryInput) => Promise<void> | void;
  readonly onDeleteCategory?: (categoryId: string) => Promise<void> | void;
  readonly onMoveChannelToCategory?: (channelId: ConversationId, categoryId: string | null) => Promise<void> | void;
  readonly onLoadPermissions?: (scopeType: PermissionScopeType, scopeId: string) => Promise<readonly PermissionOverride[]>;
  readonly onSavePermission?: (params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
    readonly allow: readonly PermissionFlag[];
    readonly deny: readonly PermissionFlag[];
  }) => Promise<void>;
  readonly onDeletePermission?: (params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
  }) => Promise<void>;
  readonly onUpdateChannel?: (patch: UpdateChannelInput) => Promise<void> | void;
  readonly onAddMember?: (input: AddMemberInput) => Promise<void> | void;
  readonly onRemoveMember?: (memberType: 'person' | 'agent', memberId: string) => Promise<void> | void;
  readonly onToggleAutoReply?: (memberId: string, nextAutoReply: boolean) => Promise<void> | void;
  readonly onLeaveChannel?: () => Promise<void> | void;
  readonly onToggleReaction?: (messageId: MessageId, emoji: string) => void;
  readonly onMarkMentionRead?: (notificationId: string) => void;
  readonly onEditMessage?: (messageId: MessageId, body: string) => Promise<void> | void;
  readonly onDeleteMessage?: (messageId: MessageId) => Promise<void> | void;
  readonly onLoadOlder?: () => void;
  readonly onOpenThread?: (message: Message) => void;
  readonly onCloseThread?: () => void;
  readonly onToggleFollowThread?: (threadId: MessageId) => void;
  readonly onReplyThread?: (threadId: MessageId, body: string) => Promise<void> | void;
  readonly onTogglePin?: (messageId: MessageId) => void;
  readonly onApprove?: (approvalId: string) => void;
  readonly onReject?: (approvalId: string) => void;
  readonly onAnswerDecision?: (
    decisionId: string,
    answers: readonly { readonly questionId: string; readonly selectedOptionIds: readonly string[]; readonly writeInText?: string }[],
    deny?: boolean,
  ) => void;
  readonly onReconcile?: (approvalId: string, outcome: 'succeeded' | 'failed') => void;
  readonly onSent?: (result: ConversationServiceSendResult) => void;
}

export function targetFromChannel(channel: Channel): ConversationTarget {
  if (channel.kind === 'dm') {
    return {
      id: channel.id,
      orgId: channel.orgId,
      backend: channel.backend,
      kind: 'direct',
      sessionId: channel.sessionId ?? (channel.id as unknown as NonNullable<Channel['sessionId']>),
    };
  }
  return {
    id: channel.id,
    orgId: channel.orgId,
    backend: channel.backend,
    kind: 'channel',
    groupId: channel.id as unknown as Extract<ConversationTarget, { kind: 'channel' }>['groupId'],
    memberSessionIds: channel.memberSessionIds,
    ...(channel.deliveryPlane ? { deliveryPlane: channel.deliveryPlane } : {}),
  };
}

export const ConversationsShell: React.FC<ConversationsShellProps> = ({
  channels,
  categories,
  spaces,
  activeSpaceId,
  onSelectSpace,
  onCreateSpace,
  onUpdateSpace,
  onLoadSpaceMembers,
  onLoadTransportEndpoints,
  onDeleteSpace,
  onUpdateSpaceMemberRole,
  onRemoveSpaceMember,
  onPingSpacePeer,
  onLoadSpaceInvites,
  onCreateSpaceInvite,
  onRevokeSpaceInvite,
  onAcceptSpaceInvite,
  members,
  messages,
  followedThreads,
  pinnedMessageIds,
  threadReplyCounts,
  reactionsByMessage,
  mentions,
  approvals,
  busyApprovalIds,
  unreadByConversation,
  presenceBySubject,
  typers,
  liveAgentRun,
  awaitingReplies,
  mentionOptions,
  onTypingChange,
  onStopAgentRun,
  onSelectBot,
  activeThread,
  service,
  loading,
  hasMore,
  reconnecting,
  error,
  onSelectChannel,
  onSelectThread,
  onCreateChannel,
  onCreateDm,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onMoveChannelToCategory,
  onLoadPermissions,
  onSavePermission,
  onDeletePermission,
  onUpdateChannel,
  onAddMember,
  onRemoveMember,
  onToggleAutoReply,
  onLeaveChannel,
  onToggleReaction,
  onMarkMentionRead,
  onEditMessage,
  onDeleteMessage,
  onLoadOlder,
  onOpenThread,
  onCloseThread,
  onToggleFollowThread,
  onReplyThread,
  onTogglePin,
  onApprove,
  onReject,
  onAnswerDecision,
  onReconcile,
  onSent,
}) => {
  const selectedTarget = useStore(selectedConversationStore);
  const activeLightboxItem = useStore($lightboxRequest);
  const selectedChannel = channels.find((c) => c.id === selectedTarget?.id) ?? null;
  const [showContextPanel, setShowContextPanel] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const followedThreadIds = useMemo(
    () => new Set((followedThreads ?? []).map((item) => item.threadId)),
    [followedThreads],
  );

  const handleSelect = (channel: Channel): void => {
    if (channel.kind === 'dm') {
      selectDirectConversation({
        id: channel.sessionId ?? channel.id,
        backend: channel.backend,
        orgId: channel.orgId,
      });
    } else {
      selectRoomConversation({
        id: channel.id,
        memberSessionIds: channel.memberSessionIds,
        backend: channel.backend,
        orgId: channel.orgId,
        deliveryPlane: channel.deliveryPlane,
      });
    }
    onSelectChannel?.(channel);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setQuickSwitcherOpen((open) => !open);
        return;
      }
      if (event.key === 'Escape') {
        if (quickSwitcherOpen) {
          setQuickSwitcherOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (activeThread) {
          onCloseThread?.();
        }
        return;
      }
      if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && channels.length > 1) {
        event.preventDefault();
        const currentIdx = channels.findIndex((c) => c.id === selectedTarget?.id);
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = currentIdx === -1 ? 0 : (currentIdx + delta + channels.length) % channels.length;
        const next = channels[nextIdx];
        if (next) handleSelect(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [channels, selectedTarget?.id, quickSwitcherOpen, settingsOpen, activeThread, onCloseThread]);

  return (
    <div
      data-testid="conversations-shell"
      className="flex h-full w-full overflow-hidden bg-zv-canvas text-zv-primary"
    >
      <ConversationList
        channels={channels}
        categories={categories}
        spaces={spaces}
        activeSpaceId={activeSpaceId}
        onSelectSpace={onSelectSpace}
        onCreateSpace={onCreateSpace}
        onUpdateSpace={onUpdateSpace}
        onLoadSpaceMembers={onLoadSpaceMembers}
        onLoadTransportEndpoints={onLoadTransportEndpoints}
        onDeleteSpace={onDeleteSpace}
        onUpdateSpaceMemberRole={onUpdateSpaceMemberRole}
        onRemoveSpaceMember={onRemoveSpaceMember}
        onPingSpacePeer={onPingSpacePeer}
        onLoadSpaceInvites={onLoadSpaceInvites}
        onCreateSpaceInvite={onCreateSpaceInvite}
        onRevokeSpaceInvite={onRevokeSpaceInvite}
        onAcceptSpaceInvite={onAcceptSpaceInvite}
        followedThreads={followedThreads}
        selectedConversationId={selectedTarget?.id ?? null}
        unreadByConversation={unreadByConversation}
        presenceBySubject={presenceBySubject}
        onSelectConversation={handleSelect}
        onSelectThread={onSelectThread}
        onCreateChannel={onCreateChannel}
        onCreateDm={onCreateDm}
        onCreateCategory={onCreateCategory}
        onUpdateCategory={onUpdateCategory}
        onDeleteCategory={onDeleteCategory}
        onMoveChannelToCategory={onMoveChannelToCategory}
        onOpenQuickSwitcher={() => setQuickSwitcherOpen(true)}
        onLoadPermissions={onLoadPermissions}
        onSavePermission={onSavePermission}
        onDeletePermission={onDeletePermission}
      />

      <ActiveConversation
        channel={selectedChannel}
        target={selectedTarget}
        messages={messages}
        pinnedMessageIds={pinnedMessageIds}
        followedThreadIds={followedThreadIds}
        threadReplyCounts={threadReplyCounts}
        activeThreadRootId={activeThread?.rootMessage.id ?? null}
        reactionsByMessage={reactionsByMessage}
        onToggleReaction={onToggleReaction}
        mentions={mentions}
        onMarkMentionRead={onMarkMentionRead}
        onEditMessage={onEditMessage}
        onDeleteMessage={onDeleteMessage}
        memberCount={members.length}
        showContextPanel={!activeThread && showContextPanel}
        onOpenSettings={selectedChannel ? () => setSettingsOpen(true) : undefined}
        onToggleContextPanel={() => {
          if (activeThread) {
            onCloseThread?.();
            setShowContextPanel(true);
          } else {
            setShowContextPanel((open) => !open);
          }
        }}
        approvals={approvals}
        busyApprovalIds={busyApprovalIds}
        typers={typers}
        liveAgentRun={liveAgentRun}
        awaitingReplies={awaitingReplies}
        mentionOptions={mentionOptions}
        onTypingChange={onTypingChange}
        onStopAgentRun={onStopAgentRun}
        onSelectBot={onSelectBot}
        service={service}
        loading={loading}
        hasMore={hasMore}
        reconnecting={reconnecting}
        error={error}
        onLoadOlder={onLoadOlder}
        onOpenThread={onOpenThread}
        onTogglePin={onTogglePin}
        onApprove={onApprove}
        onReject={onReject}
        onAnswerDecision={onAnswerDecision}
        onReconcile={onReconcile}
        onSent={onSent}
      />

      {activeThread ? (
        <ThreadPanel
          rootMessage={activeThread.rootMessage}
          replies={activeThread.replies}
          followed={activeThread.followed}
          unreadCount={activeThread.unreadCount}
          onToggleFollow={(id) => onToggleFollowThread?.(id)}
          onReply={(body) => onReplyThread?.(activeThread.rootMessage.id, body)}
          onClose={() => onCloseThread?.()}
        />
      ) : showContextPanel ? (
        <AccessContextPanel
          channel={selectedChannel}
          members={members}
          approvals={approvals}
          presenceBySubject={presenceBySubject ?? new Map()}
        />
      ) : null}

      {settingsOpen && selectedChannel ? (
        <ChannelSettingsDialog
          channel={selectedChannel}
          categories={categories}
          members={members}
          onUpdateChannel={onUpdateChannel}
          onAddMember={onAddMember}
          onRemoveMember={onRemoveMember}
          onToggleAutoReply={onToggleAutoReply}
          onLeaveChannel={onLeaveChannel}
          onLoadPermissions={onLoadPermissions}
          onSavePermission={onSavePermission}
          onDeletePermission={onDeletePermission}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      <QuickChannelSwitcher
        open={quickSwitcherOpen}
        channels={channels}
        categories={categories ?? []}
        onSelectChannel={handleSelect}
        onClose={() => setQuickSwitcherOpen(false)}
      />

      <MediaLightbox
        item={activeLightboxItem}
        onClose={() => openMediaLightbox(null)}
        onOpenUrl={openUrlInEmbeddedBrowser}
        onOpenExternalUrl={openUrlExternally}
      />
    </div>
  );
};
