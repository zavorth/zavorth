/**
 * Quick onboarding, step one: connect one AI.
 *
 * The backend already probes local runtimes and reports each provider's
 * readiness, so this step never guesses: a local card is "detected" only when
 * the catalog says the runtime answered. The credential stays in component
 * memory and is sent once with the apply action, exactly like the full step.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  IconArrowRight,
  IconCheck,
  IconCloud,
  IconCpu,
  IconLock,
} from '@tabler/icons-react';

import type { OnboardingCopy } from '@/core/onboarding/onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  UnifiedOnboardingProviderCatalogItem,
} from '@/core/onboarding/onboardingTypes';

const POPULAR_CLOUD_IDS = [
  'openai',
  'anthropic',
  'google',
  'gemini',
  'deepseek',
  'openrouter',
  'groq',
  'mistral',
];

function isLocalProvider(provider: UnifiedOnboardingProviderCatalogItem): boolean {
  return (
    provider.category === 'local' ||
    provider.id === 'ollama' ||
    provider.id.includes('lmstudio') ||
    provider.id.includes('lm-studio')
  );
}

function isDetected(provider: UnifiedOnboardingProviderCatalogItem): boolean {
  return (
    provider.runtimeStatus === 'ready' ||
    Boolean(provider.configured) ||
    Boolean(provider.detectedModel)
  );
}

export interface QuickConnectStepProps {
  readonly providers: readonly UnifiedOnboardingProviderCatalogItem[];
  readonly snapshot: OnboardingJourneySnapshot | null;
  readonly copy: OnboardingCopy;
  readonly mutating: boolean;
  readonly onStart: () => Promise<unknown>;
  readonly onConnect: (
    providerId: string,
    modelId: string | null,
    credential?: string,
  ) => Promise<unknown>;
  readonly onDefer: () => Promise<unknown>;
}

export const QuickConnectStep: React.FC<QuickConnectStepProps> = ({
  providers,
  snapshot,
  copy,
  mutating,
  onStart,
  onConnect,
  onDefer,
}) => {
  const stepCopy = copy.steps.provider;
  const journeyStarted = Boolean(snapshot?.startedAt);

  const selectableProviders = useMemo(
    () => providers.filter((provider) => provider.selectableInDraft !== false),
    [providers],
  );
  const localProviders = useMemo(
    () => selectableProviders.filter(isLocalProvider),
    [selectableProviders],
  );
  const cloudProviders = useMemo(() => {
    const clouds = selectableProviders.filter((provider) => !isLocalProvider(provider));
    return [...clouds].sort((left, right) => {
      const leftRank = POPULAR_CLOUD_IDS.indexOf(left.id);
      const rightRank = POPULAR_CLOUD_IDS.indexOf(right.id);
      const normalizedLeft = leftRank === -1 ? POPULAR_CLOUD_IDS.length : leftRank;
      const normalizedRight = rightRank === -1 ? POPULAR_CLOUD_IDS.length : rightRank;
      return normalizedLeft - normalizedRight;
    });
  }, [selectableProviders]);

  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [credential, setCredential] = useState<string>('');

  useEffect(() => {
    if (selectedProviderId) return;
    const savedProviderId = snapshot?.drafts.provider?.providerId;
    const fallback = localProviders.find(isDetected) ?? localProviders[0] ?? cloudProviders[0];
    const nextId = savedProviderId ?? fallback?.id ?? '';
    if (!nextId) return;
    setSelectedProviderId(nextId);
    const savedModelId = snapshot?.drafts.provider?.modelId ?? null;
    const provider = selectableProviders.find((item) => item.id === nextId);
    setSelectedModelId(savedModelId ?? provider?.detectedModel ?? provider?.models[0]?.id ?? null);
  }, [
    cloudProviders,
    localProviders,
    selectableProviders,
    selectedProviderId,
    snapshot?.drafts.provider?.modelId,
    snapshot?.drafts.provider?.providerId,
  ]);

  const selectedProvider =
    selectableProviders.find((provider) => provider.id === selectedProviderId) ?? null;

  const handleSelectProvider = (provider: UnifiedOnboardingProviderCatalogItem): void => {
    setSelectedProviderId(provider.id);
    setSelectedModelId(provider.detectedModel ?? provider.models[0]?.id ?? null);
    setCredential('');
  };

  const handleConnect = async (): Promise<void> => {
    if (!selectedProvider || mutating) return;
    await onConnect(
      selectedProvider.id,
      selectedModelId,
      credential.trim() ? credential : undefined,
    );
  };

  const requiresCredential =
    Boolean(selectedProvider) &&
    selectedProvider?.authType !== null &&
    selectedProvider?.authType !== undefined &&
    selectedProvider?.authType !== 'none' &&
    selectedProvider?.authType !== 'local' &&
    !isDetected(selectedProvider);

  return (
    <section aria-labelledby="desktop-onboarding-quick-connect-heading" className="space-y-5">
      <div className="space-y-1 text-start">
        <h2
          id="desktop-onboarding-quick-connect-heading"
          className="text-[18px] font-medium tracking-tight text-zv-primary"
        >
          {stepCopy.title}
        </h2>
        <p className="text-[13px] text-zv-muted">{stepCopy.description}</p>
      </div>

      {!journeyStarted ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl zv-onboarding-surface-subtle px-5 py-8 text-center">
          <p className="max-w-sm text-[13px] leading-relaxed text-zv-secondary">
            {copy.steps.installation.description}
          </p>
          <button
            type="button"
            disabled={mutating}
            onClick={() => void onStart()}
            className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            <span>{copy.steps.installation.startActionLabel}</span>
            <IconArrowRight
              size={14}
              className={copy.isRtl ? 'rotate-180' : ''}
              aria-hidden={true}
            />
          </button>
        </div>
      ) : (
        <>
          {localProviders.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-muted">
                <IconCpu size={13} aria-hidden={true} />
                <span>{stepCopy.categoryLabels.local}</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {localProviders.map((provider) => {
                  const selected = provider.id === selectedProviderId;
                  const detected = isDetected(provider);
                  return (
                    <button
                      key={provider.id}
                      type="button"
                      onClick={() => handleSelectProvider(provider)}
                      aria-pressed={selected}
                      className={[
                        'flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-start zv-onboarding-transition cursor-pointer',
                        selected
                          ? 'zv-onboarding-card-option'
                          : 'zv-onboarding-card-option',
                      ].join(' ')}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium text-zv-primary">
                          {provider.name}
                        </span>
                        <span className="block truncate text-[11px] text-zv-muted">
                          {detected ? stepCopy.providerReadyChip : stepCopy.categoryLabels.local}
                        </span>
                      </span>
                      {selected && (
                        <IconCheck
                          size={14}
                          className="shrink-0 text-zv-primary"
                          aria-hidden={true}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-muted">
              <IconCloud size={13} aria-hidden={true} />
              <span>{stepCopy.categoryLabels.cloud}</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {cloudProviders.slice(0, 6).map((provider) => {
                const selected = provider.id === selectedProviderId;
                return (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() => handleSelectProvider(provider)}
                    aria-pressed={selected}
                    className={[
                      'flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-start zv-onboarding-transition cursor-pointer',
                      selected
                        ? 'zv-onboarding-card-option'
                        : 'zv-onboarding-card-option',
                    ].join(' ')}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-zv-primary">
                        {provider.name}
                      </span>
                      <span className="block truncate text-[11px] text-zv-muted">
                        {provider.models[0]?.name ?? stepCopy.categoryLabels.cloud}
                      </span>
                    </span>
                    {selected && (
                      <IconCheck
                        size={14}
                        className="shrink-0 text-zv-primary"
                        aria-hidden={true}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {selectedProvider && selectedProvider.models.length > 0 && (
            <label className="block space-y-1.5">
              <span className="block text-[12px] font-medium text-zv-primary">
                {stepCopy.modelSelectLabel}
              </span>
              <select
                value={selectedModelId ?? ''}
                onChange={(event) => setSelectedModelId(event.target.value || null)}
                className="w-full rounded-xl zv-onboarding-surface-subtle px-3 py-2 text-[13px] text-zv-primary focus:outline-none"
              >
                {selectedProvider.models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {requiresCredential && (
            <div className="space-y-2 rounded-xl zv-onboarding-surface-subtle px-3.5 py-3">
              <div className="flex items-center gap-2 text-[11.5px] text-zv-muted">
                <IconLock size={13} className="shrink-0 text-zv-warning" aria-hidden={true} />
                <span>{stepCopy.credentialBoundaryNotice}</span>
              </div>
              <label className="block space-y-1.5">
                <span className="block text-[12px] font-medium text-zv-primary">
                  {stepCopy.authTypeLabel}
                </span>
                <input
                  type="password"
                  value={credential}
                  autoComplete="new-password"
                  disabled={mutating}
                  onChange={(event) => setCredential(event.target.value)}
                  className="w-full rounded-xl bg-zv-raised px-3 py-2 text-[13px] text-zv-primary focus:outline-none"
                />
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => void onDefer()}
              disabled={mutating}
              className="rounded-xl px-3 py-2 text-[12px] text-zv-muted hover:bg-zv-hover hover:text-zv-primary disabled:opacity-50 zv-onboarding-transition cursor-pointer"
            >
              {copy.shell.deferStepButton}
            </button>

            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={mutating || !selectedProvider || (requiresCredential && !credential.trim())}
              className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
            >
              <span>{copy.shell.continueButton}</span>
              <IconArrowRight
                size={14}
                className={copy.isRtl ? 'rotate-180' : ''}
                aria-hidden={true}
              />
            </button>
          </div>
        </>
      )}
    </section>
  );
};
