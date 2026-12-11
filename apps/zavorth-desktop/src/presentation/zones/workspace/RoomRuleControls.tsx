import React, { useState } from 'react';
import { IconChevronDown, IconUsers } from '@tabler/icons-react';
import { ProceduralAvatar, useTranslator, type MessageKey } from '@zavorth/ui';
import type { GroupRoutingPolicy } from '@zavorth/gateway-client-core';

import { updateGatewayGroupRules } from '@/core/gateway/GatewayStores';
import { roomPolicyLabel } from '@/core/gateway/roomPolicyLabel';
import {
  ROOM_ROUTING_POLICIES,
  roomRuleChange,
  roomRulesAreCoherent,
  type RoomRuleIntent,
  type RoomRuleState,
} from '@/core/gateway/roomRules';
import { useRoomMembers } from '@/core/gateway/useRoomMembers';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

/**
 * The rules of the room, editable where the room lives: in its header.
 *
 * Two decisions belong to the operator — who answers and who leads — and the
 * host owns both. The controls do not route anything by themselves: they ask
 * the host to change the room and show what the host answered.
 *
 * A room that answers only its lead cannot exist without a lead. When the
 * operator asks for that combination, the surface says so and opens the
 * member list instead of sending a request the host would refuse.
 *
 * Errors and the needsLeader state are shown outside the member panel so the
 * operator never misses them, and the panel opens automatically when the
 * operator needs to pick a lead.
 */
export interface RoomRuleControlsProps {
  readonly roomId: string;
  readonly routing: GroupRoutingPolicy;
  readonly leaderSessionId: string | null;
}

export const RoomRuleControls: React.FC<RoomRuleControlsProps> = ({
  roomId,
  routing,
  leaderSessionId,
}) => {
  const t = useTranslator();
  const { members } = useRoomMembers(roomId);
  const [membersOpen, setMembersOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<MessageKey | null>(null);

  const state: RoomRuleState = { routing, leaderSessionId };

  const coherent = roomRulesAreCoherent(state);

  const apply = async (intent: RoomRuleIntent): Promise<void> => {
    const change = roomRuleChange(state, intent);
    if (change.kind === 'needsLeader') {
      setNotice('room.policy.lead.needsLeader');
      setMembersOpen(true);
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      await updateGatewayGroupRules(roomId, change.patch);
    } catch (error: unknown) {
      rendererLogger.error('[RoomRuleControls] Failed to change the room rules:', error);
      // Surface a localized explanation; the technical text stays in the log.
      setNotice('room.rules.error.failed');
      setMembersOpen(true);
    } finally {
      setSaving(false);
    }
  };

  const memberName = (sessionId: string): string => {
    const member = members.find((item) => item.sessionId === sessionId);
    return member?.displayName ?? t('room.member.unnamed');
  };

  const selectClass =
    'h-6 max-w-[150px] rounded-md border border-zv-line bg-zv-raised px-1.5 text-[11px] text-zv-secondary ' +
    'focus:outline-none focus:border-zv-accent disabled:opacity-60';

  // The coherent state of the room is shown as a persistent hint in the
  // header when the current rules cannot be routed (lead without a leader).
  const incoherentHint = !coherent && notice === null ? (
    <p
      role="status"
      aria-live="polite"
      data-testid="room-rule-notice"
      className="mb-2 rounded-md border border-zv-warning/40 bg-zv-warning/10 px-2 py-1.5 text-[11px] leading-relaxed text-zv-warning"
    >
      {t('room.policy.lead.needsLeader')}
    </p>
  ) : null;

  return (
    <div className="relative flex items-center gap-1.5 shrink-0" data-testid="room-rule-controls">
      {/* Visible labels for both selects (ZV-R1-08: not sr-only only). */}
      <div className="flex flex-col gap-0.5">
        <label className="text-[10px] font-medium text-zv-secondary">{t('room.policy.label')}</label>
        <select
          id={`room-policy-${roomId}`}
          data-testid="room-policy-select"
          className={selectClass}
          value={routing}
          disabled={saving}
          title={routing === 'auto' ? t('room.policy.auto.hint') : undefined}
          onChange={(event) =>
            void apply({
              type: 'policy',
              policy: event.target.value as GroupRoutingPolicy,
            })
          }
        >
          {ROOM_ROUTING_POLICIES.map((policy) => (
            <option key={policy} value={policy}>
              {t(roomPolicyLabel(policy))}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-0.5">
        <label className="text-[10px] font-medium text-zv-secondary">{t('room.leader.label')}</label>
        <select
          id={`room-leader-${roomId}`}
          data-testid="room-leader-select"
          className={selectClass}
          value={leaderSessionId ?? ''}
          disabled={saving}
          onChange={(event) =>
            void apply({
              type: 'leader',
              leaderSessionId: event.target.value || null,
            })
          }
        >
          <option value="">{t('room.leader.none')}</option>
          {members.map((member) => (
            <option key={member.sessionId} value={member.sessionId}>
              {member.displayName ?? t('room.member.unnamed')}
            </option>
          ))}
          {leaderSessionId && !members.some((m) => m.sessionId === leaderSessionId) && (
            // ZV-R1-24: the current lead stays listed even if no longer a member.
            <option key={leaderSessionId} value={leaderSessionId}>
              {t('room.member.unnamed')}
            </option>
          )}
        </select>
      </div>

      <button
        type="button"
        data-testid="room-members-toggle"
        aria-expanded={membersOpen}
        aria-controls={`room-members-${roomId}`}
        aria-label={t('room.members.open')}
        onClick={() => setMembersOpen((open) => !open)}
        className="h-6 px-1.5 rounded-md border border-zv-line bg-zv-raised text-[11px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors flex items-center gap-1 cursor-pointer"
        title={t('room.members.open')}
      >
        <IconUsers size={12} />
        <span className="font-mono">{members.length}</span>
        <IconChevronDown
          size={11}
          className={membersOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
        />
      </button>

      {/* ZV-R1-01: notice rendered outside the panel so it is always visible. */}
      {notice && (
        <p
          role="status"
          aria-live="polite"
          data-testid="room-rule-notice"
          className="rounded-md border border-zv-warning/40 bg-zv-warning/10 px-2 py-1.5 text-[11px] leading-relaxed text-zv-warning shrink-0"
        >
          {t(notice)}
        </p>
      )}
      {incoherentHint}

      {membersOpen && (
        <div
          id={`room-members-${roomId}`}
          data-testid="room-members-panel"
          className="absolute top-full right-0 mt-1 z-50 w-72 rounded-lg border border-zv-line bg-zv-raised shadow-zv-md p-2"
        >
          {members.length === 0 ? (
            <p className="px-1 py-2 text-[11.5px] text-zv-muted">{t('room.members.empty')}</p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {members.map((member) => (
                <li
                  key={member.sessionId}
                  className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-zv-hover"
                >
                  <ProceduralAvatar size={20} name={memberName(member.sessionId)} />
                  <span className="flex-1 truncate text-[11.5px] text-zv-primary">
                    {memberName(member.sessionId)}
                  </span>
                  {member.sessionId === leaderSessionId && (
                    <span
                      data-testid="room-member-leader-badge"
                      className="rounded-full border border-zv-line bg-zv-canvas px-1.5 py-0.5 text-[10px] text-zv-secondary"
                    >
                      {t('room.members.leader')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
