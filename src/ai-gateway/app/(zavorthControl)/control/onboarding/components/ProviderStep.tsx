'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Lock,
  RefreshCw,
  Search,
  Timer,
  X,
} from '@/shared/lib/icons';
import type { ResolvedOnboardingCopy } from '../onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingOperationalStep,
  UnifiedOnboardingCatalogPayload,
  UnifiedOnboardingProviderCatalogItem,
  UnifiedOnboardingProviderModelItem,
} from '../onboardingTypes';

function formatModalityLabel(
  modality: string,
  stepCopy: ResolvedOnboardingCopy['steps']['provider'],
): string {
  const normalized = modality.trim().toLowerCase();
  if (normalized === 'text') return stepCopy.capText;
  if (normalized === 'image') return stepCopy.capImage;
  if (normalized === 'video') return stepCopy.capVideo;
  if (normalized === 'audio') return stepCopy.capAudio;
  if (normalized === 'pdf') return stepCopy.capPdf;
  return modality;
}
import { StatusBadge } from './StatusBadge';

type OnboardingJourneyStep = OnboardingJourneySnapshot['steps'][number];

interface ModelPickerSummary {
  routeCount: number;
  selectedModel: string | null;
}

export interface ProviderStepProps {
  providers: UnifiedOnboardingProviderCatalogItem[];
  snapshot: OnboardingJourneySnapshot | null;
  step: OnboardingJourneyStep | undefined;
  modelPicker: Record<string, unknown> | null;
  modelCatalog: UnifiedOnboardingCatalogPayload['modelCatalog'];
  copy: ResolvedOnboardingCopy;
  mutating: boolean;
  onSaveProviderDraft: (providerId: string, modelId: string | null) => Promise<unknown>;
  onApplyStep?: (operation: OnboardingOperationalStep) => Promise<unknown>;
  onSyncCatalog?: () => Promise<void>;
  onDefer: () => Promise<unknown>;
  onContinue: () => void;
}

function readModelPickerSummary(
  modelPicker: Record<string, unknown> | null,
): ModelPickerSummary {
  const emptySummary: ModelPickerSummary = { routeCount: 0, selectedModel: null };
  if (!modelPicker || typeof modelPicker !== 'object') {
    return emptySummary;
  }
  const picker = modelPicker.picker;
  if (!picker || typeof picker !== 'object' || Array.isArray(picker)) {
    return emptySummary;
  }

  const pickerRecord = picker as Record<string, unknown>;
  const routes = pickerRecord.routes;
  const routeList = routes && typeof routes === 'object' && !Array.isArray(routes)
    ? (routes as Record<string, unknown>).routes
    : null;
  const selected = pickerRecord.selected;
  const selectedRecord = selected && typeof selected === 'object' && !Array.isArray(selected)
    ? selected as Record<string, unknown>
    : null;
  const selectedModel = selectedRecord?.modelName ?? selectedRecord?.modelId ?? null;

  return {
    routeCount: Array.isArray(routeList) ? routeList.length : 0,
    selectedModel: typeof selectedModel === 'string' && selectedModel.trim()
      ? selectedModel
      : null,
  };
}

export function ProviderStep({
  providers,
  snapshot,
  step,
  modelPicker,
  modelCatalog,
  copy,
  mutating,
  onSaveProviderDraft,
  onApplyStep,
  onSyncCatalog,
  onDefer,
  onContinue,
}: ProviderStepProps) {
  const stepCopy = copy.steps.provider;
  const savedDraft = snapshot?.drafts.provider ?? null;
  const backendProvider = snapshot?.provider ?? null;
  const readinessStatus = backendProvider?.status ?? 'missing_auth';
  const isReady = Boolean(backendProvider?.ready);

  const selectableProviders = useMemo(
    () => providers.filter((p) => p.selectableInDraft !== false),
    [providers],
  );
  const extendedProviders = useMemo(
    () => providers.filter((p) => p.selectableInDraft === false),
    [providers],
  );

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [modelSearch, setModelSearch] = useState<string>('');
  const [showAllModels, setShowAllModels] = useState<boolean>(false);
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
    () => savedDraft?.providerId ?? '',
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
    if (
      hasUserEditedRef.current &&
      savedDraft?.providerId === selectedProviderId &&
      (savedDraft.modelId ?? null) === selectedModelId
    ) {
      hasUserEditedRef.current = false;
    }
    if (hasUserEditedRef.current) {
      return;
    }
    if (savedDraft?.providerId) {
      setSelectedProviderId(savedDraft.providerId);
      setSelectedModelId(savedDraft.modelId ?? null);
    } else {
      setSelectedProviderId('');
      setSelectedModelId(null);
    }
  }, [
    snapshot?.revision,
    savedDraft?.providerId,
    savedDraft?.modelId,
    providers,
    selectedProviderId,
    selectedModelId,
  ]);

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
  const hasUnsavedChanges = hasUserEditedRef.current && (
    !savedDraft ||
    savedDraft.providerId !== selectedProviderId ||
    (savedDraft.modelId ?? null) !== selectedModelId
  );
  const selectedProviderUsesStaticFallback = modelCatalog.dynamicAvailable &&
    Boolean(selectedProvider?.models.some((model) => model.source === 'static'));

  const filteredModels = useMemo(() => {
    if (!selectedProvider) {
      return [];
    }
    const needle = modelSearch.trim().toLowerCase();
    if (!needle) {
      return selectedProvider.models;
    }
    return selectedProvider.models.filter(
      (model) =>
        model.id.toLowerCase().includes(needle) ||
        model.name.toLowerCase().includes(needle),
    );
  }, [selectedProvider, modelSearch]);

  const handleSelectProvider = (provider: UnifiedOnboardingProviderCatalogItem) => {
    if (provider.selectableInDraft === false) {
      setPreviewExtendedProvider(provider);
      return;
    }
    editVersionRef.current += 1;
    operationVersionRef.current += 1;
    hasUserEditedRef.current = true;
    setCredential('');
    setSelectedProviderId(provider.id);
    setModelSearch('');
    setShowAllModels(false);
    setPreviewExtendedProvider(null);
    const preservesExistingModel =
      selectedModelId !== null &&
      provider.models.some((model) => model.id === selectedModelId);
    if (!preservesExistingModel) {
      setSelectedModelId(null);
    }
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

  const visibleModels = useMemo(() => {
    if (modelSearch.trim().length > 0 || showAllModels) {
      return filteredModels;
    }
    return filteredModels.slice(0, 6);
  }, [filteredModels, modelSearch, showAllModels]);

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

  const handleSelectModel = (modelId: string | null) => {
    editVersionRef.current += 1;
    operationVersionRef.current += 1;
    hasUserEditedRef.current = true;
    setSelectedModelId(modelId);
  };

  const handleSave = async (): Promise<boolean> => {
    if (!selectedProvider) {
      return false;
    }
    const submittedVersion = editVersionRef.current;
    const result = await onSaveProviderDraft(selectedProvider.id, selectedModelId);
    if (result && editVersionRef.current === submittedVersion) {
      hasUserEditedRef.current = false;
      return true;
    }
    return false;
  };

  const savePendingChanges = async (): Promise<boolean> => (
    !hasUnsavedChanges || await handleSave()
  );

  const handleDefer = async () => {
    if (await savePendingChanges()) {
      await onDefer();
    }
  };

  const handleContinue = async () => {
    if (!selectedProvider || selectedProvider.selectableInDraft === false || !onApplyStep) {
      return;
    }
    const submittedOperationVersion = operationVersionRef.current;
    const submittedProviderId = selectedProvider.id;
    const submittedModelId = selectedModelId;
    const submittedCredential = credential;
    if (!(await savePendingChanges())) {
      return;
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

  const pickerSummary = useMemo(
    () => readModelPickerSummary(modelPicker),
    [modelPicker],
  );

  return (
    <section
      aria-labelledby="onboarding-step-provider-heading"
      data-step-status={step?.status ?? 'pending'}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 text-start">
          <h2
            id="onboarding-step-provider-heading"
            className="text-[18px] font-medium tracking-tight text-[var(--zv-alias-text-primary)]"
          >
            {stepCopy.title}
          </h2>
          <p className="text-[13px] text-[var(--zv-alias-text-muted)]">{stepCopy.description}</p>
        </div>

        {onSyncCatalog && (
          <button
            type="button"
            onClick={() => {
              void handleSyncCatalog();
            }}
            disabled={syncing || mutating}
            className="inline-flex items-center gap-1.5 rounded-xl zv-onboarding-card-option px-3 py-1.5 text-[11.5px] font-medium text-[var(--zv-alias-text-secondary)] hover:text-[var(--zv-alias-text-primary)] disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            <RefreshCw
              size={13}
              className={syncing ? 'animate-spin motion-reduce:animate-none' : ''}
              aria-hidden={true}
            />
            <span>{stepCopy.syncCatalogLabel}</span>
          </button>
        )}
      </div>

      {/* Compact single-strip status + expandable 4-state breakdown */}
      <details className="group rounded-xl zv-onboarding-surface-subtle px-3.5 py-2.5 text-[12px]">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge variant="provider" status={readinessStatus} copy={copy} />
            <span className="text-[var(--zv-alias-text-muted)]">
              {stepCopy.readyCountLabel}:{' '}
              <span className="font-mono text-[var(--zv-alias-text-primary)]">
                {backendProvider?.readyProviderCount ?? 0}
              </span>
            </span>
            {backendProvider?.activeProvider && (
              <span className="font-mono text-[var(--zv-alias-text-secondary)]">
                {backendProvider.activeProvider}
                {backendProvider.activeModel ? ` / ${backendProvider.activeModel}` : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {savedDraft && (
              <span className="rounded-full border border-[var(--zv-alias-border-info)] bg-[var(--zv-alias-info-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--zv-alias-text-info)]">
                {copy.shell.intentOnlyBadge}: {savedDraft.providerId}
              </span>
            )}
            <ChevronDown
              size={14}
              className="text-[var(--zv-alias-text-muted)] transition-transform group-open:rotate-180 motion-reduce:transition-none"
              aria-hidden={true}
            />
          </div>
        </summary>

        <div className="mt-3 grid gap-2 border-t border-[var(--zv-alias-border-subtle)] pt-3 text-[11.5px] sm:grid-cols-2">
          <div>
            <div className="font-medium text-[var(--zv-alias-text-primary)]">
              {stepCopy.stateDraftTitle}
            </div>
            <div className="text-[var(--zv-alias-text-muted)]">
              {savedDraft
                ? `${savedDraft.providerId}${savedDraft.modelId ? ` / ${savedDraft.modelId}` : ''}`
                : copy.shell.emptyValue}
            </div>
          </div>
          <div>
            <div className="font-medium text-[var(--zv-alias-text-primary)]">
              {stepCopy.stateAuthTitle}
            </div>
            <div className="text-[var(--zv-alias-text-muted)]">
              {stepCopy.runtimeEvidenceNotSeparatedNotice}
            </div>
          </div>
          <div>
            <div className="font-medium text-[var(--zv-alias-text-primary)]">
              {stepCopy.stateProbeTitle}
            </div>
            <div className="text-[var(--zv-alias-text-muted)]">
              {stepCopy.runtimeEvidenceNotSeparatedNotice}
            </div>
          </div>
          <div>
            <div className="font-medium text-[var(--zv-alias-text-primary)]">
              {stepCopy.stateReadyTitle}
            </div>
            <div className="text-[var(--zv-alias-text-muted)]">
              {copy.providerReadiness[readinessStatus].description}{' '}
              {backendProvider?.activeProvider ?? copy.shell.emptyValue} (
              {backendProvider?.readyProviderCount ?? 0})
            </div>
          </div>
        </div>
      </details>

      {(modelCatalog.usingStaticFallback || selectedProviderUsesStaticFallback) && (
        <p
          role="status"
          className="rounded-lg border border-[var(--zv-alias-border-warning)] bg-[var(--zv-alias-warning-soft)] px-3 py-2 text-[11.5px] text-[var(--zv-alias-text-warning)]"
        >
          {modelCatalog.usingStaticFallback
            ? stepCopy.dynamicCatalogFallbackNotice
            : stepCopy.partialDynamicCatalogFallbackNotice}
        </p>
      )}

      {/* Search + Airy Spaced Provider Cards */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--zv-alias-text-muted)]"
            aria-hidden={true}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={stepCopy.searchPlaceholder}
            aria-label={stepCopy.searchPlaceholder}
            className="w-full rounded-xl zv-onboarding-surface-subtle py-2 ps-9 pe-3 text-[13px] text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)]"
          />
        </div>

        <div className="max-h-[220px] overflow-y-auto pe-1">
          {filteredProviders.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12.5px] text-[var(--zv-alias-text-muted)]">
              {stepCopy.emptyProvidersNotice}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredProviders.map((provider) => {
                const isSelected = selectedProvider?.id === provider.id;
                const isSaved = savedDraft?.providerId === provider.id;
                const isProviderReady =
                  provider.runtimeStatus === 'ready' ||
                  (backendProvider?.activeProvider === provider.id && isReady);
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
                      <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)] truncate">
                        {provider.name}
                      </span>
                      <span className="sr-only">{provider.id}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isProviderReady ? (
                        <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] font-medium text-[var(--zv-alias-text-primary)]">
                          {stepCopy.providerReadyChip}
                        </span>
                      ) : isProviderConfigured ? (
                        <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]">
                          {stepCopy.providerConfiguredChip}
                        </span>
                      ) : isSaved ? (
                        <span className="text-[10.5px] text-[var(--zv-alias-text-muted)]">
                          {copy.shell.mutationAppliedLabel}
                        </span>
                      ) : null}
                      {isSelected && (
                        <Check
                          size={14}
                          className="text-[var(--zv-alias-text-primary)]"
                          aria-hidden={true}
                        />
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
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-surface-subtle px-3.5 py-1.5 text-[12px] font-medium text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] focus-visible:outline-none focus-visible:ring-2 zv-onboarding-transition cursor-pointer"
        >
          {stepCopy.browseProvidersLabel} ({providers.length})
        </button>
      </div>

      {/* 2. Model: Airy Sub-section (no heavy outer box) */}
      {selectedProvider && (
        <div className="zv-onboarding-bubble-enter zv-onboarding-section-top pt-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="font-medium text-[var(--zv-alias-text-primary)]">
              {selectedProvider.name} — {stepCopy.modelSelectLabel}
            </span>
            {selectedProvider.models.length > 8 && !modelSearch.trim() && (
              <span className="text-[11px] text-[var(--zv-alias-text-muted)]">
                {stepCopy.recommendedModelsLabel}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectModel(null)}
              aria-pressed={selectedModelId === null}
              className="rounded-full zv-onboarding-card-option px-3.5 py-1.5 text-[12px] text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
            >
              {stepCopy.allowNullModelLabel}
            </button>
          </div>

          {selectedProvider.models.length === 0 ? (
            <p className="text-[12px] text-[var(--zv-alias-text-muted)]">{stepCopy.noModelsNotice}</p>
          ) : (
            <div className="space-y-2">
              {selectedProvider.models.length > 8 && (
                <div className="relative">
                  <Search
                    size={13}
                    className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--zv-alias-text-muted)]"
                    aria-hidden={true}
                  />
                  <input
                    type="search"
                    value={modelSearch}
                    onChange={(event) => setModelSearch(event.target.value)}
                    placeholder={stepCopy.modelSearchPlaceholder}
                    aria-label={stepCopy.modelSearchPlaceholder}
                    className="w-full rounded-xl zv-onboarding-surface-subtle py-1.5 ps-8 pe-3 text-[12px] text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)]"
                  />
                </div>
              )}

              <div className="max-h-[168px] overflow-y-auto flex flex-wrap gap-1.5 pe-1">
                {visibleModels.length === 0 ? (
                  <p className="py-1 text-[12px] text-[var(--zv-alias-text-muted)]">
                    {stepCopy.emptyModelsFilterNotice}
                  </p>
                ) : (
                  visibleModels.map((model) => {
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
                        className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-card-option px-3 py-1.5 text-[12px] text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
                      >
                        <span className="truncate font-medium">{model.name}</span>
                        <span className="sr-only">{model.id}</span>
                        {isModelSelected && (
                          <Check
                            size={12}
                            className="text-[var(--zv-alias-text-primary)] shrink-0"
                            aria-hidden={true}
                          />
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {inspectedModel ? (
                <div className="zv-onboarding-bubble-enter rounded-xl zv-onboarding-surface-subtle px-3.5 py-2.5 text-[11.5px] text-[var(--zv-alias-text-secondary)] space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[var(--zv-alias-text-primary)]">
                      {inspectedModel.name}
                    </span>
                    {typeof (inspectedModel.maxInputTokens ?? inspectedModel.contextLength) === 'number' &&
                      (inspectedModel.maxInputTokens ?? inspectedModel.contextLength ?? 0) > 0 && (
                        <span className="text-[var(--zv-alias-text-muted)]">
                          {stepCopy.modelSpecContextLabel}:{' '}
                          {Math.round(
                            (inspectedModel.maxInputTokens ?? inspectedModel.contextLength ?? 0) / 1000,
                          )}
                          k
                        </span>
                      )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--zv-alias-text-muted)]">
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
                <p className="text-[11px] text-[var(--zv-alias-text-muted)]">{stepCopy.modelHoverHint}</p>
              )}

              {filteredModels.length > 6 && !modelSearch.trim() && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setModalModelSearch('');
                      setModalHoveredModelId(null);
                      setModelModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-surface-subtle px-3.5 py-1.5 text-[12px] font-medium text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] focus-visible:outline-none focus-visible:ring-2 zv-onboarding-transition cursor-pointer"
                  >
                    {stepCopy.browseModelsLabel} ({filteredModels.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllModels((prev) => !prev)}
                    className="text-[12px] text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
                  >
                    {showAllModels
                      ? stepCopy.showFewerModelsLabel
                      : `${stepCopy.showAllModelsLabel} (${filteredModels.length})`}
                  </button>
                </div>
              )}
            </div>
          )}

          {(pickerSummary.selectedModel || pickerSummary.routeCount > 0) && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--zv-alias-text-muted)]">
              {pickerSummary.routeCount > 0 && (
                <span>
                  {stepCopy.modelPickerRoutesLabel}:{' '}
                  <span className="font-mono text-[var(--zv-alias-text-secondary)]">
                    {pickerSummary.routeCount}
                  </span>
                </span>
              )}
              {pickerSummary.selectedModel && (
                <span>
                  {stepCopy.modelPickerSelectedModelLabel}:{' '}
                  <span className="font-mono text-[var(--zv-alias-text-secondary)]">
                    {pickerSummary.selectedModel}
                  </span>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {hasUnsavedChanges && (
        <p role="status" className="text-[11.5px] text-[var(--zv-alias-text-warning)]">
          {copy.shell.unsavedChangesLabel}
        </p>
      )}

      {selectedProvider && (
        <div className="zv-onboarding-surface-subtle space-y-2 rounded-xl px-3.5 py-3">
          <div className="flex items-center gap-2 text-[11.5px] text-[var(--zv-alias-text-muted)]">
            <Lock
              size={13}
              className="shrink-0 text-[var(--zv-alias-text-warning)]"
              aria-hidden={true}
            />
            <span id="onboarding-provider-credential-notice">
              {stepCopy.credentialBoundaryNotice}
            </span>
          </div>
          <label
            htmlFor="onboarding-provider-credential"
            className="block text-[12px] font-medium text-[var(--zv-alias-text-primary)]"
          >
            {stepCopy.authTypeLabel}
          </label>
          <input
            id="onboarding-provider-credential"
            type="password"
            value={credential}
            autoComplete="new-password"
            disabled={mutating}
            aria-describedby="onboarding-provider-credential-notice"
            onChange={(event) => {
              operationVersionRef.current += 1;
              setCredential(event.target.value);
            }}
            className="w-full rounded-xl bg-[var(--zv-alias-surface-raised)] px-3 py-2 text-[13px] text-[var(--zv-alias-text-primary)] focus:outline-none"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              void handleDefer();
            }}
            disabled={mutating}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            <Timer size={13} aria-hidden={true} />
            <span>{copy.shell.deferStepButton}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void handleSave();
            }}
            disabled={mutating || !selectedProvider}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-medium text-[var(--zv-alias-text-secondary)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            <span>{stepCopy.saveProviderDraftLabel}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            void handleContinue();
          }}
          disabled={
            mutating ||
            !selectedProvider ||
            selectedProvider.selectableInDraft === false
          }
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          <span>{copy.shell.continueButton}</span>
          <ArrowRight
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
              className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--zv-alias-scrim)] p-4 backdrop-blur-xs"
            >
              <div className="zv-onboarding-modal-in w-full max-w-lg rounded-2xl bg-[var(--zv-alias-surface-overlay)] zv-onboarding-surface p-5 shadow-[var(--zv-alias-shadow-xl)] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-medium text-[var(--zv-alias-text-primary)]">
                    {stepCopy.browseProvidersLabel} ({providers.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setProviderModalOpen(false)}
                    aria-label={copy.shell.dismissLabel}
                    className="rounded-lg p-1 text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] cursor-pointer"
                  >
                    <X size={16} aria-hidden={true} />
                  </button>
                </div>

                <div className="relative">
                  <Search
                    size={14}
                    className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--zv-alias-text-muted)]"
                    aria-hidden={true}
                  />
                  <input
                    type="search"
                    value={modalProviderSearch}
                    onChange={(event) => setModalProviderSearch(event.target.value)}
                    placeholder={stepCopy.searchPlaceholder}
                    aria-label={stepCopy.searchPlaceholder}
                    className="w-full rounded-xl zv-onboarding-surface-subtle py-2 ps-9 pe-3 text-[13px] text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)]"
                  />
                </div>

                {previewExtendedProvider && (
                  <div className="rounded-xl zv-onboarding-surface-subtle p-3 space-y-1.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--zv-alias-text-primary)]">
                        {previewExtendedProvider.name}
                      </span>
                      <span className="rounded-full zv-onboarding-surface px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]">
                        {stepCopy.extendedCatalogBadge}
                      </span>
                    </div>
                    <p className="text-[var(--zv-alias-text-muted)]">{stepCopy.extendedProviderNotice}</p>
                    {previewExtendedProvider.models.length > 0 && (
                      <p className="text-[11px] text-[var(--zv-alias-text-secondary)]">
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
                      <div className="text-[11.5px] font-medium text-[var(--zv-alias-text-muted)]">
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
                              className="flex items-center justify-between gap-2 rounded-xl zv-onboarding-card-option px-3 py-2 text-start text-[12.5px] text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
                            >
                              <span className="truncate font-medium">{provider.name}</span>
                              {isSelected && (
                                <Check
                                  size={13}
                                  className="shrink-0 text-[var(--zv-alias-text-primary)]"
                                  aria-hidden={true}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {modalFilteredExtended.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11.5px] font-medium text-[var(--zv-alias-text-muted)]">
                        {stepCopy.extendedGroupLabel} ({modalFilteredExtended.length})
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {modalFilteredExtended.map((provider) => (
                          <button
                            key={provider.id}
                            type="button"
                            onClick={() => setPreviewExtendedProvider(provider)}
                            className="flex items-center justify-between gap-2 rounded-xl zv-onboarding-surface-subtle px-3 py-2 text-start text-[12.5px] text-[var(--zv-alias-text-secondary)] hover:text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
                          >
                            <span className="truncate">{provider.name}</span>
                            <span className="shrink-0 text-[10.5px] text-[var(--zv-alias-text-muted)]">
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
              className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--zv-alias-scrim)] p-4 backdrop-blur-xs"
            >
              <div className="zv-onboarding-modal-in w-full max-w-2xl rounded-2xl bg-[var(--zv-alias-surface-overlay)] zv-onboarding-surface p-5 shadow-[var(--zv-alias-shadow-xl)] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-medium text-[var(--zv-alias-text-primary)]">
                    {selectedProvider.name} — {stepCopy.browseModelsLabel} ({selectedProvider.models.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setModelModalOpen(false)}
                    aria-label={copy.shell.dismissLabel}
                    className="rounded-lg p-1 text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] cursor-pointer"
                  >
                    <X size={16} aria-hidden={true} />
                  </button>
                </div>

                <div className="relative">
                  <Search
                    size={14}
                    className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--zv-alias-text-muted)]"
                    aria-hidden={true}
                  />
                  <input
                    type="search"
                    value={modalModelSearch}
                    onChange={(event) => setModalModelSearch(event.target.value)}
                    placeholder={stepCopy.modelSearchPlaceholder}
                    aria-label={stepCopy.modelSearchPlaceholder}
                    className="w-full rounded-xl zv-onboarding-surface-subtle py-2 ps-9 pe-3 text-[13px] text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)]"
                  />
                </div>

                <div className="flex flex-col md:flex-row gap-3">
                  <div className="flex-1 max-h-[320px] overflow-y-auto space-y-1.5 pe-1">
                    {modalFilteredModels.length === 0 ? (
                      <p className="py-6 text-center text-[12.5px] text-[var(--zv-alias-text-muted)]">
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
                            className="w-full flex items-center justify-between gap-2 rounded-xl zv-onboarding-card-option px-3.5 py-2.5 text-start text-[12.5px] text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
                          >
                            <span className="truncate font-medium">{model.name}</span>
                            {isModelSelected && (
                              <Check
                                size={13}
                                className="shrink-0 text-[var(--zv-alias-text-primary)]"
                                aria-hidden={true}
                              />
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
                        <div className="text-[13px] font-medium text-[var(--zv-alias-text-primary)] leading-snug">
                          {modalInspectedModel.name}
                        </div>

                        <dl className="space-y-1 text-[11.5px]">
                          {typeof modalInspectedModel.contextLength === 'number' &&
                            modalInspectedModel.contextLength > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <dt className="text-[var(--zv-alias-text-muted)]">
                                  {stepCopy.modelSpecContextLabel}
                                </dt>
                                <dd className="font-mono text-[var(--zv-alias-text-primary)]">
                                  {modalInspectedModel.contextLength.toLocaleString()}
                                </dd>
                              </div>
                            )}
                          {typeof modalInspectedModel.maxInputTokens === 'number' &&
                            modalInspectedModel.maxInputTokens > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <dt className="text-[var(--zv-alias-text-muted)]">
                                  {stepCopy.modelSpecInputLabel}
                                </dt>
                                <dd className="font-mono text-[var(--zv-alias-text-primary)]">
                                  {modalInspectedModel.maxInputTokens.toLocaleString()}
                                </dd>
                              </div>
                            )}
                          {typeof modalInspectedModel.maxOutputTokens === 'number' &&
                            modalInspectedModel.maxOutputTokens > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <dt className="text-[var(--zv-alias-text-muted)]">
                                  {stepCopy.modelSpecOutputLabel}
                                </dt>
                                <dd className="font-mono text-[var(--zv-alias-text-primary)]">
                                  {modalInspectedModel.maxOutputTokens.toLocaleString()}
                                </dd>
                              </div>
                            )}
                          {modalInspectedModel.parameterCount !== undefined &&
                            String(modalInspectedModel.parameterCount).trim().length > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <dt className="text-[var(--zv-alias-text-muted)]">
                                  {stepCopy.modelSpecParamsLabel}
                                </dt>
                                <dd className="font-mono text-[var(--zv-alias-text-primary)]">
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
                              <div className="text-[11px] font-medium text-[var(--zv-alias-text-muted)]">
                                {stepCopy.modelSpecSupportsLabel}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {supportChips.map((chip) => (
                                  <span
                                    key={chip}
                                    className="rounded-full zv-onboarding-surface px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]"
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
                      <p className="text-[11.5px] text-[var(--zv-alias-text-muted)] leading-relaxed">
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
}
