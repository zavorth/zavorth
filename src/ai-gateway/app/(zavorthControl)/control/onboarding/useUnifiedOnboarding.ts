'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  personalizationPatch?: OnboardingPersonalizationAnswers;
}

export interface UseUnifiedOnboardingOptions {
  subjectId?: string;
  workspaceId?: string;
  readScopeFromUrl?: boolean;
  defaultSurface?: OnboardingJourneySurface;
  modelPickerEndpoint?: string;
  locale?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  headers?: Record<string, string>;
}

export interface UseUnifiedOnboardingResult {
  scope: OnboardingScope;
  snapshot: OnboardingJourneySnapshot | null;
  catalog: UnifiedOnboardingCatalogPayload | null;
  modelPicker: Record<string, unknown> | null;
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
  deferStep: (stepId: 'provider' | 'channels') => Promise<OnboardingUnifiedActionResult | null>;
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
  return snapshot.scope.subjectId === scope.subjectId && snapshot.scope.workspaceId === scope.workspaceId;
}

function isSameScope(left: OnboardingScope, right: OnboardingScope): boolean {
  return left.subjectId === right.subjectId && left.workspaceId === right.workspaceId;
}

function rebaseActionToSnapshot(
  payload: OnboardingUnifiedActionInput,
  snapshot: OnboardingJourneySnapshot,
  personalizationPatch?: OnboardingPersonalizationAnswers,
): OnboardingUnifiedActionInput {
  if (
    payload.action === 'save_draft' &&
    payload.draft.step === 'personalization' &&
    personalizationPatch
  ) {
    return {
      ...payload,
      expectedRevision: snapshot.revision,
      draft: {
        step: 'personalization',
        answers: mergePersonalizationAnswers(
          snapshot.drafts.personalization?.answers,
          personalizationPatch,
        ),
      },
    };
  }
  return { ...payload, expectedRevision: snapshot.revision };
}

export function useUnifiedOnboarding(
  options: UseUnifiedOnboardingOptions = {},
): UseUnifiedOnboardingResult {
  const {
    subjectId: propSubjectId,
    workspaceId: propWorkspaceId,
    readScopeFromUrl = true,
    defaultSurface = 'web',
    modelPickerEndpoint = '/api/onboarding/model-picker',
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
  const [modelPicker, setModelPicker] = useState<Record<string, unknown> | null>(null);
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
    if (stepId !== 'installation' && !snapshotRef.current?.startedAt) {
      return;
    }
    hasUserNavigatedRef.current = true;
    setActiveStepState(stepId);
  }, []);

  const refresh = useCallback(async (): Promise<OnboardingJourneySnapshot | null> => {
    const sequence = ++loadSequenceRef.current;
    const activeScope = scopeRef.current;
    setLoading(true);
    setError(null);

    const [snapshotResult, catalogResult, modelPickerResult] = await Promise.allSettled([
      fetchUnifiedOnboardingSnapshot(activeScope, clientOptions),
      fetchUnifiedOnboardingCatalog({ ...clientOptions, locale: localeOption }),
      fetchOptionalModelPicker({
        ...clientOptions,
        includeAdvanced: true,
        endpoint: modelPickerEndpoint,
      }),
    ]);

    if (!isMountedRef.current || sequence !== loadSequenceRef.current) {
      return null;
    }

    let nextSnapshot: OnboardingJourneySnapshot | null = snapshotRef.current;

    if (snapshotResult.status === 'fulfilled') {
      const candidate = snapshotResult.value;
      const current = snapshotRef.current;
      const belongsToScope = isCurrentScopeSnapshot(candidate, activeScope);
      const isNotOlder = !current || !isCurrentScopeSnapshot(current, activeScope) ||
        candidate.revision >= current.revision;
      if (belongsToScope && isNotOlder) {
        const shouldReconcileInitialStep = !hasUserNavigatedRef.current &&
          (!current || !isCurrentScopeSnapshot(current, activeScope));
        nextSnapshot = candidate;
        snapshotRef.current = nextSnapshot;
        setSnapshot(nextSnapshot);
        if (shouldReconcileInitialStep) {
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
  }, [clientOptions, localeOption, modelPickerEndpoint]);

  const refreshCatalog = useCallback(
    async (forceSync = false, localeOverride?: string): Promise<void> => {
      setError(null);
      try {
        const nextCatalog = await fetchUnifiedOnboardingCatalog({
          ...clientOptions,
          refresh: forceSync,
          locale: localeOverride || localeOption,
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
      personalizationPatch?: OnboardingPersonalizationAnswers,
    ): Promise<OnboardingUnifiedActionResult | null> => {
      const pending = pendingRetryRef.current;
      if (mutatingRef.current || (pending && pending.actionId !== payload.actionId)) {
        return null;
      }
      const originalPersonalizationPatch = personalizationPatch ??
        (pending?.actionId === payload.actionId ? pending.personalizationPatch : undefined);

      const mutationScope = { ...scopeRef.current };
      loadSequenceRef.current += 1;
      setLoading(false);
      mutatingRef.current = true;
      setMutating(true);
      setError(null);

      try {
        const result = await postUnifiedOnboardingAction(payload, clientOptions);
        if (
          !isMountedRef.current ||
          !isSameScope(scopeRef.current, mutationScope) ||
          !isCurrentScopeSnapshot(result.snapshot, mutationScope)
        ) {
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
        if (!isMountedRef.current || !isSameScope(scopeRef.current, mutationScope)) {
          return null;
        }

        const normalizedError = toUnifiedOnboardingClientError(caughtError);

        if (normalizedError.kind === 'network' || normalizedError.kind === 'internal') {
          const retryRecord: UnifiedOnboardingPendingRetry = {
            actionId: payload.actionId,
            payload: sanitizeOnboardingActionForRetry(payload),
            ...(originalPersonalizationPatch
              ? { personalizationPatch: originalPersonalizationPatch }
              : {}),
          };
          pendingRetryRef.current = retryRecord;
          setPendingRetry(retryRecord);
          setError(normalizedError);
          return null;
        }

        const isRevisionConflict = normalizedError.kind === 'conflict' &&
          normalizedError.code === 'ONBOARDING_REVISION_CONFLICT';
        if (!isRevisionConflict) {
          pendingRetryRef.current = null;
          setPendingRetry(null);
        }
        setError(normalizedError);

        if (isRevisionConflict) {
          const pendingConflict: UnifiedOnboardingPendingRetry = {
            actionId: payload.actionId,
            payload: sanitizeOnboardingActionForRetry(payload),
            ...(originalPersonalizationPatch
              ? { personalizationPatch: originalPersonalizationPatch }
              : {}),
          };
          pendingRetryRef.current = pendingConflict;
          setPendingRetry(pendingConflict);

          try {
            const latestSnapshot = await fetchUnifiedOnboardingSnapshot(
              mutationScope,
              clientOptions,
            );
            if (
              isMountedRef.current &&
              isSameScope(scopeRef.current, mutationScope) &&
              isCurrentScopeSnapshot(latestSnapshot, mutationScope)
            ) {
              snapshotRef.current = latestSnapshot;
              setSnapshot(latestSnapshot);
              const retryRecord: UnifiedOnboardingPendingRetry = {
                actionId: payload.actionId,
                payload: rebaseActionToSnapshot(
                  sanitizeOnboardingActionForRetry(payload),
                  latestSnapshot,
                  originalPersonalizationPatch,
                ),
                ...(originalPersonalizationPatch
                  ? { personalizationPatch: originalPersonalizationPatch }
                  : {}),
              };
              pendingRetryRef.current = retryRecord;
              setPendingRetry(retryRecord);
            }
          } catch (reconcileError: unknown) {
            if (isMountedRef.current && isSameScope(scopeRef.current, mutationScope)) {
              setError(toUnifiedOnboardingClientError(reconcileError));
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
      }, patch);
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
      return executeMutation({ ...envelope, action: 'apply_step', operation });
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
    async (stepId: 'provider' | 'channels'): Promise<OnboardingUnifiedActionResult | null> => {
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
