import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconHash, IconLock, IconLogout, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import type { Channel, ConversationMember } from '@zavorth/gateway-client-core';
import { botsStore } from '@/core/session/SessionBus';
import { ConversationAvatar } from './ConversationAvatar';
import { useConversationText } from './conversationsI18n';

export interface AddMemberInput {
  readonly memberType: 'person' | 'agent';
  readonly memberId: string;
  readonly autoReply?: boolean;
}

export interface ChannelSettingsDialogProps {
  readonly channel: Channel;
  readonly members: readonly ConversationMember[];
  readonly onAddMember?: (input: AddMemberInput) => Promise<void> | void;
  readonly onRemoveMember?: (memberType: 'person' | 'agent', memberId: string) => Promise<void> | void;
  readonly onToggleAutoReply?: (memberId: string, nextAutoReply: boolean) => Promise<void> | void;
  readonly onLeaveChannel?: () => Promise<void> | void;
  readonly onClose: () => void;
}

export const ChannelSettingsDialog: React.FC<ChannelSettingsDialogProps> = ({
  channel,
  members,
  onAddMember,
  onRemoveMember,
  onToggleAutoReply,
  onLeaveChannel,
  onClose,
}) => {
  const t = useConversationText();
  const bots = useStore(botsStore);
  const [memberType, setMemberType] = useState<'agent' | 'person'>('agent');
  const [selectedBotId, setSelectedBotId] = useState('');
  const [personId, setPersonId] = useState('');
  const [autoReply, setAutoReply] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const memberIds = new Set(members.map((m) => `${m.memberType}:${m.memberId}`));
  const availableBots = bots.filter((b) => !memberIds.has(`agent:${b.id}`));

  const handleAdd = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!onAddMember || busy) return;
    const targetId = memberType === 'agent' ? (selectedBotId || availableBots[0]?.id || '') : personId.trim();
    if (!targetId) return;
    setBusy(true);
    setError(null);
    try {
      await onAddMember({
        memberType,
        memberId: targetId,
        ...(memberType === 'agent' ? { autoReply } : {}),
      });
      setPersonId('');
      setSelectedBotId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('conversations.sendFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={channel.name}
      data-testid="channel-settings-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-zv-line bg-zv-canvas p-5 text-zv-primary shadow-xl motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-150">
        <div className="flex items-start justify-between gap-3 border-b border-zv-line pb-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {channel.visibility === 'private' ? (
                <IconLock size={15} stroke={1.8} className="shrink-0 text-zv-muted" />
              ) : (
                <IconHash size={16} stroke={1.8} className="shrink-0 text-zv-muted" />
              )}
              <h2 className="truncate text-[15px] font-semibold tracking-tight">{channel.name}</h2>
              <span className="rounded-md border border-zv-line bg-zv-surface px-1.5 py-0.5 text-[10px] font-medium text-zv-muted">
                {channel.visibility}
              </span>
            </div>
            {channel.topic ? (
              <p className="mt-1 text-xs text-zv-secondary">{channel.topic}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('conversations.closeThread')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconX size={15} />
          </button>
        </div>

        <div className="mt-4">
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
            {t('conversations.members')} ({members.length})
          </h3>
          <ul className="max-h-52 space-y-1 overflow-y-auto pr-1">
            {members.map((member) => {
              const isAgent = member.memberType === 'agent';
              const bot = isAgent
                ? bots.find((b) => b.id === member.memberId || b.name.toLowerCase() === member.memberId.toLowerCase())
                : undefined;
              const displayName = bot?.name ?? member.memberId;
              return (
                <li
                  key={`${member.memberType}:${member.memberId}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/60 bg-zv-surface/50 px-2.5 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ConversationAvatar
                      kind={isAgent ? 'agent' : 'person'}
                      name={displayName}
                      size={28}
                      bot={bot}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-zv-primary">{displayName}</div>
                      {isAgent && bot?.modelPreference ? (
                        <div className="truncate font-mono text-[10px] text-zv-muted">{bot.modelPreference}</div>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isAgent && onToggleAutoReply ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onToggleAutoReply(member.memberId, !member.autoReply)}
                        aria-pressed={Boolean(member.autoReply)}
                        className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                          member.autoReply
                            ? 'border-zv-line-strong bg-zv-hover text-zv-primary'
                            : 'border-zv-line bg-zv-canvas text-zv-muted hover:text-zv-primary'
                        }`}
                      >
                        auto-reply
                      </button>
                    ) : null}
                    {onRemoveMember ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onRemoveMember(member.memberType, member.memberId)}
                        aria-label={`Remove ${displayName}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-danger-soft hover:text-zv-danger"
                      >
                        <IconTrash size={13} />
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {onAddMember && channel.kind === 'channel' ? (
          <form onSubmit={(e) => void handleAdd(e)} className="mt-4 space-y-2.5 border-t border-zv-line pt-4">
            <div className="flex items-center gap-1 rounded-xl border border-zv-line bg-zv-surface p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMemberType('agent')}
                className={`flex-1 rounded-lg py-1 font-medium transition-colors ${
                  memberType === 'agent' ? 'bg-zv-primary text-zv-canvas' : 'text-zv-secondary hover:text-zv-primary'
                }`}
              >
                {t('conversations.authorAgent')}
              </button>
              <button
                type="button"
                onClick={() => setMemberType('person')}
                className={`flex-1 rounded-lg py-1 font-medium transition-colors ${
                  memberType === 'person' ? 'bg-zv-primary text-zv-canvas' : 'text-zv-secondary hover:text-zv-primary'
                }`}
              >
                {t('conversations.authorHuman')}
              </button>
            </div>

            {memberType === 'agent' ? (
              <div className="flex items-center gap-2">
                <select
                  value={selectedBotId || availableBots[0]?.id || ''}
                  onChange={(e) => setSelectedBotId(e.target.value)}
                  disabled={availableBots.length === 0 || busy}
                  className="h-9 flex-1 rounded-xl border border-zv-line bg-zv-surface px-2.5 text-xs text-zv-primary focus:border-zv-line-strong focus:outline-none"
                >
                  {availableBots.length === 0 ? (
                    <option value="">—</option>
                  ) : (
                    availableBots.map((bot) => (
                      <option key={bot.id} value={bot.id}>
                        {bot.name} {bot.modelPreference ? `(${bot.modelPreference})` : ''}
                      </option>
                    ))
                  )}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-zv-secondary">
                  <input
                    type="checkbox"
                    checked={autoReply}
                    onChange={(e) => setAutoReply(e.target.checked)}
                    className="rounded border-zv-line"
                  />
                  auto
                </label>
                <button
                  type="submit"
                  disabled={busy || availableBots.length === 0}
                  className="inline-flex h-9 items-center gap-1 rounded-xl bg-zv-primary px-3 text-xs font-medium text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <IconPlus size={13} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={personId}
                  onChange={(e) => setPersonId(e.target.value)}
                  placeholder="user-id"
                  className="h-9 flex-1 rounded-xl border border-zv-line bg-zv-surface px-3 text-xs text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !personId.trim()}
                  className="inline-flex h-9 items-center gap-1 rounded-xl bg-zv-primary px-3 text-xs font-medium text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <IconPlus size={13} />
                </button>
              </div>
            )}

            {error ? (
              <div role="alert" className="text-xs text-zv-danger">
                {error}
              </div>
            ) : null}
          </form>
        ) : null}

        {onLeaveChannel && channel.kind === 'channel' ? (
          <div className="mt-4 flex justify-end border-t border-zv-line pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await onLeaveChannel();
                  onClose();
                } catch (err) {
                  setError(err instanceof Error ? err.message : t('conversations.sendFailed'));
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line-danger/60 px-3 py-1.5 text-xs font-medium text-zv-danger transition-colors hover:bg-zv-danger-soft disabled:opacity-40"
            >
              <IconLogout size={13} stroke={1.8} />
              <span>Leave channel</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
