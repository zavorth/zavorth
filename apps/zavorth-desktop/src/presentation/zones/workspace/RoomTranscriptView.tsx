import React, { useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { ProceduralAvatar, useTranslator } from '@zavorth/ui';

import {
  gatewayGroupsStore,
  gatewaySessionsStore,
  roomMessagesStore,
  roomRoutingStore,
} from '@/core/gateway/GatewayStores';
import { roomPolicyLabel } from '@/core/gateway/roomPolicyLabel';

/**
 * The room's own conversation.
 *
 * Every row here comes from the host: the operator's message and the reply
 * each selected member produced for it. The client never writes a row of its
 * own, so the room shows exactly what the host routed and answered.
 */
export const RoomTranscriptView: React.FC<{ readonly roomId: string }> = ({ roomId }) => {
  const t = useTranslator();
  const messages = useStore(roomMessagesStore);
  const routingList = useStore(roomRoutingStore);
  const routing = routingList.length > 0 ? routingList[routingList.length - 1] : null;
  const groups = useStore(gatewayGroupsStore);
  const sessions = useStore(gatewaySessionsStore);

  const room = groups.find((group) => group.id === roomId) ?? null;

  const memberNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const memberId of room?.memberIds ?? []) {
      const session = sessions.find((item) => item.id === memberId);
      names.set(memberId, session?.title?.trim() || memberId);
    }
    return names;
  }, [room, sessions]);

  return (
    <div className="max-w-[768px] mx-auto flex flex-col gap-6 text-zv-primary pb-10" data-testid="room-transcript">
      {messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center text-center max-w-[440px] mx-auto py-16">
          <h3 className="text-[15px] font-semibold text-zv-primary tracking-tight mb-1">
            {t('room.empty.title')}
          </h3>
          <p className="text-[12.5px] text-zv-muted leading-relaxed">
            {t('room.empty.hint')}
          </p>
        </div>
      ) : (
        messages.map((message) => {
          if (message.role === 'user') {
            return (
              <div key={message.id} className="flex flex-col items-end ml-auto max-w-[85%] gap-1">
                <div className="bg-zv-raised border border-zv-line rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text shadow-zv-sm whitespace-pre-wrap">
                  {message.content}
                </div>
              </div>
            );
          }

          const authorName = message.author ? memberNames.get(message.author) ?? message.author : '';

          return (
            <div key={message.id} className="flex items-start gap-3 mr-auto w-full">
              <div className="shrink-0 mt-0.5">
                <ProceduralAvatar size={34} name={authorName} shape="diamond" color="#7b61ff" />
              </div>
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="text-[12.5px] font-semibold text-zv-primary">{authorName}</span>
                </div>
                <div className="bg-zv-raised/60 border border-zv-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text whitespace-pre-wrap">
                  {message.content}
                </div>
              </div>
            </div>
          );
        })
      )}

      {routing && (
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zv-muted border-t border-zv-line pt-3"
          data-testid="room-routing"
        >
          <span className="px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-secondary">
            {t(roomPolicyLabel(routing.policy))}
          </span>
          <span>
            {t('room.routing.recipients')}:{' '}
            {routing.assignments.length > 0
              ? routing.assignments
                  .map((assignment: { readonly sessionId: string }) => memberNames.get(assignment.sessionId) ?? assignment.sessionId)
                  .join(', ')
              : routing.recipients
                  .map((sessionId: string) => memberNames.get(sessionId) ?? sessionId)
                  .join(', ')}
          </span>
          {routing.assignments.map((assignment: { readonly sessionId: string; readonly ok: boolean }) => (
            <span
              key={assignment.sessionId}
              className={assignment.ok ? 'text-zv-muted' : 'text-zv-danger'}
            >
              {memberNames.get(assignment.sessionId) ?? assignment.sessionId}
              {assignment.ok ? '' : ` - ${t('room.routing.failed')}`}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
