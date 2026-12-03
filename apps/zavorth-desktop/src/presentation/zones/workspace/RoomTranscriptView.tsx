import React, { useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { ProceduralAvatar, useTranslator } from '@zavorth/ui';
import { MediaLightbox, type MediaLightboxItem } from '@zavorth/ui/features/chat';

import {
  botsStore,
  chatMessagesStore,
  gatewayConnectionStateStore,
  gatewayGroupsStore,
  gatewaySessionsStore,
  groupsErrorStore,
  groupsLoadedStore,
  groupsLoadingStore,
  roomHistoryHasMoreStore,
  roomHistoryStateStore,
  roomMessagesStore,
  roomPartialsStore,
  roomRoutingStore,
  type RoomMessage,
} from '@/core/gateway/GatewayStores';
import { roomPolicyLabel } from '@/core/gateway/roomPolicyLabel';
import {
  roomSurfaceHintKey,
  roomSurfaceState,
  roomSurfaceTitleKey,
} from '@/core/gateway/roomSurfaceState';
import { buildRoomTurns, type RoomTurn } from '@/core/gateway/roomTurns';
import { useRoomMembers } from '@/core/gateway/useRoomMembers';
import { MarkdownRenderer } from './MarkdownRenderer';

/**
 * The room's own conversation.
 *
 * Every row here comes from the host: the operator's message and the reply
 * each selected member produced for it. The client never writes a row of its
 * own, so the room shows exactly what the host routed and answered.
 *
 * The status of a message lives with that message. The host groups its events
 * by turn, so a delivery that is still running never overwrites the outcome
 * of the one before it.
 *
 * "Nothing here yet" is only said when it is true. A room the gateway cannot
 * reach is not an empty room, and the surface says which one it is.
 */
export const RoomTranscriptView: React.FC<{ readonly roomId: string }> = ({ roomId }) => {
  const t = useTranslator();
  const messages = useStore(roomMessagesStore);
  const chatMessages = useStore(chatMessagesStore);
  const bots = useStore(botsStore);
  const gatewaySessions = useStore(gatewaySessionsStore);
  const partials = useStore(roomPartialsStore);
  const historyState = useStore(roomHistoryStateStore);
  const historyHasMore = useStore(roomHistoryHasMoreStore);
  const routing = useStore(roomRoutingStore);
  const connection = useStore(gatewayConnectionStateStore);
  const groups = useStore(gatewayGroupsStore);
  const groupsLoading = useStore(groupsLoadingStore);
  const groupsLoaded = useStore(groupsLoadedStore);
  const groupsError = useStore(groupsErrorStore);
  const { bySessionId } = useRoomMembers(roomId);
  const [lightboxItem, setLightboxItem] = useState<MediaLightboxItem | null>(null);

  const turns = useMemo(
    () => buildRoomTurns(messages, routing, partials),
    [messages, routing, partials],
  );

  const memberName = (sessionId: string): string => {
    const sess = gatewaySessions.find((s) => s.id === sessionId);
    const bot = bots.find(
      (b) => (sess?.agentId && b.id === sess.agentId) || b.id === sessionId,
    );
    return bot?.name ?? bySessionId.get(sessionId)?.displayName ?? t('room.member.unnamed');
  };

  // The policy the room has now. A turn that was routed under another policy
  // says so; the turns that follow the current one do not repeat it.
  const currentPolicy = groups.find((group) => group.id === roomId)?.routing ?? null;
  const showAutoHint = currentPolicy === 'auto';

  const state = roomSurfaceState({
    connection,
    groupsLoading,
    groupsLoaded,
    groupsFailed: groupsError !== null,
    roomKnown: groups.some((group) => group.id === roomId),
    hasTurns: turns.length > 0,
    historyLoading: historyState === 'loading',
    historyFailed: historyState === 'error',
  });

  const titleKey = roomSurfaceTitleKey(state);
  const hintKey = roomSurfaceHintKey(state);

  return (
    <div
      className="max-w-[768px] mx-auto flex flex-col gap-6 text-zv-primary pb-10"
      data-testid="room-transcript"
      data-room-state={state}
      role="log"
      aria-busy={historyState === 'loading'}
      aria-atomic="false"
      aria-label={t('room.transcript.label')}
    >
      {showAutoHint && (
        <p className="text-[12px] text-zv-muted leading-relaxed" data-testid="room-auto-hint">
          {t('room.policy.auto.hint')}
        </p>
      )}
      {historyHasMore && turns.length > 0 && (
        <p
          className="text-[12px] text-zv-muted leading-relaxed"
          data-testid="room-history-truncated"
        >
          {t('room.history.truncated')}
        </p>
      )}
      {turns.map((turn) => (
        <section key={turn.turnId} className="flex flex-col gap-3" data-testid="room-turn">
          {turn.messages.map((rawMessage) => {
            const message = rawMessage as RoomMessage;
            return message.role === 'user' ? (
              <div
                key={message.id}
                className="flex flex-col items-end ml-auto max-w-[85%] gap-1"
              >
                <div className="bg-zv-raised border border-zv-line rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text shadow-zv-sm break-words">
                  <MarkdownRenderer
                    content={message.content}
                    attachments={message.attachments}
                    widgetIds={message.widgetIds}
                    onOpenLightbox={setLightboxItem}
                  />
                </div>
              </div>
            ) : (
              <div key={message.id} className="flex items-start gap-3 mr-auto w-full">
                <div className="shrink-0 mt-0.5">
                  <ProceduralAvatar
                    size={34}
                    name={message.author ? memberName(message.author) : t('room.member.unnamed')}
                    title={message.author ? memberName(message.author) : undefined}
                  />
                </div>
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span
                      data-testid="group-message-author"
                      className="text-[12.5px] font-semibold text-zv-primary"
                    >
                      {message.author ? memberName(message.author) : t('room.member.unnamed')}
                    </span>
                  </div>
                  <div className="bg-zv-raised/60 border border-zv-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text break-words">
                    <MarkdownRenderer
                      content={message.content}
                      attachments={message.attachments}
                      widgetIds={message.widgetIds}
                      onOpenLightbox={setLightboxItem}
                    />
                  </div>
                </div>
              </div>
            );
          })}

          {turn.partials.map((partial) => (
            <div
              key={`partial-${partial.sessionId}`}
              className="flex items-start gap-3 mr-auto w-full"
              data-testid="room-partial"
              // The answer in progress is not announced: a screen reader that
              // reads every piece would repeat the sentence many times. The
              // finished line is the one that gets announced.
              aria-live="off"
            >
              <div className="shrink-0 mt-0.5">
                <ProceduralAvatar size={34} name={memberName(partial.sessionId)} />
              </div>
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <span className="text-[12.5px] font-semibold text-zv-primary">
                  {memberName(partial.sessionId)}
                </span>
                <span className="text-[10px] text-zv-muted font-mono mb-1">
                  {t('room.partial.writing')}
                </span>
                <div className="bg-zv-raised/60 border border-zv-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text break-words">
                  <MarkdownRenderer
                    content={partial.text}
                    isStreaming={true}
                    onOpenLightbox={setLightboxItem}
                  />
                </div>
              </div>
            </div>
          ))}

          <RoomTurnStatus turn={turn} memberName={memberName} currentPolicy={currentPolicy} />
        </section>
      ))}

      {turns.length === 0 && chatMessages.length > 0 && (
        <section className="flex flex-col gap-3" data-testid="room-turn">
          {chatMessages.map((message) =>
            message.role === 'user' ? (
              <div
                key={message.id}
                className="flex flex-col items-end ml-auto max-w-[85%] gap-1"
              >
                <div className="bg-zv-raised border border-zv-line rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text shadow-zv-sm break-words">
                  <MarkdownRenderer
                    content={message.content}
                    attachments={message.attachments}
                    widgetIds={message.widgetIds}
                    onOpenLightbox={setLightboxItem}
                  />
                </div>
              </div>
            ) : (
              <div key={message.id} className="flex items-start gap-3 mr-auto w-full">
                <div className="shrink-0 mt-0.5">
                  <ProceduralAvatar
                    size={34}
                    name={message.author ? memberName(message.author) : t('room.member.unnamed')}
                    title={message.author ? memberName(message.author) : undefined}
                  />
                </div>
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span
                      data-testid="group-message-author"
                      className="text-[12.5px] font-semibold text-zv-primary"
                    >
                      {message.author ? memberName(message.author) : t('room.member.unnamed')}
                    </span>
                  </div>
                  <div className="bg-zv-raised/60 border border-zv-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text break-words">
                    <MarkdownRenderer
                      content={message.content}
                      attachments={message.attachments}
                      widgetIds={message.widgetIds}
                      onOpenLightbox={setLightboxItem}
                    />
                  </div>
                </div>
              </div>
            ),
          )}
        </section>
      )}

      {turns.length === 0 && chatMessages.length === 0 && (
        <div
          className="flex flex-col items-center justify-center text-center max-w-[440px] mx-auto py-16"
          data-testid="room-state"
        >
          <p className="text-[13px] text-zv-muted" data-testid="group-chat-empty">
            {t('common.empty')}
          </p>
          {titleKey && (
            <h3 className="text-[15px] font-semibold text-zv-primary tracking-tight mt-2 mb-1">
              {t(titleKey)}
            </h3>
          )}
          {hintKey && <p className="text-[12.5px] text-zv-muted leading-relaxed">{t(hintKey)}</p>}
        </div>
      )}

      <MediaLightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />
    </div>
  );
};

/**
 * What the host did with one message.
 *
 * Three facts, kept apart because they are three facts: who the message was
 * sent to, who answered, and whose delivery failed. A member the host
 * selected but that never answered is not a failure, and a member that failed
 * did not answer.
 *
 * The policy is repeated only when this turn was routed under another policy
 * than the room has now - otherwise the header already says it.
 */
const RoomTurnStatus: React.FC<{
  readonly turn: RoomTurn;
  readonly memberName: (sessionId: string) => string;
  readonly currentPolicy: string | null;
}> = ({ turn, memberName, currentPolicy }) => {
  const t = useTranslator();
  const routing = turn.routing;
  if (!routing) return null;

  const recipients = routing.recipients.map(memberName);
  const answered = turn.answeredBy.map(memberName);
  const failed = turn.failedBy.map(memberName);
  const pending = Math.max(0, routing.recipients.length - routing.assignments.length);
  const policyChanged = currentPolicy !== null && routing.policy !== currentPolicy;

  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zv-muted border-t border-zv-line pt-3"
      data-testid="room-routing"
      role="status"
      aria-atomic="false"
    >
      {policyChanged && (
        <span className="px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-secondary">
          {t(roomPolicyLabel(routing.policy))}
        </span>
      )}
      {recipients.length > 0 && (
        <span>
          {t('room.routing.recipients')}: {recipients.join(', ')}
        </span>
      )}
      {answered.length > 0 && (
        <span>
          {t('room.routing.answered')}: {answered.join(', ')}
        </span>
      )}
      {failed.length > 0 && (
        <>
          <span className="text-zv-danger">
            {t('room.routing.failed')}: {failed.join(', ')}
          </span>
          <span className="text-[10px] text-zv-muted">{t('room.routing.failed.hint')}</span>
        </>
      )}
      {pending > 0 && <span>{t('room.routing.pending')}</span>}
    </div>
  );
};
