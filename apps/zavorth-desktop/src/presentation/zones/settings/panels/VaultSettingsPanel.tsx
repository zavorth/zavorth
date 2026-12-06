import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { ProceduralAvatar, SettingsSection, useLocale, useTranslator, type MessageKey } from '@zavorth/ui';
import { botsStore } from '@/core/session/SessionBus';
import {
  deleteVaultSecret,
  getVaultCapability,
  listVaultSecretKeys,
  setVaultSecret,
  type VaultCapability,
} from '@/core/settings/SecretsVaultClient';
import {
  credentialSubViewStore,
  setCredentialSubView,
  type CredentialSubView,
} from '@/core/settings/SettingsBus';

export function classifyVaultKey(key: string): CredentialSubView {
  const normalized = key.trim().toLowerCase();
  if (
    normalized.startsWith('env:') ||
    normalized.startsWith('mcp:') ||
    normalized.startsWith('tool:') ||
    normalized.startsWith('connector:') ||
    normalized.startsWith('oauth:') ||
    normalized.includes('.mcp.') ||
    normalized.includes('.tool.')
  ) {
    return 'tools';
  }
  return 'settings';
}

export type VaultAgentPolicy = 'ask' | 'allow' | 'deny';

const VAULT_AGENT_POLICY_KEY = 'zavorth.vault.agentPolicies.v1';

function loadAgentVaultPolicies(): Readonly<Record<string, VaultAgentPolicy>> {
  try {
    const raw = localStorage.getItem(VAULT_AGENT_POLICY_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, VaultAgentPolicy>) : {};
  } catch {
    return {};
  }
}

export const VaultSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));
  const kview = useStore(credentialSubViewStore);
  const bots = useStore(botsStore);
  const [agentPolicies, setAgentPolicies] = useState<Readonly<Record<string, VaultAgentPolicy>>>(() =>
    loadAgentVaultPolicies(),
  );

  const handleSetAgentPolicy = (botId: string, policy: VaultAgentPolicy) => {
    setAgentPolicies((prev) => {
      const next = { ...prev, [botId]: policy };
      try {
        localStorage.setItem(VAULT_AGENT_POLICY_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };
  const [capability, setCapability] = useState<VaultCapability>({ available: false, backend: 'unavailable' });
  const [keys, setKeys] = useState<readonly string[]>([]);
  const [secretKey, setSecretKey] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
  const [statusKey, setStatusKey] = useState<MessageKey | null>(null);

  const visibleKeys = useMemo(() => {
    if (kview === 'all') return keys;
    return keys.filter((k) => classifyVaultKey(k) === kview);
  }, [keys, kview]);

  const refresh = async () => {
    setErrorKey(null);
    const cap = await getVaultCapability();
    setCapability(cap);
    if (cap.available) {
      const list = await listVaultSecretKeys();
      if (list.ok) {
        setKeys(list.keys);
      } else {
        console.error('[VaultSettingsPanel] Failed to list vault keys:', list.error);
        setErrorKey('statusbar.state.unavailable');
      }
    } else {
      setKeys([]);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorKey(null);
    setStatusKey(null);
    if (!secretKey.trim() || !secretValue.trim()) {
      setErrorKey('error.layer.auth.body');
      return;
    }
    const res = await setVaultSecret(secretKey.trim(), secretValue);
    if (!res.ok) {
      console.error('[VaultSettingsPanel] Failed to save vault secret:', res.error);
      setErrorKey('vault.mutationFailed');
      return;
    }
    setSecretKey('');
    setSecretValue('');
    setStatusKey('vault.savedNotice');
    await refresh();
  };

  const handleDelete = async (key: string) => {
    setErrorKey(null);
    const res = await deleteVaultSecret(key);
    if (!res.ok) {
      console.error('[VaultSettingsPanel] Failed to delete vault secret:', res.error);
      setErrorKey('vault.mutationFailed');
      return;
    }
    setStatusKey('vault.deletedNotice');
    await refresh();
  };

  return (
    <div data-testid="settings-panel-vault" className="space-y-4">
      <SettingsSection
        title={t('vault.title')}
        description={t('vault.description')}
      >
        <div
          data-testid="vault-capability-badge"
          className="text-xs px-3 py-2 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
        >
          <span className="font-mono">{capability.backend}</span> (
          {capability.available ? t('vault.encrypted') : t('statusbar.state.unavailable')})
        </div>

        {!capability.available && (
          <div className="text-xs text-[var(--zv-alias-text-muted)]">
            {t('vault.unavailableNotice')}
          </div>
        )}

        {errorKey && (
          <div
            data-testid="vault-error-banner"
            className="flex items-center justify-between text-xs px-3 py-2 rounded border border-[var(--zv-alias-border-danger)] bg-[var(--zv-alias-danger-soft)] text-[var(--zv-alias-text-danger)]"
          >
            <span>{t(errorKey)}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="underline font-medium cursor-pointer ml-2"
            >
              {t('action.retry')}
            </button>
          </div>
        )}

        {statusKey && (
          <div
            data-testid="vault-status-banner"
            className="text-xs px-3 py-2 rounded border border-[var(--zv-alias-border-success)] bg-[var(--zv-alias-success-soft)] text-[var(--zv-alias-text-success)]"
          >
            {t(statusKey)}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-2 pt-2">
          <input
            type="text"
            data-testid="vault-key-input"
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            placeholder={t('vault.keyPlaceholder')}
            className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
          />
          <input
            type="password"
            data-testid="vault-value-input"
            value={secretValue}
            onChange={(e) => setSecretValue(e.target.value)}
            placeholder={t('vault.valuePlaceholder')}
            className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
          />
          <button
            type="submit"
            disabled={!capability.available}
            data-testid="vault-save-btn"
            className="px-3 py-1.5 text-xs rounded bg-[var(--zv-alias-accent-solid)] text-[var(--zv-alias-accent-contrast)] disabled:opacity-50 cursor-pointer"
          >
            {t('vault.saveSecret')}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1 pt-2 text-[11px]">
          {(
            [
              { id: 'all', labelKey: 'common.all' },
              { id: 'tools', labelKey: 'settings.panel.toolset.title' },
              { id: 'settings', labelKey: 'settings.title' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`vault-kview-${item.id}`}
              onClick={() => setCredentialSubView(item.id)}
              className={`px-2 py-1 rounded border cursor-pointer ${
                kview === item.id
                  ? 'border-[var(--zv-alias-accent-solid)] bg-[var(--zv-alias-accent-soft)] font-medium'
                  : 'border-[var(--zv-alias-border-subtle)] text-[var(--zv-alias-text-muted)]'
              }`}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>

        <div className="space-y-1 pt-2">
          {visibleKeys.length === 0 ? (
            <p className="text-xs text-[var(--zv-alias-text-muted)]">{t('vault.empty')}</p>
          ) : (
            visibleKeys.map((k) => {
              const category = classifyVaultKey(k);
              return (
                <div
                  key={k}
                  data-testid={`vault-key-row-${k}`}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded border border-[var(--zv-alias-border-subtle)] text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono truncate">{k}</span>
                    <span
                      data-testid={`vault-key-category-${k}`}
                      className="px-1.5 py-0.5 rounded text-[10px] border border-[var(--zv-alias-border-subtle)] text-[var(--zv-alias-text-muted)] shrink-0"
                    >
                      {t(category === 'tools' ? 'settings.panel.toolset.title' : 'settings.title')}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid={`vault-delete-${k}`}
                    onClick={() => void handleDelete(k)}
                    className="text-[var(--zv-alias-text-danger)] hover:underline cursor-pointer shrink-0 ml-2"
                  >
                    {t('vault.removeAria')}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </SettingsSection>

      <SettingsSection
        title={isPt ? 'Aprovações por Agente' : 'Per-Agent Vault Approvals'}
        description={
          isPt
            ? 'Controle se cada agente precisa pedir aprovação explícita antes de ler credenciais do cofre.'
            : 'Control whether each agent must ask for explicit approval before reading vault secrets.'
        }
      >
        <div data-testid="vault-agent-approvals" className="space-y-2 pt-1">
          {bots.length === 0 ? (
            <p className="text-xs text-[var(--zv-alias-text-muted)]">
              {isPt
                ? 'Nenhum agente instalado ainda. Crie ou instale agentes para definir permissões individuais de acesso ao cofre.'
                : 'No agents installed yet. Create or install agents to configure per-agent vault access policies.'}
            </p>
          ) : (
            bots.map((bot) => {
              const policy: VaultAgentPolicy = agentPolicies[bot.id] ?? 'ask';
              return (
                <div
                  key={bot.id}
                  data-testid={`vault-agent-policy-${bot.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]/45 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProceduralAvatar
                      name={bot.name}
                      shape={bot.avatarShape}
                      color={bot.avatarColor}
                      size={24}
                      motion="idle"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-zv-primary">{bot.name}</div>
                      {bot.role && (
                        <div className="truncate text-[10.5px] text-[var(--zv-alias-text-muted)]">
                          {bot.role}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-canvas/80 p-0.5 text-[11px] shrink-0">
                    {(
                      [
                        { id: 'ask', labelPt: 'Perguntar', labelEn: 'Ask first' },
                        { id: 'allow', labelPt: 'Permitido', labelEn: 'Allowed' },
                        { id: 'deny', labelPt: 'Bloqueado', labelEn: 'Denied' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSetAgentPolicy(bot.id, opt.id)}
                        className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                          policy === opt.id
                            ? opt.id === 'deny'
                              ? 'bg-zv-danger-soft text-zv-danger'
                              : opt.id === 'allow'
                              ? 'bg-zv-success-soft text-zv-success'
                              : 'bg-zv-primary text-zv-canvas'
                            : 'text-zv-muted hover:text-zv-primary'
                        }`}
                      >
                        {isPt ? opt.labelPt : opt.labelEn}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </SettingsSection>
    </div>
  );
};
