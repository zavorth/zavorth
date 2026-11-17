import React, { useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { ProceduralAvatar, useTranslator } from '@zavorth/ui';

import { roomMessagesStore, roomRoutingStore } from '@/core/gateway/GatewayStores';
import { roomPolicyLabel } from '@/core/gateway/roomPolicyLabel';
import { buildRoomTurns, type RoomTurn } from '@/core/gateway/roomTurns';
import { useRoomMembers } from '@/core/gateway/useRoomMembers';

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
 */
export const RoomTranscriptView: React.FC<{ readonly roomId: string }> = ({ roomId }) => {
  const t = useTranslator();
  const messages = useStore(roomMessagesStore);
  const routing = useStore(roomRoutingStore);
  const { bySessionId } = useRoomMembers(roomId);

  const turns = useMemo(() => buildRoomTurns(messages, routing), [messages, routing]);

  const memberName = (sessionId: string): string =>
    bySessionId.get(sessionId)?.displayName ?? t('room.member.unnamed');

  if (turns.length === 0) {
    return (
      <div
        className="max-w-[768px] mx-auto flex flex-col gap-6 text-zv-primary pb-10"
        data-testid="room-transcript"
      >
        <div className="flex flex-col items-center justify-center text-center max-w-[440px] mx-auto py-16">
          <h3 className="text-[15px] font-semibold text-zv-primary tracking-tight mb-1">
            {t('room.empty.title')}
          </h3>
          <p className="text-[12.5px] text-zv-muted leading-relaxed">
            {t('room.empty.hint')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="max-w-[768px] mx-auto flex flex-col gap-6 text-zv-primary pb-10"
      data-testid="room-transcript"
      role="log"
      aria-live="polite"
      aria-label={t('room.transcript.label')}
    >
      {turns.map((turn) => (
        <section key={turn.turnId} className="flex flex-col gap-3" data-testid="room-turn">
          {turn.messages.map((message) =>
            message.role === 'user' ? (
              <div
                key={message.id}
                className="flex flex-col items-end ml-auto max-w-[85%] gap-1"
              >
                <div className="bg-zv-raised border border-zv-line rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text shadow-zv-sm whitespace-pre-wrap">
                  {message.content}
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
                    <span className="text-[12.5px] font-semibold text-zv-primary">
                      {message.author ? memberName(message.author) : t('room.member.unnamed')}
                    </span>
                  </div>
                  <div className="bg-zv-raised/60 border border-zv-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text whitespace-pre-wrap">
                    {message.content}
                  </div>
                </div>
              </div>
            ),
          )}

          <RoomTurnStatus turn={turn} memberName={memberName} />
        </section>
      ))}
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
 */
const RoomTurnStatus: React.FC<{
  readonly turn: RoomTurn;
  readonly memberName: (sessionId: string) => string;
}> = ({ turn, memberName }) => {
  const t = useTranslator();
  const routing = turn.routing;
  if (!routing) return null;

  const recipients = routing.recipients.map(memberName);
  const answered = turn.answeredBy.map(memberName);
  const failed = turn.failedBy.map(memberName);
  const pending = routing.recipients.length - routing.assignments.length;

  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zv-muted border-t border-zv-line pt-3"
      data-testid="room-routing"
      role="status"
    >
      <span className="px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-secondary">
        {t(roomPolicyLabel(routing.policy))}
      </span>
      {recipients.length > 0 && <span>{t('room.routing.recipients')}: {recipients.join(', ')}</span>}
      {answered.length > 0 && <span>{t('room.routing.answered')}: {answered.join(', ')}</span>}
      {failed.length > 0 && (
        <span className="text-zv-danger">
          {t('room.routing.failed')}: {failed.join(', ')}
        </span>
      )}
      {pending > 0 && <span>{t('room.routing.pending')}</span>}
      {routing.policy === 'auto' && (
        <span className="basis-full text-zv-muted/80">{t('room.policy.auto.hint')}</span>
      )}
    </div>
  );
};
