import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconArrowRight,
  IconCheck,
  IconLock,
  IconRefresh,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import type { OnboardingCopy } from '@/core/onboarding/onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingModelPickerPayload,
  OnboardingOperationalStep,
  UnifiedOnboardingCatalogPayload,
  UnifiedOnboardingProviderCatalogItem,
  UnifiedOnboardingProviderModelItem,
} from '@/core/onboarding/onboardingTypes';

function formatModalityLabel(
  modality: string,
  stepCopy: OnboardingCopy['steps']['provider'],
): string {
  const normalized = modality.trim().toLowerCase();
  if (normalized === 'text') return stepCopy.capText;
  if (normalized === 'image') return stepCopy.capImage;
  if (normalized === 'video') return stepCopy.capVideo;
  if (normalized === 'audio') return stepCopy.capAudio;
  if (normalized === 'pdf') return stepCopy.capPdf;
  return modality;
}

export interface ProviderStepProps {
  readonly providers: readonly UnifiedOnboardingProviderCatalogItem[];
  readonly snapshot: OnboardingJourneySnapshot | null;
  readonly modelPicker: OnboardingModelPickerPayload | null;
  readonly modelCatalog: UnifiedOnboardingCatalogPayload['modelCatalog'];
  readonly copy: OnboardingCopy;
  readonly mutating: boolean;
  readonly onSaveProviderDraft: (providerId: string, modelId: string | null) => Promise<unknown>;
  readonly onApplyStep?: (operation: OnboardingOperationalStep) => Promise<unknown>;
  readonly onSyncCatalog?: () => Promise<void>;
  readonly onDefer: () => Promise<unknown>;
  readonly onContinue: () => void;
}

export const ProviderStep: React.FC<ProviderStepProps> = ({
  providers,
  snapshot,
  modelPicker,
  modelCatalog,
  copy,
  mutating,
  onSaveProviderDraft,
  onApplyStep,
  onSyncCatalog,
  onDefer,
  onContinue,
}) => {
  const stepCopy = copy.steps.provider;
  const savedDraft = snapshot?.drafts.provider ?? null;
  const backendProvider = snapshot?.provider ?? null;
  const readinessStatus = backendProvider?.status ?? 'missing_auth';

  const selectableProviders = useMemo(
    () => providers.filter((p) => p.selectableInDraft !== false),
    [providers],
  );
  const extendedProviders = useMemo(
    () => providers.filter((p) => p.selectableInDraft === false),
    [providers],
  );

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [modalProviderSearch, setModalProviderSearch] = useState<string>('');
  const [modalModelSearch, setModalModelSearch] = useState<string>('');
  const [providerModalOpen, setProviderModalOpen] = useState<boolean>(false);
  const [modelModalOpen, setModelModalOpen] = useState<boolean>(false);
  const [hoveredModelId, setHoveredModelId] = useState<string | null>(null);
  const [modalHoveredModelId, setModalHoveredModelId] = useState<string | null>(null);
  const [previewExtendedProvider, setPreviewExtendedProvider] =
    useState<UnifiedOnboardingProviderCatalogItem | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [credential, setCredential] = useState<string>('');

  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    () => savedDraft?.providerId ?? selectableProviders[0]?.id ?? '',
  );
  const [selectedModelId, setSelectedModelId] = useState<string | null>(
    () => savedDraft?.modelId ?? null,
  );
  const hasUserEditedRef = useRef<boolean>(false);
  const editVersionRef = useRef<number>(0);
  const operationVersionRef = useRef<number>(0);
  const previousProviderIdRef = useRef<string>(selectedProviderId);

  useEffect(() => {
    if (snapshot?.revision === 0 && !savedDraft?.providerId) {
      hasUserEditedRef.current = false;
    }
    if (hasUserEditedRef.current) {
      return;
    }
    if (savedDraft?.providerId) {
      setSelectedProviderId(savedDraft.providerId);
      setSelectedModelId(savedDraft.modelId ?? null);
    } else if (selectableProviders.length > 0) {
      setSelectedProviderId((previous) => previous || selectableProviders[0].id);
    }
  }, [snapshot?.revision, savedDraft?.providerId, savedDraft?.modelId, selectableProviders]);

  useEffect(() => {
    if (previousProviderIdRef.current !== selectedProviderId) {
      previousProviderIdRef.current = selectedProviderId;
      operationVersionRef.current += 1;
      setCredential('');
    }
  }, [selectedProviderId]);

  useEffect(() => {
    if (!providerModalOpen && !modelModalOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProviderModalOpen(false);
        setModelModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [providerModalOpen, modelModalOpen]);

  const filteredProviders = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    if (!needle) {
      return selectableProviders;
    }
    return selectableProviders.filter(
      (provider) =>
        provider.id.toLowerCase().includes(needle) ||
        provider.name.toLowerCase().includes(needle) ||
        provider.protocol.toLowerCase().includes(needle) ||
        provider.models.some(
          (model) =>
            model.id.toLowerCase().includes(needle) ||
            model.name.toLowerCase().includes(needle),
        ),
    );
  }, [selectableProviders, searchQuery]);

  const modalFilteredSelectable = useMemo(() => {
    const needle = modalProviderSearch.trim().toLowerCase();
    if (!needle) {
      return selectableProviders;
    }
    return selectableProviders.filter(
      (p) =>
        p.id.toLowerCase().includes(needle) ||
        p.name.toLowerCase().includes(needle),
    );
  }, [selectableProviders, modalProviderSearch]);

  const modalFilteredExtended = useMemo(() => {
    const needle = modalProviderSearch.trim().toLowerCase();
    if (!needle) {
      return extendedProviders;
    }
    return extendedProviders.filter(
      (p) =>
        p.id.toLowerCase().includes(needle) ||
        p.name.toLowerCase().includes(needle),
    );
  }, [extendedProviders, modalProviderSearch]);

  const selectedProvider = useMemo(
    () => providers.find((item) => item.id === selectedProviderId) ?? null,
    [providers, selectedProviderId],
  );

  const visibleModels = useMemo(() => {
    if (!selectedProvider) {
      return [];
    }
    return selectedProvider.models.slice(0, 6);
  }, [selectedProvider]);

  const inspectedModel: UnifiedOnboardingProviderModelItem | null = useMemo(() => {
    if (!selectedProvider) {
      return null;
    }
    const targetId = hoveredModelId ?? selectedModelId;
    if (!targetId) {
      return null;
    }
    return selectedProvider.models.find((m) => m.id === targetId) ?? null;
  }, [selectedProvider, hoveredModelId, selectedModelId]);

  const modalInspectedModel: UnifiedOnboardingProviderModelItem | null = useMemo(() => {
    if (!selectedProvider) {
      return null;
    }
    const targetId = modalHoveredModelId ?? selectedModelId;
    if (!targetId) {
      return null;
    }
    return selectedProvider.models.find((m) => m.id === targetId) ?? null;
  }, [selectedProvider, modalHoveredModelId, selectedModelId]);

  const modalFilteredModels = useMemo(() => {
    if (!selectedProvider) {
      return [];
    }
    const needle = modalModelSearch.trim().toLowerCase();
    if (!needle) {
      return selectedProvider.models;
    }
    return selectedProvider.models.filter(
      (model) =>
        model.id.toLowerCase().includes(needle) ||
        model.name.toLowerCase().includes(needle),
    );
  }, [selectedProvider, modalModelSearch]);

  const handleSelectProvider = (provider: UnifiedOnboardingProviderCatalogItem) => {
    if (provider.selectableInDraft === false) {
      setPreviewExtendedProvider(provider);
      return;
    }
    editVersionRef.current += 1;
    hasUserEditedRef.current = true;
    operationVersionRef.current += 1;
    setCredential('');
    setSelectedProviderId(provider.id);
    setModalModelSearch('');
    setHoveredModelId(null);
    setPreviewExtendedProvider(null);
    const keepsModel =
      selectedModelId !== null && provider.models.some((m) => m.id === selectedModelId);
    if (!keepsModel) {
      setSelectedModelId(null);
    }
  };

  const handleSelectModel = (modelId: string | null) => {
    editVersionRef.current += 1;
    hasUserEditedRef.current = true;
    operationVersionRef.current += 1;
    setSelectedModelId(modelId);
  };

  const handleSyncCatalog = async () => {
    if (!onSyncCatalog || syncing || mutating) {
      return;
    }
    setSyncing(true);
    try {
      await onSyncCatalog();
    } finally {
      setSyncing(false);
    }
  };

  const hasUnsavedChanges = Boolean(
    selectedProvider &&
      selectedProvider.selectableInDraft !== false &&
      (savedDraft?.providerId !== selectedProvider.id ||
        (savedDraft?.modelId ?? null) !== selectedModelId),
  );
  const selectedProviderUsesStaticFallback =
    modelCatalog.dynamicAvailable &&
    Boolean(selectedProvider?.models.some((model) => model.source === 'static'));

  const handlePrimaryAction = async () => {
    if (!selectedProvider || selectedProvider.selectableInDraft === false || !onApplyStep) {
      return;
    }
    const submittedEditVersion = editVersionRef.current;
    const submittedOperationVersion = operationVersionRef.current;
    const submittedProviderId = selectedProvider.id;
    const submittedModelId = selectedModelId;
    const submittedCredential = credential;
    if (hasUnsavedChanges) {
      const res = await onSaveProviderDraft(submittedProviderId, submittedModelId);
      if (!res || editVersionRef.current !== submittedEditVersion) {
        return;
      }
      hasUserEditedRef.current = false;
    }
    if (operationVersionRef.current !== submittedOperationVersion) {
      return;
    }
    const result = await onApplyStep({
      step: 'provider',
      providerId: submittedProviderId,
      modelId: submittedModelId,
      ...(submittedCredential.trim() ? { credential: submittedCredential } : {}),
    });
    if (!result || operationVersionRef.current !== submittedOperationVersion) {
      return;
    }
    setCredential('');
    onContinue();
  };

  const pickerSuggestedModel =
    modelPicker?.picker &&
    typeof modelPicker.picker === 'object' &&
    modelPicker.picker !== null &&
    'selected' in modelPicker.picker &&
    typeof modelPicker.picker.selected === 'object' &&
    modelPicker.picker.selected !== null &&
    'modelId' in modelPicker.picker.selected &&
    typeof modelPicker.picker.selected.modelId === 'string'
      ? modelPicker.picker.selected.modelId
      : null;

  const hasDynamicModels = Boolean(
    selectedProvider?.models.some((model) => model.source === 'dynamic'),
  );

  return (
    <section aria-labelledby="desktop-onboarding-provider-heading" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 text-start">
          <h2
            id="desktop-onboarding-provider-heading"
            className="text-[18px] font-medium tracking-tight text-zv-primary"
          >
            {stepCopy.title}
          </h2>
          <p className="text-[13px] text-zv-muted">{stepCopy.description}</p>
        </div>

        {onSyncCatalog && (
          <button
            type="button"
            onClick={() => {
              void handleSyncCatalog();
            }}
            disabled={syncing || mutating}
            className="inline-flex items-center gap-1.5 rounded-xl zv-onboarding-card-option px-3 py-1.5 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            <IconRefresh
              size={13}
              className={syncing ? 'animate-spin' : ''}
              aria-hidden={true}
            />
            <span>{stepCopy.syncCatalogLabel}</span>
          </button>
        )}
      </div>

      {/* Quiet 1-line status summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-zv-muted">
        <span>
          {copy.providerReadiness[readinessStatus].label}
          {backendProvider?.activeProvider ? ` · ${backendProvider.activeProvider}` : ''}
        </span>
        {savedDraft && (
          <span className="text-[11.5px] text-zv-secondary">
            {copy.shell.intentOnlyBadge}: {savedDraft.providerId}
          </span>
        )}
      </div>

      {(modelCatalog.usingStaticFallback || selectedProviderUsesStaticFallback) && (
        <p
          role="status"
          className="rounded-lg border border-zv-line-warning bg-zv-warning-soft px-3 py-2 text-[11.5px] text-zv-warning"
        >
          {modelCatalog.usingStaticFallback
            ? stepCopy.dynamicCatalogFallbackNotice
            : stepCopy.partialDynamicCatalogFallbackNotice}
        </p>
      )}

      {/* 1. Provider: Clean Search + 2-Column Monochrome Grid */}
      <div className="space-y-2.5">
        <div className="relative">
          <IconSearch
            size={14}
            className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-zv-muted"
            aria-hidden={true}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={stepCopy.searchPlaceholder}
            aria-label={stepCopy.searchPlaceholder}
            className="w-full rounded-xl zv-onboarding-surface-subtle py-2 ps-9 pe-3 text-[13px] text-zv-primary placeholder:text-zv-muted"
          />
        </div>

        <div className="max-h-[220px] overflow-y-auto pe-1">
          {filteredProviders.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12.5px] text-zv-muted">
              {stepCopy.emptyProvidersNotice}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredProviders.map((provider) => {
                const isSelected = selectedProvider?.id === provider.id;
                const isSaved = savedDraft?.providerId === provider.id;
                const isProviderReady =
                  provider.runtimeStatus === 'ready' ||
                  (backendProvider?.activeProvider === provider.id && Boolean(backendProvider.ready));
                const isProviderConfigured =
                  Boolean(provider.configured) || provider.runtimeStatus === 'configured';

                return (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() => handleSelectProvider(provider)}
                    aria-pressed={isSelected}
                    className="w-full flex items-center justify-between gap-2 rounded-2xl zv-onboarding-card-option px-3.5 py-2.5 text-start zv-onboarding-transition cursor-pointer"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-[13px] font-medium text-zv-primary truncate">
                        {provider.name}
                      </span>
                      <span className="sr-only">{provider.id}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isProviderReady ? (
                        <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] font-medium text-zv-primary">
                          {stepCopy.providerReadyChip}
                        </span>
                      ) : isProviderConfigured ? (
                        <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-zv-secondary">
                          {stepCopy.providerConfiguredChip}
                        </span>
                      ) : isSaved ? (
                        <span className="text-[10.5px] text-zv-muted">
                          {copy.shell.mutationAppliedLabel}
                        </span>
                      ) : null}
                      {isSelected && (
                        <IconCheck size={14} className="text-zv-primary" aria-hidden={true} />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setModalProviderSearch('');
            setPreviewExtendedProvider(null);
            setProviderModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-surface-subtle px-3.5 py-1.5 text-[12px] font-medium text-zv-primary hover:bg-zv-hover focus-visible:outline-none focus-visible:ring-2 zv-onboarding-transition cursor-pointer"
        >
          {stepCopy.browseProvidersLabel} ({providers.length})
        </button>
      </div>

      {/* 2. Model: Airy Sub-section */}
      {selectedProvider && (
        <div className="zv-onboarding-bubble-enter zv-onboarding-section-top pt-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="font-medium text-zv-primary">
              {selectedProvider.name} — {stepCopy.modelSelectLabel}
            </span>
            {hasDynamicModels && (
              <span className="text-[11px] text-zv-muted">{stepCopy.dynamicSourceNote}</span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectModel(null)}
              aria-pressed={selectedModelId === null}
              className="rounded-full zv-onboarding-card-option px-3.5 py-1.5 text-[12px] text-zv-primary zv-onboarding-transition cursor-pointer"
            >
              {stepCopy.allowNullModelLabel}
            </button>
          </div>

          {selectedProvider.models.length === 0 ? (
            <p className="text-[12px] text-zv-muted">{stepCopy.noModelsNotice}</p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {visibleModels.map((model) => {
                  const isModelSelected = selectedModelId === model.id;
                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => handleSelectModel(model.id)}
                      onMouseEnter={() => setHoveredModelId(model.id)}
                      onMouseLeave={() => setHoveredModelId(null)}
                      onFocus={() => setHoveredModelId(model.id)}
                      onBlur={() => setHoveredModelId(null)}
                      aria-pressed={isModelSelected}
                      className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-card-option px-3 py-1.5 text-[12px] text-zv-primary zv-onboarding-transition cursor-pointer"
                    >
                      <span className="truncate font-medium">{model.name}</span>
                      <span className="sr-only">{model.id}</span>
                      {isModelSelected && (
                        <IconCheck size={12} className="text-zv-primary shrink-0" aria-hidden={true} />
                      )}
                    </button>
                  );
                })}
              </div>

              {inspectedModel ? (
                <div className="zv-onboarding-bubble-enter rounded-xl zv-onboarding-surface-subtle px-3.5 py-2.5 text-[11.5px] text-zv-secondary space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-zv-primary">{inspectedModel.name}</span>
                    {typeof (inspectedModel.maxInputTokens ?? inspectedModel.contextLength) === 'number' &&
                      (inspectedModel.maxInputTokens ?? inspectedModel.contextLength ?? 0) > 0 && (
                        <span className="text-zv-muted">
                          {stepCopy.modelSpecContextLabel}:{' '}
                          {Math.round(
                            (inspectedModel.maxInputTokens ?? inspectedModel.contextLength ?? 0) / 1000,
                          )}
                          k
                        </span>
                      )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zv-muted">
                    {inspectedModel.inputModalities && inspectedModel.inputModalities.length > 0 && (
                      <span>
                        {stepCopy.modelSpecInputLabel}:{' '}
                        {inspectedModel.inputModalities
                          .map((m) => formatModalityLabel(m, stepCopy))
                          .join(', ')}
                      </span>
                    )}
                    {inspectedModel.outputModalities && inspectedModel.outputModalities.length > 0 && (
                      <span>
                        {stepCopy.modelSpecOutputLabel}:{' '}
                        {inspectedModel.outputModalities
                          .map((m) => formatModalityLabel(m, stepCopy))
                          .join(', ')}
                      </span>
                    )}
                    {inspectedModel.parameterCount !== undefined && (
                      <span>
                        {stepCopy.modelSpecParamsLabel}: {String(inspectedModel.parameterCount)}
                      </span>
                    )}
                    {(inspectedModel.reasoning ||
                      inspectedModel.toolCall ||
                      inspectedModel.attachment) && (
                      <span>
                        {stepCopy.modelSpecSupportsLabel}:{' '}
                        {[
                          inspectedModel.reasoning ? stepCopy.capReasoning : null,
                          inspectedModel.toolCall ? stepCopy.capTools : null,
                          inspectedModel.attachment ? stepCopy.capFiles : null,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-zv-muted">{stepCopy.modelHoverHint}</p>
              )}

              {selectedProvider.models.length > 6 && (
                <button
                  type="button"
                  onClick={() => {
                    setModalModelSearch('');
                    setModalHoveredModelId(null);
                    setModelModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-surface-subtle px-3.5 py-1.5 text-[12px] font-medium text-zv-primary hover:bg-zv-hover focus-visible:outline-none focus-visible:ring-2 zv-onboarding-transition cursor-pointer"
                >
                  {stepCopy.browseModelsLabel} ({selectedProvider.models.length})
                </button>
              )}
            </div>
          )}

          {pickerSuggestedModel && (
            <p className="text-[11px] text-zv-muted">
              {stepCopy.modelPickerSelectedModelLabel}:{' '}
              <span className="font-mono text-zv-secondary">{pickerSuggestedModel}</span>
            </p>
          )}
        </div>
      )}

      {selectedProvider && (
        <div className="zv-onboarding-surface-subtle space-y-2 rounded-xl px-3.5 py-3">
          <div className="flex items-center gap-2 text-[11.5px] text-zv-muted">
            <IconLock
              size={13}
              className="shrink-0 text-zv-warning"
              aria-hidden={true}
            />
            <span id="desktop-onboarding-provider-credential-notice">
              {stepCopy.credentialBoundaryNotice}
            </span>
          </div>
          <label
            htmlFor="desktop-onboarding-provider-credential"
            className="block text-[12px] font-medium text-zv-primary"
          >
            {stepCopy.authTypeLabel}
          </label>
          <input
            id="desktop-onboarding-provider-credential"
            type="password"
            value={credential}
            autoComplete="new-password"
            disabled={mutating}
            aria-describedby="desktop-onboarding-provider-credential-notice"
            onChange={(event) => {
              operationVersionRef.current += 1;
              setCredential(event.target.value);
            }}
            className="w-full rounded-xl bg-zv-raised px-3 py-2 text-[13px] text-zv-primary focus:outline-none"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <button
          type="button"
          onClick={() => {
            void onDefer();
          }}
          disabled={mutating}
          className="rounded-xl px-3 py-2 text-[12px] text-zv-muted hover:bg-zv-hover hover:text-zv-primary disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          {copy.shell.deferStepButton}
        </button>

        <button
          type="button"
          onClick={() => {
            void handlePrimaryAction();
          }}
          disabled={
            mutating ||
            !selectedProvider ||
            selectedProvider.selectableInDraft === false
          }
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          <span>
            {hasUnsavedChanges
              ? copy.shell.saveAndContinueButton
              : copy.shell.continueButton}
          </span>
          <IconArrowRight
            size={14}
            className={copy.isRtl ? 'rotate-180' : ''}
            aria-hidden={true}
          />
        </button>
      </div>

      {/* Full Providers Pop-up Modal */}
      {providerModalOpen &&
        (() => {
          const modalNode = (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={stepCopy.browseProvidersLabel}
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setProviderModalOpen(false);
                }
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-zv-scrim p-4 backdrop-blur-xs"
            >
              <div className="zv-onboarding-modal-in w-full max-w-lg rounded-2xl bg-zv-overlay zv-onboarding-surface p-5 shadow-zv-xl space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-medium text-zv-primary">
                    {stepCopy.browseProvidersLabel} ({providers.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setProviderModalOpen(false)}
                    aria-label={copy.shell.dismissLabel}
                    className="rounded-lg p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                  >
                    <IconX size={16} aria-hidden={true} />
                  </button>
                </div>

                <div className="relative">
                  <IconSearch
                    size={14}
                    className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-zv-muted"
                    aria-hidden={true}
                  />
                  <input
                    type="search"
                    value={modalProviderSearch}
                    onChange={(event) => setModalProviderSearch(event.target.value)}
                    placeholder={stepCopy.searchPlaceholder}
                    aria-label={stepCopy.searchPlaceholder}
                    className="w-full rounded-xl zv-onboarding-surface-subtle py-2 ps-9 pe-3 text-[13px] text-zv-primary placeholder:text-zv-muted"
                  />
                </div>

                {previewExtendedProvider && (
                  <div className="rounded-xl zv-onboarding-surface-subtle p-3 space-y-1.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-zv-primary">
                        {previewExtendedProvider.name}
                      </span>
                      <span className="rounded-full zv-onboarding-surface px-2 py-0.5 text-[10.5px] text-zv-secondary">
                        {stepCopy.extendedCatalogBadge}
                      </span>
                    </div>
                    <p className="text-zv-muted">{stepCopy.extendedProviderNotice}</p>
                    {previewExtendedProvider.models.length > 0 && (
                      <p className="text-[11px] text-zv-secondary">
                        {previewExtendedProvider.models
                          .slice(0, 5)
                          .map((m) => m.name)
                          .join(', ')}
                        {previewExtendedProvider.models.length > 5
                          ? ` (+${previewExtendedProvider.models.length - 5})`
                          : ''}
                      </p>
                    )}
                  </div>
                )}

                <div className="max-h-[320px] overflow-y-auto space-y-4 pe-1">
                  {modalFilteredSelectable.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11.5px] font-medium text-zv-muted">
                        {stepCopy.guideSupportedGroupLabel} ({modalFilteredSelectable.length})
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {modalFilteredSelectable.map((provider) => {
                          const isSelected = selectedProvider?.id === provider.id;
                          return (
                            <button
                              key={provider.id}
                              type="button"
                              onClick={() => {
                                handleSelectProvider(provider);
                                setProviderModalOpen(false);
                              }}
                              aria-pressed={isSelected}
                              className="flex items-center justify-between gap-2 rounded-xl zv-onboarding-card-option px-3 py-2 text-start text-[12.5px] text-zv-primary zv-onboarding-transition cursor-pointer"
                            >
                              <span className="truncate font-medium">{provider.name}</span>
                              {isSelected && (
                                <IconCheck size={13} className="shrink-0 text-zv-primary" aria-hidden={true} />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {modalFilteredExtended.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11.5px] font-medium text-zv-muted">
                        {stepCopy.extendedGroupLabel} ({modalFilteredExtended.length})
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {modalFilteredExtended.map((provider) => (
                          <button
                            key={provider.id}
                            type="button"
                            onClick={() => setPreviewExtendedProvider(provider)}
                            className="flex items-center justify-between gap-2 rounded-xl zv-onboarding-surface-subtle px-3 py-2 text-start text-[12.5px] text-zv-secondary hover:text-zv-primary zv-onboarding-transition cursor-pointer"
                          >
                            <span className="truncate">{provider.name}</span>
                            <span className="shrink-0 text-[10.5px] text-zv-muted">
                              {provider.models.length}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
          return typeof document !== 'undefined' && document.body
            ? createPortal(modalNode, document.body)
            : modalNode;
        })()}

      {/* Full Models Pop-up Modal with Side Hover Spec Card */}
      {modelModalOpen &&
        selectedProvider &&
        (() => {
          const modalNode = (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={stepCopy.browseModelsLabel}
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setModelModalOpen(false);
                }
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-zv-scrim p-4 backdrop-blur-xs"
            >
              <div className="zv-onboarding-modal-in w-full max-w-2xl rounded-2xl bg-zv-overlay zv-onboarding-surface p-5 shadow-zv-xl space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-medium text-zv-primary">
                    {selectedProvider.name} — {stepCopy.browseModelsLabel} ({selectedProvider.models.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setModelModalOpen(false)}
                    aria-label={copy.shell.dismissLabel}
                    className="rounded-lg p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                  >
                    <IconX size={16} aria-hidden={true} />
                  </button>
                </div>

                <div className="relative">
                  <IconSearch
                    size={14}
                    className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-zv-muted"
                    aria-hidden={true}
                  />
                  <input
                    type="search"
                    value={modalModelSearch}
                    onChange={(event) => setModalModelSearch(event.target.value)}
                    placeholder={stepCopy.modelSearchPlaceholder}
                    aria-label={stepCopy.modelSearchPlaceholder}
                    className="w-full rounded-xl zv-onboarding-surface-subtle py-2 ps-9 pe-3 text-[13px] text-zv-primary placeholder:text-zv-muted"
                  />
                </div>

                <div className="flex flex-col md:flex-row gap-3">
                  <div className="flex-1 max-h-[320px] overflow-y-auto space-y-1.5 pe-1">
                    {modalFilteredModels.length === 0 ? (
                      <p className="py-6 text-center text-[12.5px] text-zv-muted">
                        {stepCopy.emptyModelsFilterNotice}
                      </p>
                    ) : (
                      modalFilteredModels.map((model) => {
                        const isModelSelected = selectedModelId === model.id;
                        return (
                          <button
                            key={model.id}
                            type="button"
                            onClick={() => {
                              handleSelectModel(model.id);
                              setModelModalOpen(false);
                            }}
                            onMouseEnter={() => setModalHoveredModelId(model.id)}
                            onMouseLeave={() => setModalHoveredModelId(null)}
                            onFocus={() => setModalHoveredModelId(model.id)}
                            onBlur={() => setModalHoveredModelId(null)}
                            aria-pressed={isModelSelected}
                            className="w-full flex items-center justify-between gap-2 rounded-xl zv-onboarding-card-option px-3.5 py-2.5 text-start text-[12.5px] text-zv-primary zv-onboarding-transition cursor-pointer"
                          >
                            <span className="truncate font-medium">{model.name}</span>
                            {isModelSelected && (
                              <IconCheck size={13} className="shrink-0 text-zv-primary" aria-hidden={true} />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Compact Side Hover Spec Card */}
                  <aside className="w-full md:w-64 shrink-0 rounded-2xl zv-onboarding-surface-subtle p-3.5 space-y-2.5 text-start">
                    {modalInspectedModel ? (
                      <div key={modalInspectedModel.id} className="zv-onboarding-bubble-enter space-y-2">
                        <div className="text-[13px] font-medium text-zv-primary leading-snug">
                          {modalInspectedModel.name}
                        </div>

                        <dl className="space-y-1 text-[11.5px]">
                          {typeof modalInspectedModel.contextLength === 'number' &&
                            modalInspectedModel.contextLength > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <dt className="text-zv-muted">{stepCopy.modelSpecContextLabel}</dt>
                                <dd className="font-mono text-zv-primary">
                                  {modalInspectedModel.contextLength.toLocaleString()}
                                </dd>
                              </div>
                            )}
                          {typeof modalInspectedModel.maxInputTokens === 'number' &&
                            modalInspectedModel.maxInputTokens > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <dt className="text-zv-muted">{stepCopy.modelSpecInputLabel}</dt>
                                <dd className="font-mono text-zv-primary">
                                  {modalInspectedModel.maxInputTokens.toLocaleString()}
                                </dd>
                              </div>
                            )}
                          {typeof modalInspectedModel.maxOutputTokens === 'number' &&
                            modalInspectedModel.maxOutputTokens > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <dt className="text-zv-muted">{stepCopy.modelSpecOutputLabel}</dt>
                                <dd className="font-mono text-zv-primary">
                                  {modalInspectedModel.maxOutputTokens.toLocaleString()}
                                </dd>
                              </div>
                            )}
                          {modalInspectedModel.parameterCount !== undefined &&
                            String(modalInspectedModel.parameterCount).trim().length > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <dt className="text-zv-muted">{stepCopy.modelSpecParamsLabel}</dt>
                                <dd className="font-mono text-zv-primary">
                                  {String(modalInspectedModel.parameterCount)}
                                </dd>
                              </div>
                            )}
                        </dl>

                        {(() => {
                          const supportChips = Array.from(
                            new Set(
                              [
                                ...(modalInspectedModel.inputModalities ?? []).map((m) =>
                                  formatModalityLabel(m, stepCopy),
                                ),
                                ...(modalInspectedModel.outputModalities ?? []).map((m) =>
                                  formatModalityLabel(m, stepCopy),
                                ),
                                modalInspectedModel.toolCall ? stepCopy.capTools : null,
                                modalInspectedModel.reasoning ? stepCopy.capReasoning : null,
                                modalInspectedModel.attachment ? stepCopy.capFiles : null,
                              ].filter((item): item is string => Boolean(item)),
                            ),
                          );
                          if (supportChips.length === 0) {
                            return null;
                          }
                          return (
                            <div className="space-y-1 pt-1 zv-onboarding-section-top">
                              <div className="text-[11px] font-medium text-zv-muted">
                                {stepCopy.modelSpecSupportsLabel}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {supportChips.map((chip) => (
                                  <span
                                    key={chip}
                                    className="rounded-full zv-onboarding-surface px-2 py-0.5 text-[10.5px] text-zv-secondary"
                                  >
                                    {chip}
                                  </span>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <p className="text-[11.5px] text-zv-muted leading-relaxed">
                        {stepCopy.modelHoverHint}
                      </p>
                    )}
                  </aside>
                </div>
              </div>
            </div>
          );
          return typeof document !== 'undefined' && document.body
            ? createPortal(modalNode, document.body)
            : modalNode;
        })()}
    </section>
  );
};
