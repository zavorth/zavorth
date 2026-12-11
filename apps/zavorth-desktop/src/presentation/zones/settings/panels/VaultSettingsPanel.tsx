import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconKey,
  IconLock,
  IconLockOff,
  IconPlus,
  IconShieldCheck,
  IconTrash,
  IconWorld,
} from '@tabler/icons-react';
import { ProceduralAvatar, useTranslator, type MessageKey } from '@zavorth/ui';
import { botsStore, legacyBotsStore } from '@/core/session/SessionBus';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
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
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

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
const VAULT_ALLOWED_HOSTS_KEY = 'zavorth.vault.allowedHosts.v1';

function loadAllowedHosts(): readonly string[] {
  try {
    const raw = localStorage.getItem(VAULT_ALLOWED_HOSTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function normalizeAllowedHost(input: string): string | null {
  const clean = input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!clean || /\s/.test(clean)) return null;
  return clean;
}

export interface ParsedEnvPair {
  readonly key: string;
  readonly value: string;
}

/** Parses multi-line `.env` content into normalized key/value pairs. */
export function parseBulkEnvBlock(rawText: string): readonly ParsedEnvPair[] {
  const pairs: ParsedEnvPair[] = [];
  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) {
      line = line.slice(7).trim();
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    if (key && value) {
      pairs.push({ key: key.startsWith('env:') ? key : `env:${key}`, value });
    }
  }
  return pairs;
}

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
  const [allowedHosts, setAllowedHosts] = useState<readonly string[]>(loadAllowedHosts);
  const [hostDraft, setHostDraft] = useState('');
  const [bulkEnvDraft, setBulkEnvDraft] = useState('');
  const [bulkImportCount, setBulkImportCount] = useState<number | null>(null);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
  const [statusKey, setStatusKey] = useState<MessageKey | null>(null);

  const handleSetAgentPolicy = (botId: string, policy: VaultAgentPolicy) => {
    setAgentPolicies((prev) => {
      const next = { ...prev, [botId]: policy };
      try {
        localStorage.setItem(VAULT_AGENT_POLICY_KEY, JSON.stringify(next));
      } catch (error) { rendererLogger.debug('Ignore storage errors', error); }
      return next;
    });
    void fetchGatewayHttpJson('/api/vault/agent-policies', {
      method: 'PUT',
      body: JSON.stringify({ agentId: botId, policy }),
    });
  };

  const persistAllowedHosts = (next: readonly string[]) => {
    setAllowedHosts(next);
    try {
      localStorage.setItem(VAULT_ALLOWED_HOSTS_KEY, JSON.stringify(next));
    } catch (error) { rendererLogger.debug('Ignore storage write errors.', error); }
    void fetchGatewayHttpJson('/api/vault/allowed-hosts', {
      method: 'PUT',
      body: JSON.stringify({ hosts: next }),
    });
  };

  const handleAddAllowedHost = () => {
    const normalized = normalizeAllowedHost(hostDraft);
    if (!normalized) return;
    if (!allowedHosts.includes(normalized)) {
      persistAllowedHosts([...allowedHosts, normalized]);
    }
    setHostDraft('');
  };

  const handleRemoveAllowedHost = (host: string) => {
    persistAllowedHosts(allowedHosts.filter((item) => item !== host));
  };

  const handleBulkEnvImport = async (): Promise<void> => {
    const pairs = parseBulkEnvBlock(bulkEnvDraft);
    if (pairs.length === 0 || bulkImporting) return;
    setBulkImporting(true);
    setBulkImportCount(null);
    let saved = 0;
    try {
      for (const pair of pairs) {
        const res = await setVaultSecret(pair.key, pair.value);
        if (res.ok) saved += 1;
      }
      setBulkImportCount(saved);
      if (saved > 0) {
        setBulkEnvDraft('');
        await refresh();
      }
    } finally {
      setBulkImporting(false);
    }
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
        rendererLogger.error('[VaultSettingsPanel] Failed to list vault keys:', list.error);
        setErrorKey('statusbar.state.unavailable');
      }
    } else {
      setKeys([]);
    }
  };

  useEffect(() => {
    void refresh();
    let cancelled = false;
    void fetchGatewayHttpJson<{ readonly policies?: Readonly<Record<string, VaultAgentPolicy>> }>(
      '/api/vault/agent-policies',
    ).then((res) => {
      if (cancelled || !res.ok || !res.data?.policies) return;
      setAgentPolicies((prev) => {
        const merged = { ...prev, ...res.data?.policies };
        try {
          localStorage.setItem(VAULT_AGENT_POLICY_KEY, JSON.stringify(merged));
        } catch (error) { rendererLogger.debug('Ignore storage errors', error); }
        return merged;
      });
    });
    return () => {
      cancelled = true;
    };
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
      rendererLogger.error('[VaultSettingsPanel] Failed to save vault secret:', res.error);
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
      rendererLogger.error('[VaultSettingsPanel] Failed to delete vault secret:', res.error);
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
              {t('vault.secretKeyLabel')}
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
              {t('vault.secretValueLabel')}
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
            {capability.available ? t('vault.encryptedHint') : t('vault.unavailableNotice')}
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
            {t('vault.storedTitle')}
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
            {t('vault.agentApprovals.title')}
          </h4>
          <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
            {t('vault.agentApprovals.description')}
          </p>
        </div>

        <div data-testid="vault-agent-approvals" className="flex flex-col gap-2">
          {bots.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-dashed border-zv-line/70 bg-zv-surface/25 px-4 py-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zv-surface text-zv-muted shrink-0">
                <IconShieldCheck size={15} />
              </div>
              <p className="m-0 text-xs text-zv-muted">
                {t('vault.agentApprovals.empty')}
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
                        { id: 'ask', labelKey: 'vault.agentPolicy.ask' },
                        { id: 'allow', labelKey: 'vault.agentPolicy.allow' },
                        { id: 'deny', labelKey: 'vault.agentPolicy.deny' },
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
                        {t(opt.labelKey)}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Allowed Network Hosts (Unified under Vault) */}
      <div className="border-t border-zv-line/55 pt-5 flex flex-col gap-3">
        <div>
          <h4 className="m-0 text-[13.5px] font-semibold tracking-tight text-zv-primary">
            {t('vault.hosts.title')}
          </h4>
          <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
            {t('vault.hosts.description')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            data-testid="vault-allowed-host-input"
            value={hostDraft}
            onChange={(e) => setHostDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddAllowedHost();
              }
            }}
            placeholder={t('vault.hosts.placeholder')}
            className="h-9 flex-1 rounded-xl border border-zv-line bg-zv-canvas px-3 font-mono text-xs text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent transition-colors"
          />
          <button
            type="button"
            data-testid="vault-allowed-host-add"
            disabled={!hostDraft.trim()}
            onClick={handleAddAllowedHost}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
          >
            <IconPlus size={14} stroke={2} />
            <span>{t('action.add')}</span>
          </button>
        </div>

        <div data-testid="vault-allowed-hosts-list" className="flex flex-col gap-1.5">
          {allowedHosts.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-dashed border-zv-line/70 bg-zv-surface/25 px-4 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zv-surface text-zv-muted shrink-0">
                <IconWorld size={15} />
              </div>
              <p className="m-0 text-xs text-zv-muted">{t('vault.hosts.empty')}</p>
            </div>
          ) : (
            allowedHosts.map((host) => (
              <div
                key={host}
                data-testid={`vault-allowed-host-row-${host}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/65 bg-zv-surface/40 px-3.5 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <IconWorld size={14} className="shrink-0 text-zv-muted" />
                  <span className="truncate font-mono text-xs text-zv-primary">{host}</span>
                </div>
                <button
                  type="button"
                  data-testid={`vault-allowed-host-remove-${host}`}
                  onClick={() => handleRemoveAllowedHost(host)}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-2 text-[11px] font-medium text-zv-danger hover:bg-zv-danger-soft transition-colors cursor-pointer"
                >
                  <IconTrash size={12} />
                  <span>{t('vault.removeAria')}</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Bulk .env Importer */}
      <div
        className="rounded-2xl border border-zv-line/65 bg-zv-surface/35 p-4 space-y-2.5"
        data-testid="vault-bulk-env-section"
      >
        <div>
          <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
            Bulk .env Import
          </h4>
          <p className="m-0 text-xs text-zv-muted mt-0.5">
            Paste multiple KEY=VALUE lines to store them as encrypted env: secrets in one step.
          </p>
        </div>
        <textarea
          rows={3}
          value={bulkEnvDraft}
          onChange={(e) => setBulkEnvDraft(e.target.value)}
          placeholder={'OPENAI_API_KEY=sk-...\nANTHROPIC_API_KEY=sk-ant-...'}
          data-testid="vault-bulk-env-textarea"
          className="w-full rounded-xl border border-zv-line bg-zv-canvas px-3 py-2 font-mono text-xs text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent resize-y"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-zv-muted">
            {bulkImportCount !== null
              ? `Imported ${bulkImportCount} secret(s) into vault.`
              : `${parseBulkEnvBlock(bulkEnvDraft).length} pair(s) detected`}
          </span>
          <button
            type="button"
            disabled={bulkImporting || parseBulkEnvBlock(bulkEnvDraft).length === 0}
            onClick={() => void handleBulkEnvImport()}
            data-testid="vault-bulk-env-submit"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-45 cursor-pointer"
          >
            <IconPlus size={13} />
            <span>{bulkImporting ? 'Importing…' : 'Import .env'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
