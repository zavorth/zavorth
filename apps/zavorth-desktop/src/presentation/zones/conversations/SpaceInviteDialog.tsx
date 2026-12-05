import React, { useEffect, useState } from 'react';
import {
  IconActivity,
  IconCheck,
  IconCopy,
  IconKey,
  IconLink,
  IconNetwork,
  IconRobot,
  IconTrash,
  IconUserPlus,
  IconWorld,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type {
  ConversationMemberRole,
  ConversationSpace,
  FederatedPeerPingResult,
  HostEndpointCandidate,
  HostTransportAdapterKind,
  SpaceInvite,
  SpaceInviteKind,
  SpaceMember,
} from '@zavorth/gateway-client-core';
import { IconColorPickerTrigger } from './IconColorPickerPopover';

export interface SpaceSettingsModalProps {
  readonly space: ConversationSpace;
  readonly isPrimary?: boolean;
  readonly loadMembers: (spaceId: string) => Promise<readonly SpaceMember[]>;
  readonly loadTransportEndpoints?: (spaceId: string) => Promise<readonly HostEndpointCandidate[]>;
  readonly onUpdateSpace: (params: {
    readonly spaceId: string;
    readonly name?: string;
    readonly description?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly allowExternalZavorthPeers?: boolean;
    readonly transportAdapter?: HostTransportAdapterKind | null;
    readonly hostEndpoint?: string | null;
  }) => Promise<void>;
  readonly onDeleteSpace?: (spaceId: string) => Promise<void>;
  readonly onUpdateMemberRole?: (params: {
    readonly spaceId: string;
    readonly memberType: 'person' | 'zavorth_peer';
    readonly memberId: string;
    readonly role: ConversationMemberRole;
  }) => Promise<SpaceMember | null>;
  readonly onRemoveMember?: (params: {
    readonly spaceId: string;
    readonly memberType: 'person' | 'zavorth_peer';
    readonly memberId: string;
  }) => Promise<boolean>;
  readonly onPingPeer?: (params: {
    readonly spaceId: string;
    readonly memberId: string;
  }) => Promise<FederatedPeerPingResult | null>;
  readonly onClose: () => void;
}

export const SpaceSettingsModal: React.FC<SpaceSettingsModalProps> = ({
  space,
  isPrimary = false,
  loadMembers,
  loadTransportEndpoints,
  onUpdateSpace,
  onDeleteSpace,
  onUpdateMemberRole,
  onRemoveMember,
  onPingPeer,
  onClose,
}) => {
  const uiT = useTranslator();
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const [tab, setTab] = useState<'general' | 'members' | 'transport'>('general');
  const [name, setName] = useState(space.name);
  const [description, setDescription] = useState(space.description ?? '');
  const [icon, setIcon] = useState<string | null>(space.icon ?? null);
  const [color, setColor] = useState<string | null>(space.color ?? null);
  const [allowPeers, setAllowPeers] = useState(space.allowExternalZavorthPeers !== false);
  const [transportAdapter, setTransportAdapter] = useState<HostTransportAdapterKind>(
    space.transportAdapter ?? 'local',
  );
  const [hostEndpoint, setHostEndpoint] = useState(space.hostEndpoint ?? '');
  const [endpoints, setEndpoints] = useState<readonly HostEndpointCandidate[]>([]);
  const [transportError, setTransportError] = useState<string | null>(null);
  const [members, setMembers] = useState<readonly SpaceMember[]>([]);
  const [pingByMember, setPingByMember] = useState<Record<string, FederatedPeerPingResult>>({});
  const [pingingId, setPingingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadMembers(space.id).then(setMembers);
  }, [space.id, loadMembers]);

  useEffect(() => {
    if (!loadTransportEndpoints) return;
    void loadTransportEndpoints(space.id).then(setEndpoints);
  }, [space.id, loadTransportEndpoints]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setTransportError(null);
    try {
      await onUpdateSpace({
        spaceId: space.id,
        name: trimmed,
        description: description.trim() || null,
        icon,
        color,
        allowExternalZavorthPeers: allowPeers,
        transportAdapter,
        hostEndpoint: hostEndpoint.trim() || null,
      });
      onClose();
    } catch (err: unknown) {
      setTransportError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isPt ? `Configurar ${space.name}` : `Configure ${space.name}`}
      data-testid="space-settings-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[3px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[460px] rounded-2xl border border-zv-line bg-zv-canvas p-5 text-zv-primary shadow-[0_24px_60px_rgba(0,0,0,0.16)] motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-150">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15.5px] font-semibold tracking-tight text-zv-primary">
              {isPt ? `Configurar · ${space.name}` : `Settings · ${space.name}`}
            </h3>
            <p className="mt-0.5 font-mono text-[11px] text-zv-muted">
              org_id: {space.id}
            </p>
          </div>
          <button
            type="button"
            aria-label={uiT('action.cancel')}
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconX size={15} stroke={1.8} />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-zv-line bg-zv-surface p-1">
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === 'general' ? 'bg-zv-canvas text-zv-primary shadow-xs' : 'text-zv-secondary hover:text-zv-primary'
            }`}
          >
            {uiT('settings.tab.general')}
          </button>
          <button
            type="button"
            data-testid="space-members-tab"
            onClick={() => setTab('members')}
            className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === 'members' ? 'bg-zv-canvas text-zv-primary shadow-xs' : 'text-zv-secondary hover:text-zv-primary'
            }`}
          >
            {isPt ? `Membros (${members.length})` : `Members (${members.length})`}
          </button>
          <button
            type="button"
            data-testid="space-transport-tab"
            onClick={() => setTab('transport')}
            className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === 'transport' ? 'bg-zv-canvas text-zv-primary shadow-xs' : 'text-zv-secondary hover:text-zv-primary'
            }`}
          >
            {isPt ? 'Transporte' : 'Transport'}
          </button>
        </div>

        {tab === 'transport' ? (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5">
            <p className="text-[11.5px] leading-relaxed text-zv-secondary">
              {uiT('conversations.ui.space_transport_desc')}
            </p>
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
              {endpoints.map((ep) => {
                const isSelected =
                  transportAdapter === ep.adapter &&
                  (ep.adapter === 'custom_url' || !ep.endpoint || hostEndpoint === ep.endpoint || (!hostEndpoint && ep.adapter === 'local'));
                return (
                  <button
                    key={ep.id}
                    type="button"
                    data-testid={`transport-adapter-${ep.adapter}`}
                    onClick={() => {
                      setTransportAdapter(ep.adapter);
                      if (ep.endpoint) {
                        setHostEndpoint(ep.endpoint);
                      } else if (ep.adapter === 'local') {
                        setHostEndpoint('');
                      }
                    }}
                    className={`flex w-full items-start justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-zv-primary bg-zv-surface text-zv-primary'
                        : 'border-zv-line/80 bg-zv-canvas hover:bg-zv-hover/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-zv-primary">
                        {ep.scope === 'public_internet' ? (
                          <IconWorld size={13.5} className="shrink-0 text-zv-muted" />
                        ) : (
                          <IconNetwork size={13.5} className="shrink-0 text-zv-muted" />
                        )}
                        <span className="truncate">{ep.label}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-zv-muted">{ep.description}</div>
                      {ep.endpoint ? (
                        <div className="mt-1 truncate font-mono text-[10.5px] text-zv-secondary">
                          {ep.endpoint}
                        </div>
                      ) : null}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        ep.available
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'bg-zv-surface text-zv-muted ring-1 ring-zv-line/80'
                      }`}
                    >
                      {ep.available ? (isPt ? 'Ativo' : 'Ready') : isPt ? 'Opcional' : 'Optional'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium text-zv-secondary">
                {uiT('conversations.ui.custom_endpoint_tunnel')}
              </label>
              <input
                type="text"
                data-testid="space-host-endpoint-input"
                value={hostEndpoint}
                onChange={(e) => {
                  setHostEndpoint(e.target.value);
                  if (e.target.value.trim().startsWith('wss://') || e.target.value.trim().startsWith('https://')) {
                    setTransportAdapter('custom_url');
                  }
                }}
                placeholder="wss://meu-zavorth.exemplo.com"
                className="w-full rounded-xl border border-zv-line bg-zv-canvas px-3 py-2 font-mono text-xs text-zv-primary focus:border-zv-primary focus:outline-none"
              />
            </div>

            {transportError ? (
              <p className="text-xs text-zv-danger">{transportError}</p>
            ) : null}

            <div className="flex items-center justify-end gap-2 border-t border-zv-line/70 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-zv-secondary hover:bg-zv-hover"
              >
                {uiT('action.cancel')}
              </button>
              <button
                type="submit"
                data-testid="save-space-transport-button"
                disabled={busy}
                className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-40"
              >
                {uiT('action.save')}
              </button>
            </div>
          </form>
        ) : tab === 'members' ? (
          <div className="space-y-3">
            <ul className="max-h-60 divide-y divide-zv-line/60 overflow-y-auto rounded-xl border border-zv-line/80 bg-zv-surface/35">
              {members.map((m) => {
                const ping = pingByMember[m.memberId];
                return (
                  <li key={`${m.memberType}:${m.memberId}`} className="space-y-1.5 px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {m.memberType === 'zavorth_peer' ? (
                            <IconRobot size={13.5} className="shrink-0 text-zv-primary" />
                          ) : (
                            <IconUserPlus size={13.5} className="shrink-0 text-zv-muted" />
                          )}
                          <span className="truncate font-medium text-zv-primary">
                            {m.peerLabel ?? m.memberId}
                          </span>
                        </div>
                        {m.nodeId ? (
                          <div className="mt-0.5 truncate font-mono text-[10.5px] text-zv-muted">
                            NodeMesh: {m.nodeId}
                          </div>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {m.memberType === 'zavorth_peer' && onPingPeer ? (
                          <button
                            type="button"
                            data-testid={`ping-peer-${m.memberId}`}
                            disabled={pingingId === m.memberId}
                            onClick={async () => {
                              setPingingId(m.memberId);
                              try {
                                const res = await onPingPeer({ spaceId: space.id, memberId: m.memberId });
                                if (res) {
                                  setPingByMember((prev) => ({ ...prev, [m.memberId]: res }));
                                }
                              } finally {
                                setPingingId(null);
                              }
                            }}
                            title={isPt ? 'Testar conexão do peer' : 'Ping federated peer'}
                            className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-2 py-0.5 text-[10.5px] font-medium text-zv-secondary transition-colors hover:bg-zv-hover hover:text-zv-primary disabled:opacity-40"
                          >
                            <IconActivity size={11.5} stroke={1.8} />
                            <span>{pingingId === m.memberId ? '...' : 'Ping'}</span>
                          </button>
                        ) : null}
                        {m.role === 'owner' ? (
                          <span className="rounded-full bg-zv-canvas px-2 py-0.5 text-[10.5px] font-medium text-zv-secondary ring-1 ring-zv-line/80">
                            owner
                          </span>
                        ) : onUpdateMemberRole ? (
                          <select
                            aria-label={`Role for ${m.peerLabel ?? m.memberId}`}
                            value={m.role}
                            onChange={async (e) => {
                              const nextRole = e.target.value as ConversationMemberRole;
                              const updated = await onUpdateMemberRole({
                                spaceId: space.id,
                                memberType: m.memberType,
                                memberId: m.memberId,
                                role: nextRole,
                              });
                              if (updated) {
                                setMembers((prev) =>
                                  prev.map((item) =>
                                    item.memberType === m.memberType && item.memberId === m.memberId
                                      ? updated
                                      : item,
                                  ),
                                );
                              }
                            }}
                            className="h-6 rounded-lg border border-zv-line bg-zv-canvas px-1.5 text-[10.5px] font-medium text-zv-primary focus:outline-none"
                          >
                            <option value="member">member</option>
                            <option value="admin">admin</option>
                          </select>
                        ) : (
                          <span className="rounded-full bg-zv-canvas px-2 py-0.5 text-[10.5px] font-medium text-zv-secondary ring-1 ring-zv-line/80">
                            {m.memberType === 'zavorth_peer' ? 'Zavorth Peer' : m.role}
                          </span>
                        )}
                        {m.role !== 'owner' && onRemoveMember ? (
                          <button
                            type="button"
                            data-testid={`remove-member-${m.memberId}`}
                            title={isPt ? 'Remover e revogar acesso' : 'Remove & revoke access'}
                            aria-label={isPt ? 'Remover e revogar acesso' : 'Remove & revoke access'}
                            onClick={async () => {
                              const ok = await onRemoveMember({
                                spaceId: space.id,
                                memberType: m.memberType,
                                memberId: m.memberId,
                              });
                              if (ok) {
                                setMembers((prev) =>
                                  prev.filter(
                                    (item) => !(item.memberType === m.memberType && item.memberId === m.memberId),
                                  ),
                                );
                              }
                            }}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-danger/10 hover:text-zv-danger"
                          >
                            <IconTrash size={12.5} stroke={1.8} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {ping ? (
                      <div
                        data-testid={`ping-result-${m.memberId}`}
                        className={`rounded-lg px-2 py-1 text-[10.5px] ${
                          ping.status === 'online'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : ping.status === 'paired_local_only'
                              ? 'bg-zv-canvas text-zv-secondary ring-1 ring-zv-line/70'
                              : 'bg-zv-danger/10 text-zv-danger'
                        }`}
                      >
                        {ping.detail}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-end border-t border-zv-line/70 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas hover:opacity-90"
              >
                {uiT('action.close')}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div>
              <label htmlFor="zv-edit-space-name" className="mb-1.5 block text-xs font-medium text-zv-secondary">
                {uiT('conversations.ui.icon_name')}
              </label>
              <div className="flex items-center gap-2">
                <IconColorPickerTrigger
                  icon={icon}
                  color={color}
                  fallback="folder"
                  onChangeIcon={setIcon}
                  onChangeColor={setColor}
                  testId="edit-space-icon-trigger"
                />
                <input
                  id="zv-edit-space-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-zv-line bg-zv-surface px-3 text-[13.5px] text-zv-primary focus:border-zv-line-strong focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="zv-edit-space-desc" className="mb-1.5 block text-xs font-medium text-zv-secondary">
                {uiT('marketplace.description')}
              </label>
              <input
                id="zv-edit-space-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-zv-line bg-zv-surface px-3 py-2 text-[13px] text-zv-primary focus:border-zv-line-strong focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zv-line/80 bg-zv-surface/45 px-3 py-2.5 text-xs">
              <input
                type="checkbox"
                checked={allowPeers}
                onChange={(e) => setAllowPeers(e.target.checked)}
                className="mt-0.5 rounded border-zv-line"
              />
              <span>
                <span className="block font-medium text-zv-primary">
                  {uiT('conversations.ui.allow_external_zavorth_peers_byoz')}
                </span>
                <span className="mt-0.5 block text-[11px] text-zv-muted">
                  {uiT('conversations.ui.paired_via_nodepairingservice_with_i')}
                </span>
              </span>
            </label>

            <div className="flex items-center justify-between gap-2 border-t border-zv-line/70 pt-4">
              {!isPrimary && onDeleteSpace ? (
                confirmDelete ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="confirm-delete-space-button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onDeleteSpace(space.id);
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="rounded-xl bg-zv-danger px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
                    >
                      {uiT('conversations.ui.confirm_delete')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl px-2.5 py-1.5 text-xs text-zv-muted hover:bg-zv-hover"
                    >
                      {uiT('action.cancel')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="delete-space-button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zv-danger hover:bg-zv-danger/10"
                  >
                    <IconTrash size={13.5} stroke={1.8} />
                    <span>{uiT('conversations.ui.delete_space')}</span>
                  </button>
                )
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-3.5 py-2 text-xs font-medium text-zv-secondary hover:bg-zv-hover"
                >
                  {uiT('action.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy || !name.trim()}
                  className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-40"
                >
                  {uiT('action.save')}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export interface CreateSpaceModalProps {
  readonly onCreate: (input: {
    readonly name: string;
    readonly description?: string;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly allowExternalZavorthPeers?: boolean;
  }) => Promise<void>;
  readonly onClose: () => void;
}

export const CreateSpaceModal: React.FC<CreateSpaceModalProps> = ({ onCreate, onClose }) => {
  const uiT = useTranslator();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [allowPeers, setAllowPeers] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onCreate({
        name: trimmed,
        ...(description.trim() ? { description: description.trim() } : {}),
        icon,
        color,
        allowExternalZavorthPeers: allowPeers,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={uiT('conversations.ui.new_space')}
      data-testid="create-space-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[3px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-[430px] rounded-2xl border border-zv-line bg-zv-canvas p-5 text-zv-primary shadow-[0_24px_60px_rgba(0,0,0,0.16)] motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-150"
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15.5px] font-semibold tracking-tight text-zv-primary">
              {uiT('conversations.ui.new_space')}
            </h3>
            <p className="mt-0.5 text-[12px] text-zv-muted">
              {uiT('conversations.ui.create_an_isolated_server_for_studen')}
            </p>
          </div>
          <button
            type="button"
            aria-label={uiT('action.cancel')}
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconX size={15} stroke={1.8} />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="zv-space-name" className="mb-1.5 block text-xs font-medium text-zv-secondary">
              {uiT('conversations.ui.icon_name')}
            </label>
            <div className="flex items-center gap-2">
              <IconColorPickerTrigger
                icon={icon}
                color={color}
                fallback="folder"
                onChangeIcon={setIcon}
                onChangeColor={setColor}
                testId="space-icon-picker-trigger"
              />
              <input
                id="zv-space-name"
                data-testid="space-name-input"
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={uiT('conversations.ui.e_g_students_friends_ai_lab')}
                className="h-10 min-w-0 flex-1 rounded-xl border border-zv-line bg-zv-surface px-3 text-[13.5px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="zv-space-desc" className="mb-1.5 block text-xs font-medium text-zv-secondary">
              {uiT('conversations.ui.description_optional')}
            </label>
            <input
              id="zv-space-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={uiT('conversations.ui.classes_projects_and_q_a')}
              className="w-full rounded-xl border border-zv-line bg-zv-surface px-3 py-2 text-[13px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zv-line/80 bg-zv-surface/45 px-3 py-2.5 text-xs">
            <input
              type="checkbox"
              checked={allowPeers}
              onChange={(e) => setAllowPeers(e.target.checked)}
              className="mt-0.5 rounded border-zv-line"
            />
            <span>
              <span className="block font-medium text-zv-primary">
                {uiT('conversations.ui.allow_members_to_bring_their_own_zav')}
              </span>
              <span className="mt-0.5 block text-[11px] text-zv-muted">
                {uiT('conversations.ui.enables_federated_peer_pairing_codes')}
              </span>
            </span>
          </label>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-zv-line/70 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3.5 py-2 text-xs font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary"
          >
            {uiT('action.cancel')}
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            data-testid="create-space-submit"
            className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-40"
          >
            {uiT('conversations.ui.create_space')}
          </button>
        </div>
      </form>
    </div>
  );
};

export interface SpaceInviteDialogProps {
  readonly space: ConversationSpace;
  readonly initialTab?: 'person' | 'zavorth_peer' | 'join';
  readonly loadInvites: (spaceId: string) => Promise<readonly SpaceInvite[]>;
  readonly onCreateInvite: (params: {
    readonly spaceId: string;
    readonly kind: SpaceInviteKind;
    readonly role: ConversationMemberRole;
    readonly label?: string;
    readonly expiresInHours?: number | null;
  }) => Promise<SpaceInvite | null>;
  readonly onRevokeInvite: (code: string) => Promise<void>;
  readonly onAcceptInvite: (code: string) => Promise<void>;
  readonly onClose: () => void;
}

export const SpaceInviteDialog: React.FC<SpaceInviteDialogProps> = ({
  space,
  initialTab = 'person',
  loadInvites,
  onCreateInvite,
  onRevokeInvite,
  onAcceptInvite,
  onClose,
}) => {
  const uiT = useTranslator();
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const [tab, setTab] = useState<'person' | 'zavorth_peer' | 'join'>(initialTab);
  const [invites, setInvites] = useState<readonly SpaceInvite[]>([]);
  const [role, setRole] = useState<ConversationMemberRole>('member');
  const [expiresHours, setExpiresHours] = useState<number | null>(168);
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async (): Promise<void> => {
    const list = await loadInvites(space.id);
    setInvites(list.filter((i) => !i.revokedAt));
  };

  useEffect(() => {
    void refresh();
  }, [space.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const formatInviteLink = (invite: SpaceInvite): string => {
    const epQuery = invite.hostEndpoint ? `&endpoint=${encodeURIComponent(invite.hostEndpoint)}` : '';
    if (invite.kind === 'zavorth_peer') {
      return `zavorth://pair?code=${invite.code}${invite.nodeId ? `&node=${invite.nodeId}` : ''}${epQuery}`;
    }
    return invite.hostEndpoint
      ? `zavorth://join/${invite.code}?endpoint=${encodeURIComponent(invite.hostEndpoint)}`
      : `zavorth://join/${invite.code}`;
  };

  const handleCopy = async (invite: SpaceInvite): Promise<void> => {
    const text = formatInviteLink(invite);
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Ignore clipboard restrictions in headless contexts.
    }
    setCopiedCode(invite.code);
    window.setTimeout(() => setCopiedCode((c) => (c === invite.code ? null : c)), 1800);
  };

  const handleGenerate = async (kind: SpaceInviteKind): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateInvite({
        spaceId: space.id,
        kind,
        role,
        expiresInHours: expiresHours,
      });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!joinCode.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onAcceptInvite(joinCode.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const filteredInvites = invites.filter((i) => i.kind === (tab === 'zavorth_peer' ? 'zavorth_peer' : 'person'));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isPt ? `Convidar para ${space.name}` : `Invite to ${space.name}`}
      data-testid="space-invite-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[3px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[480px] rounded-2xl border border-zv-line bg-zv-canvas p-5 text-zv-primary shadow-[0_24px_60px_rgba(0,0,0,0.16)] motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-150">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15.5px] font-semibold tracking-tight text-zv-primary">
              {isPt ? `Convites · ${space.name}` : `Invites · ${space.name}`}
            </h3>
            <p className="mt-0.5 text-[12px] text-zv-muted">
              {uiT('conversations.ui.invite_people_or_generate_a_pairing_')}
            </p>
          </div>
          <button
            type="button"
            aria-label={uiT('action.cancel')}
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconX size={15} stroke={1.8} />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-zv-line bg-zv-surface p-1">
          <button
            type="button"
            onClick={() => setTab('person')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === 'person' ? 'bg-zv-canvas text-zv-primary shadow-xs' : 'text-zv-secondary hover:text-zv-primary'
            }`}
          >
            <IconUserPlus size={13} stroke={1.8} />
            <span>{uiT('conversations.ui.people')}</span>
          </button>
          <button
            type="button"
            data-testid="invite-zavorth-peer-tab"
            onClick={() => setTab('zavorth_peer')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === 'zavorth_peer' ? 'bg-zv-canvas text-zv-primary shadow-xs' : 'text-zv-secondary hover:text-zv-primary'
            }`}
          >
            <IconRobot size={13} stroke={1.8} />
            <span>{uiT('conversations.ui.zavorth_peer')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('join')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === 'join' ? 'bg-zv-canvas text-zv-primary shadow-xs' : 'text-zv-secondary hover:text-zv-primary'
            }`}
          >
            <IconKey size={13} stroke={1.8} />
            <span>{uiT('conversations.ui.join')}</span>
          </button>
        </div>

        {tab === 'join' ? (
          <form onSubmit={(e) => void handleJoin(e)} className="space-y-3.5">
            <div>
              <label htmlFor="zv-join-code" className="mb-1.5 block text-xs font-medium text-zv-secondary">
                {uiT('conversations.ui.invite_link_or_code')}
              </label>
              <input
                id="zv-join-code"
                type="text"
                autoFocus
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="zavorth://join/INV-8A3F2B1C"
                className="w-full rounded-xl border border-zv-line bg-zv-surface px-3 py-2 font-mono text-xs text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong focus:outline-none"
              />
            </div>
            {(() => {
              const trimmed = joinCode.trim();
              if (!trimmed.toLowerCase().startsWith('zavorth://')) return null;
              const isPair = /^zavorth:\/\/pair/i.test(trimmed);
              let parsedCode = '';
              let parsedNode = '';
              let parsedEndpoint = '';
              try {
                const normalized = trimmed.replace(/^zavorth:\/\//i, 'https://zavorth.local/');
                const url = new URL(normalized);
                parsedCode = url.searchParams.get('code') || url.pathname.replace(/^\/(?:join|pair)\/?/i, '').trim();
                parsedNode = url.searchParams.get('node') || '';
                parsedEndpoint = url.searchParams.get('endpoint') || '';
              } catch {
                return null;
              }
              return (
                <div
                  data-testid="invite-uri-preview"
                  className="space-y-1 rounded-xl border border-zv-line/80 bg-zv-surface/55 px-3 py-2.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zv-primary">
                      {isPair
                        ? isPt
                          ? 'Pareamento de Zavorth (BYOZ)'
                          : 'Zavorth Peer Pairing (BYOZ)'
                        : isPt
                          ? 'Convite de Pessoa'
                          : 'Person Invite'}
                    </span>
                    {parsedCode ? (
                      <span className="rounded bg-zv-canvas px-1.5 py-0.5 font-mono text-[10px] text-zv-secondary ring-1 ring-zv-line/80">
                        {parsedCode}
                      </span>
                    ) : null}
                  </div>
                  {parsedNode ? (
                    <div className="truncate font-mono text-[10.5px] text-zv-muted">
                      NodeMesh: {parsedNode}
                    </div>
                  ) : null}
                  {parsedEndpoint ? (
                    <div className="truncate font-mono text-[10.5px] text-emerald-700 dark:text-emerald-300">
                      Endpoint: {parsedEndpoint}
                    </div>
                  ) : null}
                </div>
              );
            })()}
            {error ? <p className="text-xs text-zv-danger">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={busy || !joinCode.trim()}
                className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-40"
              >
                {uiT('conversations.ui.join_space')}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            {tab === 'zavorth_peer' ? (
              <p className="rounded-xl border border-zv-line/80 bg-zv-surface/55 px-3 py-2.5 text-[11.5px] leading-relaxed text-zv-secondary">
                {uiT('conversations.ui.a_friend_or_student_can_paste_this_c')}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as ConversationMemberRole)}
                aria-label={uiT('conversations.ui.role')}
                className="h-9 rounded-xl border border-zv-line bg-zv-surface px-2.5 text-xs text-zv-primary focus:outline-none"
              >
                <option value="member">{uiT('conversations.ui.member')}</option>
                <option value="admin">{uiT('conversations.ui.admin')}</option>
              </select>
              <select
                value={expiresHours === null ? 'never' : String(expiresHours)}
                onChange={(e) => setExpiresHours(e.target.value === 'never' ? null : Number(e.target.value))}
                aria-label={uiT('conversations.ui.expiration')}
                className="h-9 rounded-xl border border-zv-line bg-zv-surface px-2.5 text-xs text-zv-primary focus:outline-none"
              >
                <option value="24">{uiT('conversations.ui.expires_in_24h')}</option>
                <option value="168">{uiT('conversations.ui.expires_in_7_days')}</option>
                <option value="never">{uiT('conversations.ui.never_expires')}</option>
              </select>
              <button
                type="button"
                disabled={busy}
                data-testid="generate-invite-button"
                onClick={() => void handleGenerate(tab)}
                className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-40"
              >
                <IconLink size={13.5} stroke={1.8} />
                <span>{uiT('conversations.ui.generate_link')}</span>
              </button>
            </div>

            {error ? <p className="text-xs text-zv-danger">{error}</p> : null}

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {uiT('conversations.ui.active_links')} ({filteredInvites.length})
              </div>
              {filteredInvites.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zv-line px-3 py-5 text-center text-xs text-zv-muted">
                  {uiT('conversations.ui.no_invite_links_generated_yet')}
                </div>
              ) : (
                <ul className="max-h-44 space-y-1.5 overflow-y-auto">
                  {filteredInvites.map((inv) => {
                    const link = formatInviteLink(inv);
                    const copied = copiedCode === inv.code;
                    return (
                      <li
                        key={inv.code}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/80 bg-zv-surface/45 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-[11.5px] font-medium text-zv-primary">{link}</div>
                          <div className="mt-0.5 text-[10.5px] text-zv-muted">
                            {inv.role} · {inv.uses} {isPt ? (inv.uses === 1 ? 'uso' : 'usos') : inv.uses === 1 ? 'use' : 'uses'}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopy(inv)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-2 text-[11px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary"
                          >
                            {copied ? <IconCheck size={12} className="text-emerald-600" /> : <IconCopy size={12} />}
                            <span>{copied ? uiT('action.copied') : uiT('action.copy')}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={uiT('conversations.ui.revoke_invite')}
                            onClick={() => {
                              void onRevokeInvite(inv.code).then(() => refresh());
                            }}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted hover:bg-red-500/10 hover:text-zv-danger"
                          >
                            <IconTrash size={13} stroke={1.7} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
