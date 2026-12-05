import React, { useEffect, useState } from 'react';
import {
  IconCheck,
  IconCopy,
  IconKey,
  IconLink,
  IconRobot,
  IconTrash,
  IconUserPlus,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type {
  ConversationMemberRole,
  ConversationSpace,
  SpaceInvite,
  SpaceInviteKind,
} from '@zavorth/gateway-client-core';
import { IconColorPickerTrigger } from './IconColorPickerPopover';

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
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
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
      aria-label={isPt ? 'Novo espaço' : 'New space'}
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
              {isPt ? 'Novo espaço' : 'New space'}
            </h3>
            <p className="mt-0.5 text-[12px] text-zv-muted">
              {isPt
                ? 'Crie um ambiente isolado para alunos, amigos ou projetos.'
                : 'Create an isolated server for students, friends, or projects.'}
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
              {isPt ? 'Ícone e nome' : 'Icon & name'}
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
                placeholder={isPt ? 'Ex.: Meus Alunos, Amigos, Lab IA…' : 'e.g. Students, Friends, AI Lab…'}
                className="h-10 min-w-0 flex-1 rounded-xl border border-zv-line bg-zv-surface px-3 text-[13.5px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="zv-space-desc" className="mb-1.5 block text-xs font-medium text-zv-secondary">
              {isPt ? 'Descrição (opcional)' : 'Description (optional)'}
            </label>
            <input
              id="zv-space-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={isPt ? 'Aulas, projetos práticos e dúvidas' : 'Classes, projects, and Q&A'}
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
                {isPt ? 'Permitir que membros tragam seu próprio Zavorth' : 'Allow members to bring their own Zavorth'}
              </span>
              <span className="mt-0.5 block text-[11px] text-zv-muted">
                {isPt
                  ? 'Habilita códigos de pareamento federado (BYOZ) com permissões por sala.'
                  : 'Enables federated peer pairing codes (BYOZ) with per-channel permissions.'}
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
            {isPt ? 'Criar espaço' : 'Create space'}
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

  const formatInviteLink = (invite: SpaceInvite): string =>
    invite.kind === 'zavorth_peer'
      ? `zavorth://pair?code=${invite.code}`
      : `zavorth://join/${invite.code}`;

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
              {isPt
                ? 'Convide pessoas ou gere pareamento para trazer outro Zavorth.'
                : 'Invite people or generate a pairing code for another Zavorth.'}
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
            <span>{isPt ? 'Pessoas' : 'People'}</span>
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
            <span>{isPt ? 'Outro Zavorth' : 'Zavorth Peer'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('join')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === 'join' ? 'bg-zv-canvas text-zv-primary shadow-xs' : 'text-zv-secondary hover:text-zv-primary'
            }`}
          >
            <IconKey size={13} stroke={1.8} />
            <span>{isPt ? 'Entrar' : 'Join'}</span>
          </button>
        </div>

        {tab === 'join' ? (
          <form onSubmit={(e) => void handleJoin(e)} className="space-y-3.5">
            <div>
              <label htmlFor="zv-join-code" className="mb-1.5 block text-xs font-medium text-zv-secondary">
                {isPt ? 'Link ou código de convite' : 'Invite link or code'}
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
            {error ? <p className="text-xs text-red-500">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={busy || !joinCode.trim()}
                className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-40"
              >
                {isPt ? 'Entrar no espaço' : 'Join space'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            {tab === 'zavorth_peer' ? (
              <p className="rounded-xl border border-zv-line/80 bg-zv-surface/55 px-3 py-2.5 text-[11.5px] leading-relaxed text-zv-secondary">
                {isPt
                  ? 'Um amigo ou aluno pode colar este código no Zavorth dele para acoplar o próprio agente a este espaço via malha federada (NodePairing), respeitando as permissões de cada sala.'
                  : 'A friend or student can paste this code in their Zavorth to pair their own agent into this space over the federated mesh, respecting per-channel permissions.'}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as ConversationMemberRole)}
                aria-label={isPt ? 'Papel' : 'Role'}
                className="h-9 rounded-xl border border-zv-line bg-zv-surface px-2.5 text-xs text-zv-primary focus:outline-none"
              >
                <option value="member">{isPt ? 'Membro' : 'Member'}</option>
                <option value="admin">{isPt ? 'Administrador' : 'Admin'}</option>
              </select>
              <select
                value={expiresHours === null ? 'never' : String(expiresHours)}
                onChange={(e) => setExpiresHours(e.target.value === 'never' ? null : Number(e.target.value))}
                aria-label={isPt ? 'Validade' : 'Expiration'}
                className="h-9 rounded-xl border border-zv-line bg-zv-surface px-2.5 text-xs text-zv-primary focus:outline-none"
              >
                <option value="24">{isPt ? 'Expira em 24h' : 'Expires in 24h'}</option>
                <option value="168">{isPt ? 'Expira em 7 dias' : 'Expires in 7 days'}</option>
                <option value="never">{isPt ? 'Sem expiração' : 'Never expires'}</option>
              </select>
              <button
                type="button"
                disabled={busy}
                data-testid="generate-invite-button"
                onClick={() => void handleGenerate(tab)}
                className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-40"
              >
                <IconLink size={13.5} stroke={1.8} />
                <span>{isPt ? 'Gerar link' : 'Generate link'}</span>
              </button>
            </div>

            {error ? <p className="text-xs text-red-500">{error}</p> : null}

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {isPt ? 'Links ativos' : 'Active links'} ({filteredInvites.length})
              </div>
              {filteredInvites.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zv-line px-3 py-5 text-center text-xs text-zv-muted">
                  {isPt ? 'Nenhum link gerado ainda.' : 'No invite links generated yet.'}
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
                            <span>{copied ? (isPt ? 'Copiado' : 'Copied') : isPt ? 'Copiar' : 'Copy'}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={isPt ? 'Revogar convite' : 'Revoke invite'}
                            onClick={() => {
                              void onRevokeInvite(inv.code).then(() => refresh());
                            }}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted hover:bg-red-500/10 hover:text-red-500"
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
