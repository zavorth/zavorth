'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Globe,
  Info,
  Loader2,
  LogIn,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from '@/shared/lib/icons';
import {
  LOCALE_ENDONYMS,
  RTL_LOCALES,
  SUPPORTED_LOCALES,
  getOnboardingCopy,
  resolveOnboardingLocale,
  tryResolveOnboardingLocale,
  type SupportedLocale,
} from '../onboardingI18n';
import type { OnboardingJourneyStepId, OnboardingJourneyStepStatus } from '../onboardingTypes';
import { useUnifiedOnboarding } from '../useUnifiedOnboarding';
import { ChannelsStep } from './ChannelsStep';
import { FirstMissionStep } from './FirstMissionStep';
import { InstallationStep } from './InstallationStep';
import { PersonalizationChatStep } from './PersonalizationChatStep';
import { ProfileStep } from './ProfileStep';
import { ProviderStep } from './ProviderStep';
import { SecurityStep } from './SecurityStep';
import { StatusBadge } from './StatusBadge';

const STEP_ORDER: readonly OnboardingJourneyStepId[] = [
  'installation',
  'profile',
  'provider',
  'security',
  'channels',
  'personalization',
  'first-mission',
];

export interface UnifiedOnboardingExperienceProps {
  modelPickerEndpoint?: string;
}

function readCookieLocale(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const cookies = document.cookie.split(';');
  for (const cookie of cookies) {
    const [rawName, ...rest] = cookie.trim().split('=');
    if (rawName === 'NEXT_LOCALE') {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

function persistLocaleToDocument(
  locale: SupportedLocale,
  isRtl: boolean,
  contentLocale: string = locale,
): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.lang = contentLocale;
  document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  document.cookie = `NEXT_LOCALE=${encodeURIComponent(locale)}; path=/; max-age=31536000; SameSite=Lax`;
}

export function UnifiedOnboardingExperience({
  modelPickerEndpoint = '/api/onboarding/model-picker',
}: UnifiedOnboardingExperienceProps) {
  const {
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
    deferStep,
    skipChannels,
    resetJourney,
    retryPendingMutation,
    dismissError,
  } = useUnifiedOnboarding({ modelPickerEndpoint });

  const [selectedLocale, setSelectedLocale] = useState<SupportedLocale>('en');
  const [hasManualLocaleChoice, setHasManualLocaleChoice] = useState<boolean>(false);
  const [localePreferenceReady, setLocalePreferenceReady] = useState<boolean>(false);
  const [optionsMenuOpen, setOptionsMenuOpen] = useState<boolean>(false);
  const [resetDialogOpen, setResetDialogOpen] = useState<boolean>(false);

  const stepButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const optionsMenuRef = useRef<HTMLDivElement | null>(null);
  const resetCancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const resetDialogRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const storedLocale =
      tryResolveOnboardingLocale(readCookieLocale()) ??
      (typeof document !== 'undefined'
        ? tryResolveOnboardingLocale(document.documentElement.lang)
        : null);
    if (storedLocale) {
      setHasManualLocaleChoice(true);
      setSelectedLocale(storedLocale);
    }
    setLocalePreferenceReady(true);
  }, []);

  useEffect(() => {
    if (localePreferenceReady && !hasManualLocaleChoice && snapshot?.locale) {
      setSelectedLocale(resolveOnboardingLocale(snapshot.locale));
    }
  }, [hasManualLocaleChoice, localePreferenceReady, snapshot?.locale]);

  const resolvedCopy = useMemo(() => getOnboardingCopy(selectedLocale), [selectedLocale]);

  useEffect(() => {
    if (localePreferenceReady) {
      persistLocaleToDocument(
        resolvedCopy.locale,
        resolvedCopy.isRtl,
        resolvedCopy.effectiveCopyLocale,
      );
    }
  }, [
    localePreferenceReady,
    resolvedCopy.locale,
    resolvedCopy.isRtl,
    resolvedCopy.effectiveCopyLocale,
  ]);

  useEffect(() => {
    if (!optionsMenuOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(event.target as Node)) {
        setOptionsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOptionsMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [optionsMenuOpen]);

  useEffect(() => {
    if (!resetDialogOpen) {
      return;
    }
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    headerRef.current?.setAttribute('inert', '');
    contentRef.current?.setAttribute('inert', '');
    resetCancelButtonRef.current?.focus();

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setResetDialogOpen(false);
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const focusable = Array.from(
        resetDialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || !resetDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      headerRef.current?.removeAttribute('inert');
      contentRef.current?.removeAttribute('inert');
      previouslyFocused?.focus();
    };
  }, [resetDialogOpen]);

  const handleLocaleChange = useCallback(
    (rawLocale: string) => {
      const canonical = tryResolveOnboardingLocale(rawLocale);
      if (!canonical || mutating || pendingRetry) {
        return;
      }
      setHasManualLocaleChoice(true);
      setSelectedLocale(canonical);
      persistLocaleToDocument(
        canonical,
        RTL_LOCALES.has(canonical),
        getOnboardingCopy(canonical).effectiveCopyLocale,
      );
      void refreshCatalog(false, canonical);
      if (snapshot?.startedAt && snapshot.locale !== canonical) {
        void startJourney({
          surface: 'web',
          locale: canonical,
        });
      }
    },
    [mutating, pendingRetry, refreshCatalog, snapshot, startJourney],
  );

  const handleStepKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let targetIndex: number | null = null;
    const nextIndex = (index + 1) % STEP_ORDER.length;
    const previousIndex = (index - 1 + STEP_ORDER.length) % STEP_ORDER.length;
    if (event.key === 'ArrowRight') {
      targetIndex = resolvedCopy.isRtl ? previousIndex : nextIndex;
    } else if (event.key === 'ArrowLeft') {
      targetIndex = resolvedCopy.isRtl ? nextIndex : previousIndex;
    } else if (event.key === 'ArrowDown') {
      targetIndex = nextIndex;
    } else if (event.key === 'ArrowUp') {
      targetIndex = previousIndex;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = STEP_ORDER.length - 1;
    }
    if (targetIndex !== null) {
      event.preventDefault();
      const targetStep = STEP_ORDER[targetIndex];
      if (targetStep !== 'installation' && !snapshot?.startedAt) {
        return;
      }
      setActiveStep(targetStep);
      stepButtonRefs.current[targetIndex]?.focus();
    }
  };

  const stepsById = useMemo(
    () => new Map(snapshot?.steps.map((s) => [s.id, s]) ?? []),
    [snapshot?.steps],
  );

  const selectedProfile = useMemo(
    () => catalog?.profiles.find((p) => p.id === selectedProfileId) ?? null,
    [catalog?.profiles, selectedProfileId],
  );

  const activeStepIndex = STEP_ORDER.indexOf(activeStep);
  const activeStepState = stepsById.get(activeStep);
  const activeStepMeta = resolvedCopy.steps[activeStep];

  const supportedLocalesList = catalog?.locales.supported ?? SUPPORTED_LOCALES;
  const localeEndonyms = catalog?.locales.endonyms ?? LOCALE_ENDONYMS;

  const handleConfirmReset = async () => {
    if (mutating || pendingRetry) {
      return;
    }
    setResetDialogOpen(false);
    dismissError();
    await resetJourney();
  };

  return (
    <main
      id="main-content"
      lang={resolvedCopy.effectiveCopyLocale}
      dir={resolvedCopy.isRtl ? 'rtl' : 'ltr'}
      data-model-picker-endpoint={modelPickerEndpoint}
      className="min-h-screen flex flex-col bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)]"
    >
      {/* Slim Single-Row Sticky Header */}
      <header ref={headerRef} className="sticky top-0 z-20 zv-onboarding-header-border bg-[var(--zv-alias-surface-canvas)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[580px] items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center min-w-0">
            <a
              href="/control"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--zv-alias-surface-raised)] hover:bg-[var(--zv-alias-surface-hover)] zv-onboarding-surface px-3 py-1.5 text-[12px] font-medium text-[var(--zv-alias-text-primary)] zv-onboarding-transition"
            >
              <ArrowRight
                size={13}
                className={resolvedCopy.isRtl ? '' : 'rotate-180'}
                aria-hidden={true}
              />
              <span>{resolvedCopy.shell.returnWorkspaceButton}</span>
            </a>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            <div className="relative inline-flex min-w-0 items-center rounded-xl bg-[var(--zv-alias-surface-raised)] hover:bg-[var(--zv-alias-surface-hover)] zv-onboarding-surface zv-onboarding-transition">
              <Globe
                size={13}
                className="pointer-events-none absolute start-2.5 text-[var(--zv-alias-text-muted)]"
                aria-hidden={true}
              />
              <select
                id="onboarding-locale-select"
                aria-label={resolvedCopy.shell.localeLabel}
                value={resolvedCopy.locale}
                disabled={mutating || Boolean(pendingRetry)}
                onChange={(event) => handleLocaleChange(event.target.value)}
                className="w-[112px] min-w-0 max-w-[136px] appearance-none bg-transparent py-1.5 ps-7 pe-6 text-[12px] font-medium text-[var(--zv-alias-text-primary)] cursor-pointer sm:w-auto focus:outline-none"
              >
                {supportedLocalesList.map((loc) => (
                  <option key={loc} value={loc}>
                    {localeEndonyms[loc] ?? loc}
                    {RTL_LOCALES.has(loc) ? ` (${resolvedCopy.shell.rtlBadge})` : ''}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={12}
                className="pointer-events-none absolute end-2 text-[var(--zv-alias-text-muted)]"
                aria-hidden={true}
              />
            </div>

            <div ref={optionsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setOptionsMenuOpen((prev) => !prev)}
                aria-expanded={optionsMenuOpen}
                aria-haspopup="menu"
                aria-label={resolvedCopy.shell.optionsMenuLabel}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--zv-alias-surface-raised)] hover:bg-[var(--zv-alias-surface-hover)] zv-onboarding-surface px-3 py-1.5 text-[12px] font-medium text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
              >
                <SlidersHorizontal size={13} aria-hidden={true} />
                <span>{resolvedCopy.shell.optionsMenuLabel}</span>
              </button>

              {optionsMenuOpen && (
                <div
                  role="menu"
                  aria-label={resolvedCopy.shell.optionsMenuLabel}
                  className="zv-onboarding-bubble-enter absolute end-0 mt-1.5 w-48 rounded-2xl bg-[var(--zv-alias-surface-overlay)] zv-onboarding-surface p-1.5 shadow-[var(--zv-alias-shadow-xl)] z-30 space-y-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOptionsMenuOpen(false);
                      dismissError();
                      void refresh();
                    }}
                    disabled={loading || mutating || Boolean(pendingRetry)}
                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-start text-[12px] text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-40 zv-onboarding-transition cursor-pointer"
                  >
                    <RefreshCw
                      size={14}
                      className={loading ? 'animate-spin motion-reduce:animate-none' : 'text-[var(--zv-alias-text-secondary)]'}
                      aria-hidden={true}
                    />
                    <span>{resolvedCopy.shell.refreshButton}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOptionsMenuOpen(false);
                      setResetDialogOpen(true);
                    }}
                    disabled={loading || mutating || Boolean(pendingRetry)}
                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-start text-[12px] text-[var(--zv-alias-text-danger)] hover:bg-[var(--zv-alias-danger-soft)] disabled:opacity-40 zv-onboarding-transition cursor-pointer"
                  >
                    <RotateCcw size={14} aria-hidden={true} />
                    <span>{resolvedCopy.shell.resetButton}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Centered Single Focal Stage */}
      <div ref={contentRef} className="mx-auto w-full max-w-[580px] flex-1 px-6 py-8 space-y-6">
        {snapshot && (
          <div className="sr-only">
            <StatusBadge variant="journey" status={snapshot.status} copy={resolvedCopy} />
            <span>
              {resolvedCopy.shell.revisionLabel} #{snapshot.revision}
            </span>
          </div>
        )}
        {resolvedCopy.locale !== 'en' && !resolvedCopy.isFallbackTranslation && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl zv-onboarding-surface-subtle px-3.5 py-2 text-[12px] text-[var(--zv-alias-text-secondary)]"
          >
            <bdi dir="auto">{resolvedCopy.shell.catalogContentNotice}</bdi>
          </div>
        )}

        {/* Inline Replay Strip (suppresses duplicate success alerts) */}
        {lastMutationOutcome?.replayed && !error && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-lg border border-[var(--zv-alias-border-info)] bg-[var(--zv-alias-info-soft)] px-3 py-2 text-[12px] text-[var(--zv-alias-text-info)]"
          >
            <Info size={14} className="shrink-0" aria-hidden={true} />
            <span>
              {resolvedCopy.idempotentReplay.title} — {resolvedCopy.idempotentReplay.message}
            </span>
          </div>
        )}

        {/* Inline Error Strip */}
        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-[var(--zv-alias-border-danger)] bg-[var(--zv-alias-danger-soft)] px-3.5 py-2.5 text-[12px]"
          >
            <div className="flex items-start gap-2 text-[var(--zv-alias-text-danger)]">
              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden={true} />
              <div className="space-y-0.5">
                <div className="font-medium">
                  {error.kind === 'auth'
                    ? error.status === 403
                      ? resolvedCopy.errors.auth.forbiddenTitle
                      : resolvedCopy.errors.auth.unauthenticatedTitle
                    : error.kind === 'validation'
                      ? resolvedCopy.errors.validation.title
                      : error.kind === 'conflict'
                        ? error.code === 'ONBOARDING_IDEMPOTENCY_CONFLICT'
                          ? resolvedCopy.errors.conflict.idempotencyTitle
                          : resolvedCopy.errors.conflict.title
                        : error.kind === 'network'
                          ? resolvedCopy.errors.network.title
                          : resolvedCopy.errors.internal.title}
                </div>
                <p className="text-[var(--zv-alias-text-primary)]">
                  {error.kind === 'auth'
                    ? error.status === 403
                      ? resolvedCopy.errors.auth.forbiddenMessage
                      : resolvedCopy.errors.auth.unauthenticatedMessage
                    : error.kind === 'conflict'
                      ? error.code === 'ONBOARDING_IDEMPOTENCY_CONFLICT'
                        ? resolvedCopy.errors.conflict.idempotencyMessage
                        : resolvedCopy.errors.conflict.message
                      : error.kind === 'network'
                        ? resolvedCopy.errors.network.message
                        : error.kind === 'internal'
                          ? resolvedCopy.errors.internal.message
                          : error.code === 'ONBOARDING_CREDENTIAL_REJECTED'
                            ? resolvedCopy.errors.validation.credentialRejectedMessage
                            : resolvedCopy.errors.validation.message}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {error.kind === 'auth' && (
                <a
                  href="/login"
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--zv-alias-accent-solid)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--zv-alias-text-on-brand)] hover:bg-[var(--zv-alias-accent-hover)]"
                >
                  <LogIn size={12} aria-hidden={true} />
                  <span>{resolvedCopy.shell.loginLinkLabel}</span>
                </a>
              )}

              {(error.kind === 'network' ||
                error.kind === 'internal' ||
                (error.kind === 'conflict' && error.code === 'ONBOARDING_REVISION_CONFLICT')) && (
                <button
                  type="button"
                  onClick={() => {
                    if (pendingRetry) {
                      void retryPendingMutation();
                    } else {
                      void refresh();
                    }
                  }}
                  disabled={mutating || loading}
                  className="rounded-md border border-[var(--zv-alias-border-default)] bg-[var(--zv-alias-surface-raised)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] cursor-pointer"
                >
                  {error.kind === 'network'
                    ? resolvedCopy.errors.network.actionLabel
                    : error.kind === 'conflict'
                      ? resolvedCopy.errors.conflict.actionLabel
                      : resolvedCopy.errors.internal.actionLabel}
                </button>
              )}

              <button
                type="button"
                onClick={dismissError}
                aria-label={resolvedCopy.shell.dismissLabel}
                className="rounded-md p-1 text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] cursor-pointer"
              >
                <X size={13} aria-hidden={true} />
              </button>
            </div>
          </div>
        )}

        {/* Loading / Empty Catalog / 7-Step Flow */}
        {loading && !snapshot ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center py-20 gap-3 text-[13px] text-[var(--zv-alias-text-muted)]"
          >
            <Loader2
              size={20}
              className="animate-spin text-[var(--zv-alias-text-accent)] motion-reduce:animate-none"
              aria-hidden={true}
            />
            <span>{resolvedCopy.shell.loading}</span>
          </div>
        ) : !catalog ? (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
            <AlertTriangle
              size={22}
              className="text-[var(--zv-alias-text-warning)]"
              aria-hidden={true}
            />
            <div className="space-y-1">
              <h2 className="text-[15px] font-medium text-[var(--zv-alias-text-primary)]">
                {resolvedCopy.shell.emptyCatalogTitle}
              </h2>
              <p className="text-[13px] text-[var(--zv-alias-text-muted)]">
                {resolvedCopy.shell.emptyCatalogMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void refresh();
              }}
              className="rounded-lg bg-[var(--zv-alias-accent-solid)] px-4 py-2 text-[12.5px] font-medium text-[var(--zv-alias-text-on-brand)] hover:bg-[var(--zv-alias-accent-hover)] cursor-pointer"
            >
              {resolvedCopy.shell.refreshButton}
            </button>
          </div>
        ) : (
          <>
            {/* Monochrome Hairline 7-Step Progress Bar + Subtle Pill Dots */}
            <nav aria-label={resolvedCopy.shell.stepRailAriaLabel} className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[12px] font-medium text-[var(--zv-alias-text-muted)] shrink-0">
                    {activeStepIndex + 1} / {STEP_ORDER.length}
                  </span>
                  <span className="text-[12px] text-[var(--zv-alias-text-muted)]" aria-hidden={true}>
                    ·
                  </span>
                  <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)] truncate">
                    {activeStepMeta.title}
                  </span>
                </div>
                <span className="sr-only">
                  {
                    resolvedCopy.stepStatuses[
                      activeStep === 'installation' && !snapshot?.startedAt
                        ? 'pending'
                        : activeStepState?.status ?? 'pending'
                    ].label
                  }
                </span>
              </div>

              <div
                aria-hidden={true}
                className="h-[2px] w-full overflow-hidden rounded-full zv-onboarding-progress-track"
              >
                <div
                  className={`zv-onboarding-progress-fill zv-progress-step-${Math.min(7, Math.max(1, activeStepIndex + 1))}`}
                />
              </div>

              <div className="flex items-center justify-center gap-1.5 pt-0.5">
                {STEP_ORDER.map((stepId, index) => {
                  const backendStep = stepsById.get(stepId);
                  const status: OnboardingJourneyStepStatus =
                    stepId === 'installation' && !snapshot?.startedAt
                      ? 'pending'
                      : backendStep?.status ?? 'pending';
                  const isActive = stepId === activeStep;
                  const stepTitle = resolvedCopy.steps[stepId].title;
                  const statusLabel = resolvedCopy.stepStatuses[status].label;

                  const toneClass = isActive
                    ? 'zv-onboarding-pill-dot-active'
                    : status === 'done' || status === 'deferred' || status === 'skipped'
                      ? 'zv-onboarding-pill-dot-done hover:opacity-80'
                      : 'zv-onboarding-progress-track hover:opacity-80';

                  return (
                    <button
                      key={stepId}
                      ref={(element) => {
                        stepButtonRefs.current[index] = element;
                      }}
                      type="button"
                      disabled={stepId !== 'installation' && !snapshot?.startedAt}
                      onClick={() => setActiveStep(stepId)}
                      onKeyDown={(event) => handleStepKeyDown(event, index)}
                      aria-current={isActive ? 'step' : undefined}
                      aria-label={`${index + 1}. ${stepTitle} — ${statusLabel}`}
                      title={`${index + 1}. ${stepTitle} (${statusLabel})`}
                      className={`h-1.5 flex-1 max-w-[40px] rounded-full zv-onboarding-transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${toneClass}`}
                    >
                      <span className="sr-only">
                        {index + 1}. {stepTitle} ({statusLabel})
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* Active Step Stage */}
            <div key={activeStep} className="zv-onboarding-stage-enter pt-1">
              {activeStep === 'installation' && (
                <InstallationStep
                  snapshot={snapshot}
                  step={stepsById.get('installation')}
                  scope={scope}
                  copy={resolvedCopy}
                  mutating={mutating || Boolean(pendingRetry)}
                  onStartJourney={startJourney}
                  onContinue={() => setActiveStep('profile')}
                />
              )}

              {activeStep === 'profile' && (
                <ProfileStep
                  profiles={catalog.profiles}
                  selectedProfileId={selectedProfileId}
                  step={stepsById.get('profile')}
                  copy={resolvedCopy}
                  mutating={mutating || Boolean(pendingRetry)}
                  onSelectProfile={selectProfile}
                  onContinue={() => setActiveStep('provider')}
                />
              )}

              {activeStep === 'provider' && (
                <ProviderStep
                  providers={catalog.providers}
                  snapshot={snapshot}
                  step={stepsById.get('provider')}
                  modelPicker={modelPicker}
                  modelCatalog={catalog.modelCatalog}
                  copy={resolvedCopy}
                  mutating={mutating || Boolean(pendingRetry)}
                  onSaveProviderDraft={saveProviderDraft}
                  onApplyStep={applyStep}
                  onSyncCatalog={() => refreshCatalog(true)}
                  onDefer={() => deferStep('provider')}
                  onContinue={() => setActiveStep('security')}
                />
              )}

              {activeStep === 'security' && (
                <SecurityStep
                  presets={catalog.securityPresets}
                  snapshot={snapshot}
                  step={stepsById.get('security')}
                  copy={resolvedCopy}
                  mutating={mutating || Boolean(pendingRetry)}
                  onSaveSecurityDraft={saveSecurityDraft}
                  onApplyStep={applyStep}
                  onContinue={() => setActiveStep('channels')}
                />
              )}

              {activeStep === 'channels' && (
                <ChannelsStep
                  channels={catalog.channels}
                  selectedProfile={selectedProfile}
                  snapshot={snapshot}
                  step={stepsById.get('channels')}
                  copy={resolvedCopy}
                  mutating={mutating || Boolean(pendingRetry)}
                  onSaveChannelsDraft={saveChannelsDraft}
                  onApplyStep={applyStep}
                  onDefer={() => deferStep('channels')}
                  onSkip={skipChannels}
                  onContinue={() => setActiveStep('personalization')}
                />
              )}

              {activeStep === 'personalization' && (
                <PersonalizationChatStep
                  snapshot={snapshot}
                  step={stepsById.get('personalization')}
                  copy={resolvedCopy}
                  mutating={mutating || Boolean(pendingRetry)}
                  onSavePersonalizationDraft={savePersonalizationDraft}
                  onApplyStep={applyStep}
                  onContinue={() => setActiveStep('first-mission')}
                />
              )}

              {activeStep === 'first-mission' && (
                <FirstMissionStep
                  templates={catalog.missionTemplates}
                  selectedProfile={selectedProfile}
                  snapshot={snapshot}
                  step={stepsById.get('first-mission')}
                  copy={resolvedCopy}
                  mutating={mutating || Boolean(pendingRetry)}
                  refreshing={loading}
                  onSaveFirstMissionDraft={saveFirstMissionDraft}
                  onExecuteFirstMission={executeFirstMission}
                  onRefresh={refresh}
                />
              )}
            </div>
          </>
        )}
      </div>

      {/* Reset Confirmation Dialog */}
      {resetDialogOpen &&
        (() => {
          const dialogNode = (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="onboarding-reset-dialog-title"
              aria-describedby="onboarding-reset-dialog-description"
              className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--zv-alias-scrim)] p-4 backdrop-blur-xs"
            >
              <div ref={resetDialogRef} className="zv-onboarding-modal-in w-full max-w-sm rounded-2xl border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-overlay)] p-5 shadow-[var(--zv-alias-shadow-xl)] space-y-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    size={18}
                    className="mt-0.5 shrink-0 text-[var(--zv-alias-text-warning)]"
                    aria-hidden={true}
                  />
                  <div className="space-y-1.5 text-start">
                    <h2
                      id="onboarding-reset-dialog-title"
                      className="text-[14.5px] font-medium text-[var(--zv-alias-text-primary)]"
                    >
                      {resolvedCopy.resetDialog.title}
                    </h2>
                    <p
                      id="onboarding-reset-dialog-description"
                      className="text-[12.5px] leading-relaxed text-[var(--zv-alias-text-secondary)]"
                    >
                      {resolvedCopy.resetDialog.description}
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    ref={resetCancelButtonRef}
                    type="button"
                    onClick={() => setResetDialogOpen(false)}
                    className="rounded-lg border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-raised)] px-3.5 py-1.5 text-[12.5px] text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] cursor-pointer"
                  >
                    {resolvedCopy.resetDialog.cancelLabel}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void handleConfirmReset();
                    }}
                    disabled={mutating || Boolean(pendingRetry)}
                    className="rounded-lg bg-[var(--zv-alias-danger-solid)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--zv-alias-text-on-brand)] hover:bg-[var(--zv-alias-danger-hover)] disabled:opacity-50 cursor-pointer"
                  >
                    {resolvedCopy.resetDialog.confirmLabel}
                  </button>
                </div>
              </div>
            </div>
          );
          return typeof document !== 'undefined' && document.body
            ? createPortal(dialogNode, document.body)
            : dialogNode;
        })()}
    </main>
  );
}
