import { useTranslator } from '@zavorth/ui';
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
  readonly labelKey:
    | 'conversations.ui.perm_view_channel'
    | 'conversations.ui.perm_send_messages'
    | 'conversations.ui.perm_create_threads'
    | 'conversations.ui.perm_attach_media'
    | 'conversations.ui.perm_invoke_agents'
    | 'conversations.ui.perm_approve_actions'
    | 'conversations.ui.perm_manage_messages'
    | 'conversations.ui.perm_manage_channel';
}[] = [
  { id: 'view_channel', labelKey: 'conversations.ui.perm_view_channel' },
  { id: 'send_messages', labelKey: 'conversations.ui.perm_send_messages' },
  { id: 'create_threads', labelKey: 'conversations.ui.perm_create_threads' },
  { id: 'attach_media', labelKey: 'conversations.ui.perm_attach_media' },
  { id: 'invoke_agents', labelKey: 'conversations.ui.perm_invoke_agents' },
  { id: 'approve_actions', labelKey: 'conversations.ui.perm_approve_actions' },
  { id: 'manage_messages', labelKey: 'conversations.ui.perm_manage_messages' },
  { id: 'manage_channel', labelKey: 'conversations.ui.perm_manage_channel' },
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

const DEFAULT_TARGETS: readonly {
  readonly targetType: PermissionTargetType;
  readonly targetId: string;
  readonly labelKey:
    | 'conversations.ui.target_members'
    | 'conversations.ui.target_admins'
    | 'conversations.ui.target_agents';
}[] = [
  { targetType: 'role', targetId: 'member', labelKey: 'conversations.ui.target_members' },
  { targetType: 'role', targetId: 'admin', labelKey: 'conversations.ui.target_admins' },
  { targetType: 'agent', targetId: '*', labelKey: 'conversations.ui.target_agents' },
];

export const PermissionOverrideEditor: React.FC<PermissionOverrideEditorProps> = ({
  scopeType,
  scopeId,
  loadOverrides,
  onSaveOverride,
  onDeleteOverride,
}) => {  const uiT = useTranslator();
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
                {uiT(t.labelKey)}
              </button>
            );
          })}
        </div>
        {current && !current.inheritedFromCategoryId && onDeleteOverride ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleResetTarget()}
            title={uiT('conversations.ui.clear_overrides_for_this_target')}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-danger"
          >
            <IconTrash size={12} stroke={1.7} />
            <span>{uiT('action.reset')}</span>
          </button>
        ) : null}
      </div>

      {current?.inheritedFromCategoryId ? (
        <div className="flex items-center gap-1.5 rounded-lg border border-zv-line/80 bg-zv-surface/60 px-2.5 py-1.5 text-[11px] text-zv-muted">
          <IconShieldLock size={13} stroke={1.7} className="shrink-0" />
          <span>
            {uiT('conversations.ui.inheriting_rules_from_category_chang')}
          </span>
        </div>
      ) : null}

      {loading ? (
        <div className="py-4 text-center text-xs text-zv-muted">
          {uiT('conversations.ui.loading_permissions')}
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
                  {uiT(flag.labelKey)}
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
                        ? 'bg-zv-danger text-white'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-zv-danger'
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
                        ? 'bg-zv-success text-white'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-zv-success'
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
