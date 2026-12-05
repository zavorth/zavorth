import React, { useEffect, useState } from 'react';
import { IconCheck, IconMinus, IconShieldLock, IconTrash, IconX } from '@tabler/icons-react';
import type {
  PermissionFlag,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
} from '@zavorth/gateway-client-core';

export const ALL_PERMISSION_FLAGS: readonly {
  readonly id: PermissionFlag;
  readonly labelPt: string;
  readonly labelEn: string;
}[] = [
  { id: 'view_channel', labelPt: 'Ver sala', labelEn: 'View channel' },
  { id: 'send_messages', labelPt: 'Enviar mensagens', labelEn: 'Send messages' },
  { id: 'create_threads', labelPt: 'Criar tópicos', labelEn: 'Create threads' },
  { id: 'attach_media', labelPt: 'Anexar mídia', labelEn: 'Attach media' },
  { id: 'invoke_agents', labelPt: 'Invocar agentes', labelEn: 'Invoke agents' },
  { id: 'approve_actions', labelPt: 'Aprovar ações', labelEn: 'Approve actions' },
  { id: 'manage_messages', labelPt: 'Gerenciar mensagens', labelEn: 'Manage messages' },
  { id: 'manage_channel', labelPt: 'Gerenciar sala', labelEn: 'Manage channel' },
];

export interface PermissionOverrideEditorProps {
  readonly scopeType: PermissionScopeType;
  readonly scopeId: string;
  readonly loadOverrides: (scopeType: PermissionScopeType, scopeId: string) => Promise<readonly PermissionOverride[]>;
  readonly onSaveOverride: (params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
    readonly allow: readonly PermissionFlag[];
    readonly deny: readonly PermissionFlag[];
  }) => Promise<void>;
  readonly onDeleteOverride?: (params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
  }) => Promise<void>;
}

const DEFAULT_TARGETS: readonly { readonly targetType: PermissionTargetType; readonly targetId: string; readonly labelPt: string; readonly labelEn: string }[] = [
  { targetType: 'role', targetId: 'member', labelPt: 'Membros', labelEn: 'Members' },
  { targetType: 'role', targetId: 'admin', labelPt: 'Administradores', labelEn: 'Admins' },
  { targetType: 'agent', targetId: '*', labelPt: 'Agentes (Bots)', labelEn: 'Agents (Bots)' },
];

export const PermissionOverrideEditor: React.FC<PermissionOverrideEditorProps> = ({
  scopeType,
  scopeId,
  loadOverrides,
  onSaveOverride,
  onDeleteOverride,
}) => {
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const [overrides, setOverrides] = useState<readonly PermissionOverride[]>([]);
  const [selectedKey, setSelectedKey] = useState('role:member');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const refresh = async (): Promise<void> => {
    setLoading(true);
    try {
      const list = await loadOverrides(scopeType, scopeId);
      setOverrides(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, [scopeType, scopeId]);

  const [targetType, targetId] = selectedKey.split(':') as [PermissionTargetType, string];
  const current = overrides.find((o) => o.targetType === targetType && o.targetId === targetId);
  const allowSet = new Set(current?.allow ?? []);
  const denySet = new Set(current?.deny ?? []);

  const setFlagState = async (flag: PermissionFlag, state: 'allow' | 'inherit' | 'deny'): Promise<void> => {
    if (saving) return;
    setSaving(true);
    try {
      const nextAllow = new Set(allowSet);
      const nextDeny = new Set(denySet);
      nextAllow.delete(flag);
      nextDeny.delete(flag);
      if (state === 'allow') nextAllow.add(flag);
      if (state === 'deny') nextDeny.add(flag);
      await onSaveOverride({
        scopeType,
        scopeId,
        targetType,
        targetId,
        allow: [...nextAllow],
        deny: [...nextDeny],
      });
      await refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleResetTarget = async (): Promise<void> => {
    if (!onDeleteOverride || saving) return;
    setSaving(true);
    try {
      await onDeleteOverride({ scopeType, scopeId, targetType, targetId });
      await refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="permission-override-editor" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {DEFAULT_TARGETS.map((t) => {
            const key = `${t.targetType}:${t.targetId}`;
            const active = selectedKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedKey(key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-zv-primary text-zv-canvas shadow-xs'
                    : 'bg-zv-surface text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                }`}
              >
                {isPt ? t.labelPt : t.labelEn}
              </button>
            );
          })}
        </div>
        {current && !current.inheritedFromCategoryId && onDeleteOverride ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleResetTarget()}
            title={isPt ? 'Limpar regras deste grupo' : 'Clear overrides for this target'}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-danger"
          >
            <IconTrash size={12} stroke={1.7} />
            <span>{isPt ? 'Redefinir' : 'Reset'}</span>
          </button>
        ) : null}
      </div>

      {current?.inheritedFromCategoryId ? (
        <div className="flex items-center gap-1.5 rounded-lg border border-zv-line/80 bg-zv-surface/60 px-2.5 py-1.5 text-[11px] text-zv-muted">
          <IconShieldLock size={13} stroke={1.7} className="shrink-0" />
          <span>
            {isPt
              ? 'Herdando regras da categoria. Alterar aqui sobrescreve apenas esta sala.'
              : 'Inheriting rules from category. Changing any flag creates a channel-specific override.'}
          </span>
        </div>
      ) : null}

      {loading ? (
        <div className="py-4 text-center text-xs text-zv-muted">
          {isPt ? 'Carregando permissões…' : 'Loading permissions…'}
        </div>
      ) : (
        <ul className="max-h-56 divide-y divide-zv-line/60 overflow-y-auto rounded-xl border border-zv-line/80 bg-zv-surface/35">
          {ALL_PERMISSION_FLAGS.map((flag) => {
            const state: 'allow' | 'inherit' | 'deny' = allowSet.has(flag.id)
              ? 'allow'
              : denySet.has(flag.id)
                ? 'deny'
                : 'inherit';
            return (
              <li
                key={flag.id}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <span className="font-medium text-zv-primary">
                  {isPt ? flag.labelPt : flag.labelEn}
                </span>
                <div className="inline-flex items-center rounded-lg border border-zv-line bg-zv-canvas p-0.5">
                  <button
                    type="button"
                    disabled={saving}
                    aria-label={`${flag.id} deny`}
                    aria-pressed={state === 'deny'}
                    onClick={() => void setFlagState(flag.id, 'deny')}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                      state === 'deny'
                        ? 'bg-red-500 text-white'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-red-500'
                    }`}
                  >
                    <IconX size={12.5} stroke={2} />
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    aria-label={`${flag.id} inherit`}
                    aria-pressed={state === 'inherit'}
                    onClick={() => void setFlagState(flag.id, 'inherit')}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                      state === 'inherit'
                        ? 'bg-zv-surface text-zv-primary ring-1 ring-zv-line-strong'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    <IconMinus size={12.5} stroke={2} />
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    aria-label={`${flag.id} allow`}
                    aria-pressed={state === 'allow'}
                    onClick={() => void setFlagState(flag.id, 'allow')}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                      state === 'allow'
                        ? 'bg-emerald-600 text-white'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-emerald-600'
                    }`}
                  >
                    <IconCheck size={12.5} stroke={2} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
