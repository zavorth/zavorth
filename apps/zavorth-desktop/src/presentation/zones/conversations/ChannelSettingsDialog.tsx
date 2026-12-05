import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArchive,
  IconArchiveOff,
  IconCheck,
  IconChevronDown,
  IconEye,
  IconHash,
  IconLock,
  IconLogout,
  IconPencil,
  IconPlus,
  IconTrash,
  IconUser,
  IconUsers,
  IconWorld,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type {
  Channel,
  ChannelViewMode,
  ConversationCategory,
  ConversationMember,
  PermissionFlag,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
} from '@zavorth/gateway-client-core';
import { botsStore } from '@/core/session/SessionBus';
import { IconColorPickerTrigger } from './CategorySettingsDialog';
import { PermissionOverrideEditor } from './PermissionOverrideEditor';
import { ConversationAvatar } from './ConversationAvatar';
import { useConversationText } from './conversationsI18n';

export interface AddMemberInput {
  readonly memberType: 'person' | 'agent';
  readonly memberId: string;
  readonly autoReply?: boolean;
}

export interface UpdateChannelInput {
  readonly name?: string;
  readonly topic?: string;
  readonly visibility?: 'public' | 'private' | 'role_restricted';
  readonly categoryId?: string | null;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly defaultView?: ChannelViewMode;
  readonly slowmodeSeconds?: number;
  readonly archivedAt?: number | null;
}

export interface ChannelSettingsDialogProps {
  readonly channel: Channel;
  readonly categories?: readonly ConversationCategory[];
  readonly members: readonly ConversationMember[];
  readonly onUpdateChannel?: (patch: UpdateChannelInput) => Promise<void> | void;
  readonly onAddMember?: (input: AddMemberInput) => Promise<void> | void;
  readonly onRemoveMember?: (memberType: 'person' | 'agent', memberId: string) => Promise<void> | void;
  readonly onToggleAutoReply?: (memberId: string, nextAutoReply: boolean) => Promise<void> | void;
  readonly onLeaveChannel?: () => Promise<void> | void;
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
  readonly onClose: () => void;
}

const ToggleSwitch: React.FC<{
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly label: string;
  readonly onChange: () => void;
}> = ({ checked, disabled = false, label, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onChange}
    className={`relative inline-flex h-[18px] w-8 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
      checked
        ? 'border-zv-primary bg-zv-primary'
        : 'border-zv-line-strong bg-zv-sunken'
    }`}
  >
    <span
      aria-hidden="true"
      className={`inline-block h-3.5 w-3.5 rounded-full bg-zv-canvas shadow-xs transition-transform duration-150 ${
        checked ? 'translate-x-[15px]' : 'translate-x-[1px]'
      }`}
    />
  </button>
);

export const ChannelSettingsDialog: React.FC<ChannelSettingsDialogProps> = ({
  channel,
  categories = [],
  members,
  onUpdateChannel,
  onAddMember,
  onRemoveMember,
  onToggleAutoReply,
  onLeaveChannel,
  onLoadPermissions,
  onSavePermission,
  onDeletePermission,
  onClose,
}) => {
  const t = useConversationText();
  const uiT = useTranslator();
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const [settingsTab, setSettingsTab] = useState<'members' | 'permissions'>('members');
  const bots = useStore(botsStore);
  const [memberType, setMemberType] = useState<'agent' | 'person'>('agent');
  const [selectedBotId, setSelectedBotId] = useState('');
  const [botPickerOpen, setBotPickerOpen] = useState(false);
  const [personId, setPersonId] = useState('');
  const [autoReply, setAutoReply] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editingInfo, setEditingInfo] = useState(false);
  const [draftName, setDraftName] = useState(channel.name);
  const [draftTopic, setDraftTopic] = useState(channel.topic ?? '');
  const [draftVisibility, setDraftVisibility] = useState<'public' | 'private' | 'role_restricted'>(
    channel.visibility === 'private' || channel.visibility === 'role_restricted' ? channel.visibility : 'public',
  );
  const [draftCategoryId, setDraftCategoryId] = useState<string | null>(channel.categoryId ?? null);
  const [draftIcon, setDraftIcon] = useState<string | null>(channel.icon ?? null);
  const [draftColor, setDraftColor] = useState<string | null>(channel.color ?? null);
  const [draftDefaultView, setDraftDefaultView] = useState<ChannelViewMode>(channel.defaultView ?? 'stream');
  const [draftSlowmode, setDraftSlowmode] = useState<number>(channel.slowmodeSeconds ?? 0);

  const memberIds = new Set(members.map((m) => `${m.memberType}:${m.memberId}`));
  const availableBots = bots.filter((b) => !memberIds.has(`agent:${b.id}`));
  const activeBot = availableBots.find((b) => b.id === selectedBotId) ?? availableBots[0];

  const labels = {
    autoReply: isPt ? 'Resposta automática' : 'Auto-reply',
    leave: isPt ? 'Sair da sala' : 'Leave channel',
    addButton: uiT('action.add'),
    noAgentsLeft: isPt ? 'Todos os agentes já estão nesta sala' : 'All agents already added',
    personPlaceholder: isPt ? 'ID ou @usuário...' : 'User ID or handle...',
    removeLabel: isPt ? 'Remover' : 'Remove',
    whoSeesTitle: isPt ? 'Quem vê esta sala' : 'Who sees this channel',
    whoSeesDesc:
      channel.visibility === 'private'
        ? isPt
          ? `Sala privada · Apenas os ${members.length} membros convidados podem ver e responder.`
          : `Private channel · Only the ${members.length} invited members can view and reply.`
        : channel.visibility === 'role_restricted'
          ? isPt
            ? 'Por papel · Visível para membros convidados e papéis autorizados.'
            : 'Role-restricted · Visible to invited members and matching workspace roles.'
          : isPt
            ? 'Sala pública · Todos no workspace podem ler e participar.'
            : 'Public channel · Everyone in the workspace can read and participate.',
    editChannel: isPt ? 'Editar sala' : 'Edit channel',
    channelNamePlaceholder: isPt ? 'Nome da sala...' : 'Channel name...',
    channelTopicPlaceholder: isPt ? 'Descrição ou propósito da sala...' : 'Channel topic or purpose...',
    visibilityLabel:
      channel.visibility === 'private'
        ? isPt
          ? 'Privada'
          : 'Private'
        : channel.visibility === 'role_restricted'
          ? isPt
            ? 'Por papel'
            : 'Role'
          : isPt
            ? 'Pública'
            : 'Public',
  };

  const handleSaveChannelInfo = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!onUpdateChannel || busy) return;
    const cleanName = draftName.trim();
    if (!cleanName) return;
    setBusy(true);
    setError(null);
    try {
      await onUpdateChannel({
        name: cleanName,
        topic: draftTopic.trim(),
        visibility: draftVisibility,
        categoryId: draftCategoryId,
        icon: draftIcon,
        color: draftColor,
        defaultView: draftDefaultView,
        slowmodeSeconds: draftSlowmode,
      });
      setEditingInfo(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('conversations.sendFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!onAddMember || busy) return;
    const targetId = memberType === 'agent' ? (activeBot?.id ?? '') : personId.trim();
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
      setBotPickerOpen(false);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[3px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[440px] rounded-2xl border border-zv-line bg-zv-canvas text-zv-primary shadow-[0_20px_50px_rgba(0,0,0,0.14)] motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-150">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zv-line/80 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zv-line bg-zv-surface text-zv-secondary">
                {channel.visibility === 'private' ? (
                  <IconLock size={14} stroke={1.8} />
                ) : (
                  <IconHash size={15} stroke={1.8} />
                )}
              </span>
              <h2 className="truncate text-[15.5px] font-semibold tracking-tight text-zv-primary">
                {channel.name}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-zv-line/80 bg-zv-surface px-2 py-0.5 text-[10.5px] font-medium text-zv-muted">
                {channel.visibility === 'private' ? (
                  <IconLock size={10} stroke={1.8} />
                ) : (
                  <IconWorld size={10} stroke={1.8} />
                )}
                <span>{labels.visibilityLabel}</span>
              </span>
            </div>
            {channel.topic ? (
              <p className="mt-1.5 pl-9 text-xs leading-relaxed text-zv-muted">{channel.topic}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('conversations.closeThread')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconX size={15} stroke={1.8} />
          </button>
        </div>

        {/* WhoSees + Inline Channel Edit */}
        <div className="border-b border-zv-line/70 bg-zv-surface/35 px-5 py-3">
          {editingInfo && channel.kind === 'channel' && onUpdateChannel ? (
            <form onSubmit={(e) => void handleSaveChannelInfo(e)} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <IconColorPickerTrigger
                  icon={draftIcon}
                  color={draftColor}
                  fallback="hash"
                  onChangeIcon={setDraftIcon}
                  onChangeColor={setDraftColor}
                  testId="channel-edit-icon-picker"
                />
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder={labels.channelNamePlaceholder}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-zv-line bg-zv-canvas px-3 text-xs text-zv-primary transition-shadow focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
                />
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-zv-line bg-zv-canvas p-0.5">
                {(['public', 'private', 'role_restricted'] as const).map((vis) => (
                  <button
                    key={vis}
                    type="button"
                    onClick={() => setDraftVisibility(vis)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      draftVisibility === vis
                        ? 'bg-zv-primary text-zv-canvas'
                        : 'text-zv-secondary hover:bg-zv-hover'
                    }`}
                  >
                    {vis === 'public'
                      ? 'Public'
                      : vis === 'private'
                        ? 'Private'
                        : 'Role'}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={draftTopic}
                onChange={(e) => setDraftTopic(e.target.value)}
                placeholder={labels.channelTopicPlaceholder}
                className="h-8 w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-xs text-zv-primary transition-shadow focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
              />
              {categories.length > 0 ? (
                <select
                  value={draftCategoryId ?? ''}
                  onChange={(e) => setDraftCategoryId(e.target.value || null)}
                  aria-label="Category"
                  className="h-8 w-full rounded-lg border border-zv-line bg-zv-canvas px-2 text-xs text-zv-primary focus:border-zv-line-strong focus:outline-none"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-zv-line bg-zv-canvas p-0.5">
                {(['stream', 'gallery', 'topics'] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => setDraftDefaultView(view)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      draftDefaultView === view
                        ? 'bg-zv-primary text-zv-canvas'
                        : 'text-zv-secondary hover:bg-zv-hover'
                    }`}
                  >
                    {view === 'stream' ? 'Stream' : view === 'gallery' ? (isPt ? 'Galeria' : 'Gallery') : isPt ? 'Tópicos' : 'Topics'}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs">
                <span className="text-zv-secondary">{isPt ? 'Modo lento' : 'Slowmode'}</span>
                <select
                  value={draftSlowmode}
                  onChange={(e) => setDraftSlowmode(Number(e.target.value))}
                  aria-label={isPt ? 'Modo lento' : 'Slowmode'}
                  className="bg-transparent text-xs font-medium text-zv-primary focus:outline-none"
                >
                  <option value={0}>{isPt ? 'Desativado' : 'Off'}</option>
                  <option value={5}>5s</option>
                  <option value={15}>15s</option>
                  <option value={30}>30s</option>
                  <option value={60}>60s</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingInfo(false)}
                  className="rounded-lg border border-zv-line px-2.5 py-1 text-xs font-medium text-zv-secondary hover:bg-zv-hover"
                >
                  {uiT('action.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy || !draftName.trim()}
                  className="rounded-lg bg-zv-primary px-2.5 py-1 text-xs font-medium text-zv-canvas hover:opacity-90 disabled:opacity-50"
                >
                  {uiT('action.save')}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 text-xs text-zv-secondary">
                <IconEye size={14} stroke={1.7} className="mt-0.5 shrink-0 text-zv-muted" aria-hidden="true" />
                <div>
                  <span className="font-medium text-zv-primary">{labels.whoSeesTitle}: </span>
                  <span>{labels.whoSeesDesc}</span>
                </div>
              </div>
              {channel.kind === 'channel' && onUpdateChannel ? (
                <button
                  type="button"
                  onClick={() => setEditingInfo(true)}
                  aria-label={labels.editChannel}
                  title={labels.editChannel}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                >
                  <IconPencil size={13} stroke={1.7} />
                </button>
              ) : null}
            </div>
          )}
        </div>

        {/* Members / Permissions Tabs */}
        {channel.kind === 'channel' && onLoadPermissions && onSavePermission ? (
          <div className="border-b border-zv-line/60 px-5 pt-3">
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-zv-line bg-zv-surface p-0.5">
              <button
                type="button"
                onClick={() => setSettingsTab('members')}
                className={`rounded-lg py-1 text-xs font-medium transition-colors ${
                  settingsTab === 'members'
                    ? 'bg-zv-canvas text-zv-primary shadow-xs'
                    : 'text-zv-secondary hover:text-zv-primary'
                }`}
              >
                {t('conversations.members')} ({members.length})
              </button>
              <button
                type="button"
                data-testid="channel-permissions-tab"
                onClick={() => setSettingsTab('permissions')}
                className={`rounded-lg py-1 text-xs font-medium transition-colors ${
                  settingsTab === 'permissions'
                    ? 'bg-zv-canvas text-zv-primary shadow-xs'
                    : 'text-zv-secondary hover:text-zv-primary'
                }`}
              >
                {isPt ? 'Permissões' : 'Permissions'}
              </button>
            </div>
          </div>
        ) : null}

        {settingsTab === 'permissions' && channel.kind === 'channel' && onLoadPermissions && onSavePermission ? (
          <div className="px-5 py-4">
            <PermissionOverrideEditor
              scopeType="channel"
              scopeId={channel.id}
              loadOverrides={onLoadPermissions}
              onSaveOverride={onSavePermission}
              onDeleteOverride={onDeletePermission}
            />
          </div>
        ) : (
        <>
        <div className="px-5 pt-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
              <IconUsers size={12} stroke={1.8} aria-hidden="true" />
              <span>
                {t('conversations.members')} ({members.length})
              </span>
            </h3>
            {onAddMember && channel.kind === 'channel' ? (
              <button
                type="button"
                onClick={() => setAddOpen((open) => !open)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-zv-secondary transition-colors hover:bg-zv-hover hover:text-zv-primary"
              >
                <IconPlus size={12.5} stroke={1.8} />
                <span>{addOpen ? (isPt ? 'Ocultar' : 'Hide') : isPt ? 'Adicionar participante' : 'Add participant'}</span>
              </button>
            ) : null}
          </div>

          <ul className="max-h-48 space-y-0.5 overflow-y-auto">
            {members.map((member) => {
              const isAgent = member.memberType === 'agent';
              const bot = isAgent
                ? bots.find((b) => b.id === member.memberId || b.name.toLowerCase() === member.memberId.toLowerCase())
                : undefined;
              const displayName = bot?.name ?? member.memberId;
              return (
                <li
                  key={`${member.memberType}:${member.memberId}`}
                  className="group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors hover:bg-zv-hover/60"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ConversationAvatar
                      kind={isAgent ? 'agent' : 'person'}
                      name={displayName}
                      size={28}
                      bot={bot}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium text-zv-primary">
                          {displayName}
                        </span>
                        {isAgent && bot?.modelPreference ? (
                          <span className="rounded border border-zv-line/80 bg-zv-surface px-1.5 py-[1px] font-mono text-[9.5px] text-zv-muted">
                            {bot.modelPreference}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    {isAgent && onToggleAutoReply ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-zv-muted">{labels.autoReply}</span>
                        <ToggleSwitch
                          checked={Boolean(member.autoReply)}
                          disabled={busy}
                          label={`${labels.autoReply} ${displayName}`}
                          onChange={() => void onToggleAutoReply(member.memberId, !member.autoReply)}
                        />
                      </div>
                    ) : null}
                    {onRemoveMember ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onRemoveMember(member.memberType, member.memberId)}
                        aria-label={`${labels.removeLabel} ${displayName}`}
                        title={`${labels.removeLabel} ${displayName}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted opacity-40 transition-all hover:bg-zv-danger-soft hover:text-zv-danger group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        <IconTrash size={13} stroke={1.7} />
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Add Member Section */}
        {onAddMember && channel.kind === 'channel' && addOpen ? (
          <form onSubmit={(e) => void handleAdd(e)} className="mt-3 space-y-3 border-t border-zv-line/80 px-5 py-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-zv-line bg-zv-surface p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMemberType('agent');
                  setBotPickerOpen(false);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-[9px] py-1.5 font-medium transition-all ${
                  memberType === 'agent'
                    ? 'bg-zv-canvas text-zv-primary shadow-xs ring-1 ring-zv-line/60'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('conversations.authorAgent')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMemberType('person');
                  setBotPickerOpen(false);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-[9px] py-1.5 font-medium transition-all ${
                  memberType === 'person'
                    ? 'bg-zv-canvas text-zv-primary shadow-xs ring-1 ring-zv-line/60'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconUser size={12.5} stroke={1.8} />
                <span>{t('conversations.authorHuman')}</span>
              </button>
            </div>

            {memberType === 'agent' ? (
              <div className="space-y-2.5">
                <div className="relative">
                  <button
                    type="button"
                    disabled={availableBots.length === 0 || busy}
                    onClick={() => setBotPickerOpen((open) => !open)}
                    className="flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-zv-line bg-zv-surface px-3 text-left text-xs text-zv-primary transition-colors hover:border-zv-line-strong disabled:opacity-50"
                  >
                    {activeBot ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <ConversationAvatar kind="agent" name={activeBot.name} size={24} bot={activeBot} />
                        <span className="truncate font-medium">{activeBot.name}</span>
                        {activeBot.modelPreference ? (
                          <span className="truncate font-mono text-[10px] text-zv-muted">
                            {activeBot.modelPreference}
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-zv-muted">{labels.noAgentsLeft}</span>
                    )}
                    <IconChevronDown
                      size={13}
                      className={`shrink-0 text-zv-muted transition-transform ${botPickerOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {botPickerOpen && availableBots.length > 0 ? (
                    <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-44 overflow-y-auto rounded-xl border border-zv-line bg-zv-canvas p-1 shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100">
                      {availableBots.map((bot) => {
                        const isSelected = activeBot?.id === bot.id;
                        return (
                          <li key={bot.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBotId(bot.id);
                                setBotPickerOpen(false);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                isSelected ? 'bg-zv-hover font-medium text-zv-primary' : 'text-zv-secondary hover:bg-zv-hover/60 hover:text-zv-primary'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <ConversationAvatar kind="agent" name={bot.name} size={24} bot={bot} />
                                <span className="truncate">{bot.name}</span>
                              </span>
                              {isSelected ? <IconCheck size={13} className="shrink-0 text-zv-primary" /> : null}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ToggleSwitch
                      checked={autoReply}
                      disabled={busy || availableBots.length === 0}
                      label={labels.autoReply}
                      onChange={() => setAutoReply((v) => !v)}
                    />
                    <span className="text-xs text-zv-secondary">{labels.autoReply}</span>
                  </div>
                  <button
                    type="submit"
                    disabled={busy || availableBots.length === 0}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-medium text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    <IconPlus size={13} stroke={2} />
                    <span>{labels.addButton}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={personId}
                  onChange={(e) => setPersonId(e.target.value)}
                  placeholder={labels.personPlaceholder}
                  className="h-9 flex-1 rounded-xl border border-zv-line bg-zv-surface px-3 text-xs text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !personId.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-medium text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <IconPlus size={13} stroke={2} />
                  <span>{labels.addButton}</span>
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
        </>
        )}

        {/* Footer */}
        {(onLeaveChannel || onUpdateChannel) && channel.kind === 'channel' ? (
          <div className="flex items-center justify-between gap-2 rounded-b-2xl border-t border-zv-line/80 bg-zv-surface/35 px-5 py-3">
            <div className="flex items-center gap-1">
              {onUpdateChannel ? (
                <button
                  type="button"
                  disabled={busy}
                  data-testid="channel-archive-toggle"
                  onClick={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await onUpdateChannel({
                        archivedAt: channel.archivedAt ? null : Date.now(),
                      });
                      onClose();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : t('conversations.sendFailed'));
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zv-secondary transition-colors hover:bg-zv-hover hover:text-zv-primary disabled:opacity-40"
                >
                  {channel.archivedAt ? (
                    <>
                      <IconArchiveOff size={13.5} stroke={1.8} />
                      <span>{isPt ? 'Desarquivar' : 'Unarchive'}</span>
                    </>
                  ) : (
                    <>
                      <IconArchive size={13.5} stroke={1.8} />
                      <span>{isPt ? 'Arquivar' : 'Archive'}</span>
                    </>
                  )}
                </button>
              ) : null}
              {onLeaveChannel ? (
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
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zv-danger transition-colors hover:bg-zv-danger-soft disabled:opacity-40"
                >
                  <IconLogout size={13.5} stroke={1.8} />
                  <span>{labels.leave}</span>
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium text-zv-secondary transition-colors hover:bg-zv-hover hover:text-zv-primary"
            >
              {uiT('action.close')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
