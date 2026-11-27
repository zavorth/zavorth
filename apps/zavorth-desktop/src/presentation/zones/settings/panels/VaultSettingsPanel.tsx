import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { SettingsSection, useTranslator, type MessageKey } from '@zavorth/ui';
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

export const VaultSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const kview = useStore(credentialSubViewStore);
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
    </div>
  );
};
