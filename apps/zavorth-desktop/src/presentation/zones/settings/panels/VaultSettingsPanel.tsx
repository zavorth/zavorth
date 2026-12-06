import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconKey,
  IconLock,
  IconLockOff,
  IconPlus,
  IconShieldCheck,
  IconTrash,
} from '@tabler/icons-react';
import { ProceduralAvatar, useLocale, useTranslator, type MessageKey } from '@zavorth/ui';
import { botsStore, legacyBotsStore } from '@/core/session/SessionBus';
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
  const gatewayOrActiveBots = useStore(botsStore);
  const localBots = useStore(legacyBotsStore);
  const bots = useMemo(() => {
    const seen = new Set<string>();
    const merged = [...gatewayOrActiveBots, ...localBots].filter((b) => {
      if (seen.has(b.id)) return false;
      seen.add(b.id);
      return true;
    });
    return merged;
  }, [gatewayOrActiveBots, localBots]);
  const [agentPolicies, setAgentPolicies] = useState<Readonly<Record<string, VaultAgentPolicy>>>(() =>
    loadAgentVaultPolicies(),
  );
  const [capability, setCapability] = useState<VaultCapability>({ available: false, backend: 'unavailable' });
  const [keys, setKeys] = useState<readonly string[]>([]);
  const [secretKey, setSecretKey] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
  const [statusKey, setStatusKey] = useState<MessageKey | null>(null);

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
    <div data-testid="settings-panel-vault" className="flex flex-col gap-6 text-zv-primary">
      {/* Header + Quiet Status Pill */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="m-0 text-[15px] font-semibold tracking-tight text-zv-primary">
            {t('vault.title')}
          </h3>
          <p className="m-0 mt-0.5 text-[12px] leading-relaxed text-zv-muted">
            {t('vault.description')}
          </p>
        </div>

        <div
          data-testid="vault-capability-badge"
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium shrink-0 ${
            capability.available
              ? 'border-zv-success/30 bg-zv-success-soft/50 text-zv-success'
              : 'border-zv-line/70 bg-zv-surface/70 text-zv-muted'
          }`}
        >
          {capability.available ? <IconLock size={12} /> : <IconLockOff size={12} />}
          <span className="font-mono text-[10.5px]">{capability.backend}</span>
          <span className="opacity-60">·</span>
          <span>
            {capability.available ? t('vault.encrypted') : t('statusbar.state.unavailable')}
          </span>
        </div>
      </div>

      {/* Feedback Banners */}
      {errorKey && (
        <div
          data-testid="vault-error-banner"
          className="flex items-center justify-between rounded-xl border border-zv-danger/35 bg-zv-danger-soft/50 px-3.5 py-2.5 text-xs text-zv-danger"
        >
          <span>{t(errorKey)}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="ml-3 font-medium underline cursor-pointer"
          >
            {t('action.retry')}
          </button>
        </div>
      )}

      {statusKey && (
        <div
          data-testid="vault-status-banner"
          className="rounded-xl border border-zv-success/35 bg-zv-success-soft/50 px-3.5 py-2.5 text-xs text-zv-success"
        >
          {t(statusKey)}
        </div>
      )}

      {/* Add Credential Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-zv-line/70 bg-zv-surface/45 p-4 flex flex-col gap-3.5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-zv-secondary">
              {isPt ? 'Nome da chave' : 'Secret key'}
            </span>
            <input
              type="text"
              data-testid="vault-key-input"
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              placeholder={t('vault.keyPlaceholder')}
              disabled={!capability.available}
              className="h-9 w-full rounded-xl border border-zv-line/75 bg-zv-canvas px-3 font-mono text-xs text-zv-primary placeholder-zv-muted/70 outline-none focus:border-zv-primary transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-zv-secondary">
              {isPt ? 'Valor secreto' : 'Secret value'}
            </span>
            <input
              type="password"
              data-testid="vault-value-input"
              value={secretValue}
              onChange={(e) => setSecretValue(e.target.value)}
              placeholder={t('vault.valuePlaceholder')}
              disabled={!capability.available}
              className="h-9 w-full rounded-xl border border-zv-line/75 bg-zv-canvas px-3 text-xs text-zv-primary placeholder-zv-muted/70 outline-none focus:border-zv-primary transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-zv-muted">
            {capability.available
              ? isPt
                ? 'Criptografado nativamente pelo cofre do sistema operacional.'
                : 'Encrypted natively by your operating system keychain.'
              : t('vault.unavailableNotice')}
          </span>

          <button
            type="submit"
            disabled={!capability.available}
            data-testid="vault-save-btn"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-zv-primary px-4 text-[11.5px] font-medium text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            <IconPlus size={12.5} />
            <span>{t('vault.saveSecret')}</span>
          </button>
        </div>
      </form>

      {/* Stored Credentials List */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12.5px] font-semibold text-zv-primary">
            {isPt ? 'Credenciais armazenadas' : 'Stored credentials'}
          </span>

          <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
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
                className={`rounded-md px-2.5 py-1 font-medium transition-all cursor-pointer ${
                  kview === item.id
                    ? 'bg-zv-canvas text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t(item.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {visibleKeys.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-zv-line/70 bg-zv-surface/25 px-4 py-5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zv-surface text-zv-muted shrink-0">
              <IconKey size={15} />
            </div>
            <p className="m-0 text-xs text-zv-muted">{t('vault.empty')}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {visibleKeys.map((k) => {
              const category = classifyVaultKey(k);
              return (
                <div
                  key={k}
                  data-testid={`vault-key-row-${k}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-zv-line/65 bg-zv-surface/40 px-3.5 py-2.5 text-xs transition-colors hover:bg-zv-surface/75"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconKey size={13} className="text-zv-muted shrink-0" />
                    <span className="font-mono text-[12px] text-zv-primary truncate">{k}</span>
                    <span
                      data-testid={`vault-key-category-${k}`}
                      className="rounded-full bg-zv-sunken px-2 py-0.5 text-[10px] font-medium text-zv-secondary shrink-0"
                    >
                      {t(category === 'tools' ? 'settings.panel.toolset.title' : 'settings.title')}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid={`vault-delete-${k}`}
                    onClick={() => void handleDelete(k)}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-zv-muted hover:bg-zv-danger-soft/50 hover:text-zv-danger transition-colors cursor-pointer shrink-0"
                    aria-label={t('vault.removeAria')}
                  >
                    <IconTrash size={12.5} />
                    <span>{t('vault.removeAria')}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Per-Agent Vault Approvals */}
      <div className="border-t border-zv-line/55 pt-5 flex flex-col gap-3">
        <div>
          <h4 className="m-0 text-[13.5px] font-semibold tracking-tight text-zv-primary">
            {isPt ? 'Aprovações por Agente' : 'Per-Agent Vault Approvals'}
          </h4>
          <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
            {isPt
              ? 'Defina se cada agente precisa da sua aprovação explícita antes de ler segredos do cofre.'
              : 'Choose whether each agent must request explicit approval before reading secrets from the vault.'}
          </p>
        </div>

        <div data-testid="vault-agent-approvals" className="flex flex-col gap-2">
          {bots.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-dashed border-zv-line/70 bg-zv-surface/25 px-4 py-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zv-surface text-zv-muted shrink-0">
                <IconShieldCheck size={15} />
              </div>
              <p className="m-0 text-xs text-zv-muted">
                {isPt
                  ? 'Nenhum agente instalado ainda. Instale ou crie agentes para definir políticas individuais.'
                  : 'No agents installed yet. Install or create agents to configure individual policies.'}
              </p>
            </div>
          ) : (
            bots.map((bot) => {
              const policy: VaultAgentPolicy = agentPolicies[bot.id] ?? 'ask';
              return (
                <div
                  key={bot.id}
                  data-testid={`vault-agent-policy-${bot.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-zv-line/65 bg-zv-surface/40 px-3.5 py-2.5 transition-colors hover:bg-zv-surface/75"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProceduralAvatar
                      name={bot.name}
                      shape={bot.avatarShape}
                      color={bot.avatarColor}
                      size={26}
                      motion="idle"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-medium text-zv-primary">
                        {bot.name}
                      </div>
                      {bot.role && (
                        <div className="truncate text-[11px] text-zv-muted">{bot.role}</div>
                      )}
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px] shrink-0">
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
                        className={`rounded-md px-2.5 py-1 font-medium transition-all cursor-pointer ${
                          policy === opt.id
                            ? opt.id === 'deny'
                              ? 'bg-zv-danger-soft text-zv-danger shadow-xs'
                              : opt.id === 'allow'
                              ? 'bg-zv-success-soft text-zv-success shadow-xs'
                              : 'bg-zv-canvas text-zv-primary shadow-xs'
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
      </div>
    </div>
  );
};
