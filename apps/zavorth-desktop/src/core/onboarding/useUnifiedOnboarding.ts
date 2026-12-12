import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localeStore } from '../i18n/LocaleBus';
import { refreshAssistantAvatar } from '../personalization/AssistantAvatarStore';
import { refreshProvidersFromRuntime } from '../providers/ProvidersBus';
import {
  createStableActionId,
  extractSelectedProfileId,
  fetchOptionalModelPicker,
  fetchUnifiedOnboardingCatalog,
  fetchUnifiedOnboardingSnapshot,
  mergePersonalizationAnswers,
  normalizeOnboardingScope,
  postUnifiedOnboardingAction,
  sanitizeOnboardingActionForRetry,
  toUnifiedOnboardingClientError,
  type UnifiedOnboardingClientOptions,
} from './onboardingClient';
import type {
  ChannelIdValue,
  OnboardingJourneySnapshot,
  OnboardingJourneyStepId,
  OnboardingJourneySurface,
  OnboardingModelPickerPayload,
  OnboardingPersonalizationAnswers,
  OnboardingOperationalStep,
  OnboardingProfileId,
  OnboardingScope,
  OnboardingUnifiedActionInput,
  OnboardingUnifiedActionName,
  OnboardingUnifiedActionResult,
  SecurityOperationalPresetId,
  UnifiedOnboardingCatalogPayload,
  UnifiedOnboardingClientError,
} from './onboardingTypes';

export interface UnifiedOnboardingMutationOutcome {
  actionId: string;
  action: OnboardingUnifiedActionName;
  replayed: boolean;
  timestamp: string;
}

export interface UnifiedOnboardingPendingRetry {
  actionId: string;
  payload: OnboardingUnifiedActionInput;
}

export interface UseUnifiedOnboardingOptions {
  subjectId?: string;
  workspaceId?: string;
  readScopeFromUrl?: boolean;
  defaultSurface?: OnboardingJourneySurface;
  locale?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  headers?: Record<string, string>;
}

export interface UseUnifiedOnboardingResult {
  scope: OnboardingScope;
  snapshot: OnboardingJourneySnapshot | null;
  catalog: UnifiedOnboardingCatalogPayload | null;
  modelPicker: OnboardingModelPickerPayload | null;
  activeStep: OnboardingJourneyStepId;
  selectedProfileId: OnboardingProfileId | null;
  loading: boolean;
  mutating: boolean;
  error: UnifiedOnboardingClientError | null;
  lastMutationOutcome: UnifiedOnboardingMutationOutcome | null;
  pendingRetry: UnifiedOnboardingPendingRetry | null;
  setActiveStep: (stepId: OnboardingJourneyStepId) => void;
  refresh: () => Promise<OnboardingJourneySnapshot | null>;
  refreshCatalog: (forceSync?: boolean, localeOverride?: string) => Promise<void>;
  startJourney: (options?: {
    surface?: OnboardingJourneySurface;
    locale?: string;
  }) => Promise<OnboardingUnifiedActionResult | null>;
  selectProfile: (profileId: OnboardingProfileId) => Promise<OnboardingUnifiedActionResult | null>;
  saveProviderDraft: (
    providerId: string,
    modelId: string | null,
  ) => Promise<OnboardingUnifiedActionResult | null>;
  saveSecurityDraft: (
    preset: SecurityOperationalPresetId,
  ) => Promise<OnboardingUnifiedActionResult | null>;
  saveChannelsDraft: (
    channelIds: ChannelIdValue[],
  ) => Promise<OnboardingUnifiedActionResult | null>;
  savePersonalizationDraft: (
    patch: OnboardingPersonalizationAnswers,
  ) => Promise<OnboardingUnifiedActionResult | null>;
  saveFirstMissionDraft: (templateId: string) => Promise<OnboardingUnifiedActionResult | null>;
  applyStep: (operation: OnboardingOperationalStep) => Promise<OnboardingUnifiedActionResult | null>;
  executeFirstMission: (templateId: string) => Promise<OnboardingUnifiedActionResult | null>;
  recordFirstMission: (
    missionId: string,
    receiptId: string,
  ) => Promise<OnboardingUnifiedActionResult | null>;
  deferStep: (stepId: OnboardingJourneyStepId) => Promise<OnboardingUnifiedActionResult | null>;
  skipChannels: () => Promise<OnboardingUnifiedActionResult | null>;
  resetJourney: () => Promise<OnboardingUnifiedActionResult | null>;
  retryPendingMutation: () => Promise<OnboardingUnifiedActionResult | null>;
  dismissError: () => void;
}

function resolveInitialScope(options?: UseUnifiedOnboardingOptions): OnboardingScope {
  return normalizeOnboardingScope({
    subjectId: options?.subjectId,
    workspaceId: options?.workspaceId,
  });
}

function readUrlScopeOverrides(options?: UseUnifiedOnboardingOptions): Partial<OnboardingScope> {
  if (options?.readScopeFromUrl === false || typeof window === 'undefined') {
    return {};
  }
  const params = new URLSearchParams(window.location.search);
  const subjectParam = params.get('subjectId');
  const workspaceParam = params.get('workspaceId');
  return {
    subjectId: options?.subjectId || subjectParam || undefined,
    workspaceId: options?.workspaceId || workspaceParam || undefined,
  };
}

function reconcileStep(snapshot: OnboardingJourneySnapshot | null): OnboardingJourneyStepId {
  if (!snapshot?.startedAt) return 'installation';
  if (snapshot.status === 'ready') return 'first-mission';
  return snapshot.currentStep || 'installation';
}

function isCurrentScopeSnapshot(
  snapshot: OnboardingJourneySnapshot,
  scope: OnboardingScope,
): boolean {
  return (
    snapshot.scope.subjectId === scope.subjectId &&
    snapshot.scope.workspaceId === scope.workspaceId
  );
}

export function useUnifiedOnboarding(
  options: UseUnifiedOnboardingOptions = {},
): UseUnifiedOnboardingResult {
  const {
    subjectId: propSubjectId,
    workspaceId: propWorkspaceId,
    readScopeFromUrl = true,
    defaultSurface = 'desktop',
    locale: localeOption,
    baseUrl,
    fetchImpl,
    headers,
  } = options;

  const [scope, setScope] = useState<OnboardingScope>(() => resolveInitialScope(options));
  const [scopeInitialized, setScopeInitialized] = useState<boolean>(
    () => !readScopeFromUrl || Boolean(propSubjectId && propWorkspaceId),
  );
  const [snapshot, setSnapshot] = useState<OnboardingJourneySnapshot | null>(null);
  const [catalog, setCatalog] = useState<UnifiedOnboardingCatalogPayload | null>(null);
  const [modelPicker, setModelPicker] = useState<OnboardingModelPickerPayload | null>(null);
  const [activeStep, setActiveStepState] = useState<OnboardingJourneyStepId>('installation');
  const [loading, setLoading] = useState<boolean>(true);
  const [mutating, setMutating] = useState<boolean>(false);
  const [error, setError] = useState<UnifiedOnboardingClientError | null>(null);
  const [lastMutationOutcome, setLastMutationOutcome] =
    useState<UnifiedOnboardingMutationOutcome | null>(null);
  const [pendingRetry, setPendingRetry] = useState<UnifiedOnboardingPendingRetry | null>(null);

  const isMountedRef = useRef<boolean>(true);
  const hasUserNavigatedRef = useRef<boolean>(false);
  const mutatingRef = useRef<boolean>(false);
  const loadSequenceRef = useRef<number>(0);
  const snapshotRef = useRef<OnboardingJourneySnapshot | null>(null);
  const scopeRef = useRef<OnboardingScope>(scope);
  const pendingRetryRef = useRef<UnifiedOnboardingPendingRetry | null>(null);

  const clientOptions = useMemo<UnifiedOnboardingClientOptions>(
    () => ({
      baseUrl,
      fetchImpl,
      headers,
    }),
    [baseUrl, fetchImpl, headers],
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const resolved = normalizeOnboardingScope(
      readUrlScopeOverrides({
        subjectId: propSubjectId,
        workspaceId: propWorkspaceId,
        readScopeFromUrl,
      }),
    );

    setScope((previous) => {
      if (
        previous.subjectId === resolved.subjectId &&
        previous.workspaceId === resolved.workspaceId
      ) {
        return previous;
      }
      hasUserNavigatedRef.current = false;
      pendingRetryRef.current = null;
      setPendingRetry(null);
      setError(null);
      setLastMutationOutcome(null);
      return resolved;
    });
    scopeRef.current = resolved;
    setScopeInitialized(true);
  }, [propSubjectId, propWorkspaceId, readScopeFromUrl]);

  useEffect(() => {
    scopeRef.current = scope;
  }, [scope]);

  const setActiveStep = useCallback((stepId: OnboardingJourneyStepId) => {
    hasUserNavigatedRef.current = true;
    setActiveStepState(stepId);
  }, []);

  const refresh = useCallback(async (): Promise<OnboardingJourneySnapshot | null> => {
    const sequence = ++loadSequenceRef.current;
    const activeScope = scopeRef.current;
    setLoading(true);
    setError(null);

    const catalogLocale = localeOption || localeStore.get();
    const [snapshotResult, catalogResult, modelPickerResult] = await Promise.allSettled([
      fetchUnifiedOnboardingSnapshot(activeScope, clientOptions),
      fetchUnifiedOnboardingCatalog({ ...clientOptions, locale: catalogLocale }),
      fetchOptionalModelPicker({ ...clientOptions, includeAdvanced: true }),
    ]);

    if (!isMountedRef.current || sequence !== loadSequenceRef.current) {
      return null;
    }

    let nextSnapshot: OnboardingJourneySnapshot | null = snapshotRef.current;

    if (snapshotResult.status === 'fulfilled') {
      const candidate = snapshotResult.value;
      const current = snapshotRef.current;
      const belongsToScope = isCurrentScopeSnapshot(candidate, activeScope);
      const isNotOlder =
        !current ||
        !isCurrentScopeSnapshot(current, activeScope) ||
        candidate.revision >= current.revision;
      if (belongsToScope && isNotOlder) {
        nextSnapshot = candidate;
        snapshotRef.current = nextSnapshot;
        setSnapshot(nextSnapshot);
        if (!hasUserNavigatedRef.current) {
          setActiveStepState(reconcileStep(nextSnapshot));
        }
      } else {
        nextSnapshot = current;
      }
    }

    if (catalogResult.status === 'fulfilled') {
      setCatalog(catalogResult.value);
    }

    if (modelPickerResult.status === 'fulfilled') {
      setModelPicker(modelPickerResult.value);
    } else {
      setModelPicker(null);
    }

    if (snapshotResult.status === 'rejected') {
      setError(toUnifiedOnboardingClientError(snapshotResult.reason));
    } else if (catalogResult.status === 'rejected') {
      setError(toUnifiedOnboardingClientError(catalogResult.reason));
    }

    setLoading(false);
    return snapshotResult.status === 'fulfilled' ? nextSnapshot : null;
  }, [clientOptions, localeOption]);

  const refreshCatalog = useCallback(
    async (forceSync = false, localeOverride?: string): Promise<void> => {
      setError(null);
      const catalogLocale = localeOverride || localeOption || localeStore.get();
      try {
        const nextCatalog = await fetchUnifiedOnboardingCatalog({
          ...clientOptions,
          refresh: forceSync,
          locale: catalogLocale,
        });
        if (isMountedRef.current) {
          setCatalog(nextCatalog);
        }
      } catch (caughtError: unknown) {
        if (isMountedRef.current) {
          setError(toUnifiedOnboardingClientError(caughtError));
        }
      }
    },
    [clientOptions, localeOption],
  );

  useEffect(() => {
    if (!scopeInitialized) {
      return;
    }
    void refresh();
  }, [scopeInitialized, scope.subjectId, scope.workspaceId, refresh]);

  const executeMutation = useCallback(
    async (
      payload: OnboardingUnifiedActionInput,
    ): Promise<OnboardingUnifiedActionResult | null> => {
      const pending = pendingRetryRef.current;
      if (mutatingRef.current || (pending && pending.actionId !== payload.actionId)) {
        return null;
      }

      loadSequenceRef.current += 1;
      setLoading(false);
      mutatingRef.current = true;
      setMutating(true);
      setError(null);

      try {
        const result = await postUnifiedOnboardingAction(payload, clientOptions);
        if (!isMountedRef.current) {
          return null;
        }

        loadSequenceRef.current += 1;
        pendingRetryRef.current = null;
        setPendingRetry(null);
        snapshotRef.current = result.snapshot;
        setSnapshot(result.snapshot);
        setLastMutationOutcome({
          actionId: result.receipt.actionId,
          action: result.receipt.action,
          replayed: result.replayed,
          timestamp: result.receipt.occurredAt || new Date().toISOString(),
        });

        if (payload.action === 'reset') {
          hasUserNavigatedRef.current = false;
          setActiveStepState(reconcileStep(result.snapshot));
        } else if (!hasUserNavigatedRef.current) {
          setActiveStepState(reconcileStep(result.snapshot));
        }

        return result;
      } catch (caughtError: unknown) {
        if (!isMountedRef.current) {
          return null;
        }

        const normalizedError = toUnifiedOnboardingClientError(caughtError);

        if (normalizedError.kind === 'network' || normalizedError.kind === 'internal') {
          const retryRecord: UnifiedOnboardingPendingRetry = {
            actionId: payload.actionId,
            payload: sanitizeOnboardingActionForRetry(payload),
          };
          pendingRetryRef.current = retryRecord;
          setPendingRetry(retryRecord);
          setError(normalizedError);
          return null;
        }

        pendingRetryRef.current = null;
        setPendingRetry(null);
        setError(normalizedError);

        if (normalizedError.kind === 'conflict') {
          try {
            const latestSnapshot = await fetchUnifiedOnboardingSnapshot(
              scopeRef.current,
              clientOptions,
            );
            if (isMountedRef.current) {
              snapshotRef.current = latestSnapshot;
              setSnapshot(latestSnapshot);
              if (!hasUserNavigatedRef.current) {
                setActiveStepState(reconcileStep(latestSnapshot));
              }
            }
          } catch (reconcileError: unknown) {
            const reconcileClientError = toUnifiedOnboardingClientError(reconcileError);
            if (isMountedRef.current && reconcileClientError.kind === 'auth') {
              setError(reconcileClientError);
            }
          }
        }

        return null;
      } finally {
        mutatingRef.current = false;
        if (isMountedRef.current) {
          setMutating(false);
        }
      }
    },
    [clientOptions],
  );

  const buildEnvelope = useCallback(() => {
    const activeScope = scopeRef.current;
    return {
      actionId: createStableActionId(),
      expectedRevision: snapshotRef.current?.revision ?? 0,
      subjectId: activeScope.subjectId,
      workspaceId: activeScope.workspaceId,
    };
  }, []);

  const startJourney = useCallback(
    async (startOptions?: {
      surface?: OnboardingJourneySurface;
      locale?: string;
    }): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({
        ...envelope,
        action: 'start',
        surface: startOptions?.surface ?? defaultSurface,
        ...(startOptions?.locale ? { locale: startOptions.locale } : {}),
      });
    },
    [buildEnvelope, defaultSurface, executeMutation],
  );

  const selectProfile = useCallback(
    async (profileId: OnboardingProfileId): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({
        ...envelope,
        action: 'select_profile',
        profileId,
      });
    },
    [buildEnvelope, executeMutation],
  );

  const saveProviderDraft = useCallback(
    async (
      providerId: string,
      modelId: string | null,
    ): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({
        ...envelope,
        action: 'save_draft',
        draft: {
          step: 'provider',
          providerId,
          modelId,
        },
      });
    },
    [buildEnvelope, executeMutation],
  );

  const saveSecurityDraft = useCallback(
    async (preset: SecurityOperationalPresetId): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({
        ...envelope,
        action: 'save_draft',
        draft: {
          step: 'security',
          preset,
        },
      });
    },
    [buildEnvelope, executeMutation],
  );

  const saveChannelsDraft = useCallback(
    async (channelIds: ChannelIdValue[]): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({
        ...envelope,
        action: 'save_draft',
        draft: {
          step: 'channels',
          channelIds: [...channelIds],
        },
      });
    },
    [buildEnvelope, executeMutation],
  );

  const savePersonalizationDraft = useCallback(
    async (
      patch: OnboardingPersonalizationAnswers,
    ): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      const mergedAnswers = mergePersonalizationAnswers(
        snapshotRef.current?.drafts.personalization?.answers,
        patch,
      );
      return executeMutation({
        ...envelope,
        action: 'save_draft',
        draft: {
          step: 'personalization',
          answers: mergedAnswers,
        },
      });
    },
    [buildEnvelope, executeMutation],
  );

  const saveFirstMissionDraft = useCallback(
    async (templateId: string): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({
        ...envelope,
        action: 'save_draft',
        draft: {
          step: 'first-mission',
          templateId,
        },
      });
    },
    [buildEnvelope, executeMutation],
  );

  const applyStep = useCallback(
    async (operation: OnboardingOperationalStep): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      const result = await executeMutation({ ...envelope, action: 'apply_step', operation });
      if (operation.step === 'personalization' && result) {
        // The persona identity now carries the chosen avatar; refresh the
        // shared store so chat, sidebar and Settings show it without a relaunch.
        void refreshAssistantAvatar();
      } else if (operation.step === 'provider' && result) {
        void refreshProvidersFromRuntime();
      }
      return result;
    },
    [buildEnvelope, executeMutation],
  );

  const executeFirstMission = useCallback(
    async (templateId: string): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({ ...envelope, action: 'execute_first_mission', templateId });
    },
    [buildEnvelope, executeMutation],
  );

  const recordFirstMission = useCallback(
    async (
      missionId: string,
      receiptId: string,
    ): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({
        ...envelope,
        action: 'record_first_mission',
        missionId,
        receiptId,
      });
    },
    [buildEnvelope, executeMutation],
  );

  const deferStep = useCallback(
    async (stepId: OnboardingJourneyStepId): Promise<OnboardingUnifiedActionResult | null> => {
      const envelope = buildEnvelope();
      return executeMutation({
        ...envelope,
        action: 'defer_step',
        stepId,
      });
    },
    [buildEnvelope, executeMutation],
  );

  const skipChannels = useCallback(async (): Promise<OnboardingUnifiedActionResult | null> => {
    const envelope = buildEnvelope();
    return executeMutation({
      ...envelope,
      action: 'skip_step',
      stepId: 'channels',
    });
  }, [buildEnvelope, executeMutation]);

  const resetJourney = useCallback(async (): Promise<OnboardingUnifiedActionResult | null> => {
    const envelope = buildEnvelope();
    return executeMutation({
      ...envelope,
      action: 'reset',
    });
  }, [buildEnvelope, executeMutation]);

  const retryPendingMutation =
    useCallback(async (): Promise<OnboardingUnifiedActionResult | null> => {
      const pending = pendingRetryRef.current;
      if (!pending) {
        return null;
      }
      return executeMutation(pending.payload);
    }, [executeMutation]);

  const dismissError = useCallback(() => {
    pendingRetryRef.current = null;
    setPendingRetry(null);
    setError(null);
  }, []);

  const selectedProfileId = useMemo(
    () => extractSelectedProfileId(snapshot),
    [snapshot],
  );

  return {
    scope,
    snapshot,
    catalog,
    modelPicker,
    activeStep,
    selectedProfileId,
    loading,
    mutating,
    error,
    lastMutationOutcome,
    pendingRetry,
    setActiveStep,
    refresh,
    refreshCatalog,
    startJourney,
    selectProfile,
    saveProviderDraft,
    saveSecurityDraft,
    saveChannelsDraft,
    savePersonalizationDraft,
    saveFirstMissionDraft,
    applyStep,
    executeFirstMission,
    recordFirstMission,
    deferStep,
    skipChannels,
    resetJourney,
    retryPendingMutation,
    dismissError,
  };
}
