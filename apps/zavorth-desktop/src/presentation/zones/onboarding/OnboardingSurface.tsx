import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@nanostores/react';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconArrowLeft,
  IconChevronDown,
  IconDots,
  IconGlobe,
  IconInfoCircle,
  IconLoader2,
  IconRefresh,
  IconRotate2,
  IconX,
} from '@tabler/icons-react';
import {
  LOCALE_ENDONYMS,
  SUPPORTED_LOCALES,
  getOnboardingCopy,
  isRtlOnboardingLocale,
  resolveLocale,
  resolveOnboardingLocale,
  type SupportedLocale,
} from '@/core/onboarding/onboardingI18n';
import { localeOverridesStore, localeStore, setLocale } from '@/core/i18n/LocaleBus';
import { useUnifiedOnboarding } from '@/core/onboarding/useUnifiedOnboarding';
import type {
  OnboardingPersonalizationAnswers,
  OnboardingProfileId,
} from '@/core/onboarding/onboardingTypes';
import { applyAudienceProfile } from '@/core/settings/DesktopPreferencesBus';
import { openSettings } from '@/core/settings/SettingsBus';
import { startGuidedTourIfEligible } from '@/core/shell/guidedTourStore';
import { $providersList } from '@/core/providers/ProvidersBus';
import { OnboardingStepRail } from './OnboardingStepRail';
import { OnboardingHero } from './OnboardingHero';
import { QuickStepRail, type QuickStepId } from './QuickStepRail';
import { StatusPill } from './StatusPill';
import { ChannelsStep } from './steps/ChannelsStep';
import { FirstMissionStep } from './steps/FirstMissionStep';
import { IdentityStep } from './steps/IdentityStep';
import { InstallationStep } from './steps/InstallationStep';
import { PersonalizationChatStep } from './steps/PersonalizationChatStep';
import { ProfileStep } from './steps/ProfileStep';
import { ProviderStep } from './steps/ProviderStep';
import { QuickConnectStep } from './steps/QuickConnectStep';
import { QuickMissionStep } from './steps/QuickMissionStep';
import { SecurityStep } from './steps/SecurityStep';
import { ConversationalOnboardingView } from './ConversationalOnboardingView';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';
import './onboarding.css';

export interface OnboardingSurfaceProps {
  readonly onNavigateBack?: () => void;
  readonly className?: string;
  readonly baseUrl?: string;
  /**
   * `quick` is the three-step first-run path. `full` keeps the seven-step
   * journey for operators who want to decide profile, security and channels
   * up front.
   */
  readonly variant?: 'quick' | 'full';
}

export const OnboardingSurface: React.FC<OnboardingSurfaceProps> = ({
  onNavigateBack,
  className = '',
  baseUrl,
  variant = 'quick',
}) => {
  const t = useLocaleTranslator();
  const [onboardingUiStyle, setOnboardingUiStyle] = useState<'steps' | 'chat'>('steps');
  const registeredProviders = useStore($providersList);

  const {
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
  } = useUnifiedOnboarding({ baseUrl, defaultSurface: 'desktop' });

  const desktopLocale = useStore(localeStore);
  const localeOverrides = useStore(localeOverridesStore);

  const [selectedLocale, setSelectedLocale] = useState<SupportedLocale>(() => {
    if (desktopLocale) {
      return resolveOnboardingLocale(desktopLocale);
    }
    if (typeof document !== 'undefined' && document.documentElement.lang) {
      return resolveOnboardingLocale(document.documentElement.lang);
    }
    return 'en';
  });
  const [hasManualLocaleChoice, setHasManualLocaleChoice] = useState<boolean>(false);
  const [optionsMenuOpen, setOptionsMenuOpen] = useState<boolean>(false);
  const [resetDialogOpen, setResetDialogOpen] = useState<boolean>(false);
  const [welcomeVisible, setWelcomeVisible] = useState<boolean>(false);
  const [welcomeExiting, setWelcomeExiting] = useState<boolean>(false);
  const [welcomeDecodedChars, setWelcomeDecodedChars] = useState<number>(0);
  const [welcomeScrambleTick, setWelcomeScrambleTick] = useState<number>(0);
  const resetCancelRef = useRef<HTMLButtonElement | null>(null);
  const optionsMenuRef = useRef<HTMLDivElement | null>(null);
  const welcomeTimerRef = useRef<number | null>(null);
  const welcomeExitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!optionsMenuOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(event.target as Node)) {
        setOptionsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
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
    if (!hasManualLocaleChoice) {
      setSelectedLocale(resolveOnboardingLocale(desktopLocale));
    }
  }, [desktopLocale, hasManualLocaleChoice]);

  useEffect(() => {
    if (!hasManualLocaleChoice && snapshot?.startedAt && snapshot.locale) {
      setSelectedLocale(resolveOnboardingLocale(snapshot.locale));
    }
  }, [hasManualLocaleChoice, snapshot?.locale, snapshot?.startedAt]);

  const effectiveLocale = selectedLocale;
  const activeLocaleOverrides = localeOverrides[resolveLocale(effectiveLocale)];
  const copy = useMemo(
    () => getOnboardingCopy(effectiveLocale, activeLocaleOverrides),
    [effectiveLocale, activeLocaleOverrides],
  );

  useEffect(() => {
    if (!resetDialogOpen) {
      return;
    }
    resetCancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setResetDialogOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resetDialogOpen]);

  const handleLocaleChange = useCallback(
    (rawLocale: string) => {
      const canonical = resolveOnboardingLocale(rawLocale);
      setHasManualLocaleChoice(true);
      setSelectedLocale(canonical);
      void setLocale(resolveLocale(canonical)).catch(() => {
        // Locale persistence errors in headless or browser preview should not block the UI switch.
      });
      void refreshCatalog(false, canonical);
      if (snapshot && snapshot.locale !== canonical && !mutating) {
        dismissError();
        void startJourney({
          surface: snapshot.surface ?? 'desktop',
          locale: canonical,
        });
      }
    },
    [dismissError, mutating, refreshCatalog, snapshot, startJourney],
  );

  const stepsById = useMemo(
    () => new Map(snapshot?.steps.map((s) => [s.id, s]) ?? []),
    [snapshot?.steps],
  );
  const selectedProfile = useMemo(
    () => catalog?.profiles.find((p) => p.id === selectedProfileId) ?? null,
    [catalog?.profiles, selectedProfileId],
  );

  const localeEndonyms: Record<string, string> = catalog?.locales.endonyms ?? LOCALE_ENDONYMS;
  const supportedLocalesList = useMemo(() => {
    const raw = catalog?.locales.supported ?? SUPPORTED_LOCALES;
    return Array.from(new Set(raw.map((loc) => resolveOnboardingLocale(loc))));
  }, [catalog?.locales.supported]);

  const [quickStep, setQuickStep] = useState<QuickStepId>('connect');

  useEffect(() => {
    if (variant !== 'quick' || !snapshot || snapshot.firstMissionReceipt) return;
    if (snapshot.personalization?.ready) {
      setQuickStep('mission');
      return;
    }
    const providerStep = snapshot.steps.find((step) => step.id === 'provider');
    const providerSettled =
      Boolean(snapshot.provider?.ready) ||
      providerStep?.status === 'done' ||
      providerStep?.status === 'deferred' ||
      providerStep?.status === 'skipped';
    if (providerSettled) {
      setQuickStep('identity');
    }
  }, [
    snapshot,
    snapshot?.firstMissionReceipt,
    snapshot?.personalization?.ready,
    snapshot?.provider?.ready,
    variant,
  ]);

  const quickStepLabels = useMemo(
    () => ({
      connect: copy.steps.provider.title,
      identity: copy.steps.personalization.title,
      mission: copy.steps['first-mission'].title,
    }),
    [copy],
  );

  const handleSelectUnifiedProfile = async (
    profileId: OnboardingProfileId,
  ): Promise<unknown> => {
    void applyAudienceProfile(profileId, true);
    return selectProfile(profileId);
  };

  const handleQuickStart = async (): Promise<void> => {
    await startJourney({ surface: snapshot?.surface ?? 'desktop', locale: copy.locale });
  };

  const handleQuickConnect = async (
    providerId: string,
    modelId: string | null,
    credential?: string,
  ): Promise<unknown> => {
    const saved = await saveProviderDraft(providerId, modelId);
    if (!saved) return null;
    const result = await applyStep({
      step: 'provider',
      providerId,
      modelId,
      ...(credential ? { credential } : {}),
    });
    if (result) setQuickStep('identity');
    return result;
  };

  const handleQuickDeferProvider = async (): Promise<unknown> => {
    const result = await deferStep('provider');
    if (result) setQuickStep('identity');
    return result;
  };

  const handleQuickIdentity = async (
    answers: OnboardingPersonalizationAnswers,
  ): Promise<unknown> => {
    const saved = await savePersonalizationDraft(answers);
    if (!saved) return null;
    const result = await applyStep({ step: 'personalization', answers });
    if (result) setQuickStep('mission');
    return result;
  };

  const finalizeOnboardingExit = useCallback(() => {
    if (welcomeTimerRef.current !== null) {
      window.clearTimeout(welcomeTimerRef.current);
      welcomeTimerRef.current = null;
    }
    if (welcomeExitTimerRef.current !== null) {
      window.clearTimeout(welcomeExitTimerRef.current);
      welcomeExitTimerRef.current = null;
    }
    setWelcomeExiting(false);
    setWelcomeVisible(false);
    onNavigateBack?.();
    startGuidedTourIfEligible();
  }, [onNavigateBack]);

  useEffect(() => {
    return () => {
      if (welcomeTimerRef.current !== null) {
        window.clearTimeout(welcomeTimerRef.current);
      }
      if (welcomeExitTimerRef.current !== null) {
        window.clearTimeout(welcomeExitTimerRef.current);
      }
    };
  }, []);

  /**
   * The hand-off out of onboarding.
   *
   * Shows a minimal text-decode welcome transition before revealing the workspace
   * and starting the guided tour.
   */
  const completeOnboarding = useCallback(() => {
    setWelcomeExiting(false);
    setWelcomeDecodedChars(0);
    setWelcomeScrambleTick(0);
    setWelcomeVisible(true);
    if (welcomeTimerRef.current !== null) {
      window.clearTimeout(welcomeTimerRef.current);
    }
    if (welcomeExitTimerRef.current !== null) {
      window.clearTimeout(welcomeExitTimerRef.current);
    }
    welcomeExitTimerRef.current = window.setTimeout(() => {
      setWelcomeExiting(true);
    }, 2050);
    welcomeTimerRef.current = window.setTimeout(() => {
      finalizeOnboardingExit();
    }, 2480);
  }, [finalizeOnboardingExit]);

  const handleQuickMission = async (templateId: string): Promise<unknown> => {
    const saved = await saveFirstMissionDraft(templateId);
    if (!saved) return null;
    const result = await executeFirstMission(templateId);
    if (result) completeOnboarding();
    return result;
  };

  const handleQuickSayHi = async (): Promise<unknown> => {
    const result = await deferStep('first-mission');
    if (result) completeOnboarding();
    return result;
  };

  const handleConfirmReset = async () => {
    setResetDialogOpen(false);
    await resetJourney();
  };

  const welcomeEyebrowText = t('onboarding.welcome.title');
  const welcomeBrandText = 'Zavorth';

  useEffect(() => {
    if (!welcomeVisible) {
      return;
    }
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setWelcomeDecodedChars(welcomeBrandText.length);
      return;
    }
    const start = Date.now();
    const durationMs = 740;
    const interval = window.setInterval(() => {
      const progress = Math.min(1, (Date.now() - start) / durationMs);
      const decoded = Math.floor(progress * welcomeBrandText.length);
      setWelcomeDecodedChars(decoded);
      setWelcomeScrambleTick((tick) => tick + 1);
      if (progress >= 1) {
        window.clearInterval(interval);
      }
    }, 36);
    return () => window.clearInterval(interval);
  }, [welcomeVisible]);

  return (
    <div
      lang={copy.locale}
      dir={copy.isRtl ? 'rtl' : 'ltr'}
      data-onboarding-surface=""
      className={`flex flex-col min-h-0 overflow-y-auto bg-zv-canvas text-zv-primary select-text ${className}`}
    >
      {/* Slim Single-Row Sticky Header */}
      <header className="sticky top-0 z-20 zv-onboarding-header-border bg-zv-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[580px] items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center min-w-0">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zv-raised hover:bg-zv-hover zv-onboarding-surface px-3 py-1.5 text-[12px] font-medium text-zv-primary zv-onboarding-transition cursor-pointer"
              >
                <IconArrowLeft
                  size={14}
                  className={copy.isRtl ? 'rotate-180' : ''}
                  aria-hidden={true}
                />
                <span>{copy.shell.returnWorkspaceButton}</span>
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            <div className="relative inline-flex min-w-0 items-center rounded-xl bg-zv-raised hover:bg-zv-hover zv-onboarding-surface zv-onboarding-transition">
              <IconGlobe
                size={13}
                className="pointer-events-none absolute start-2.5 text-zv-muted"
                aria-hidden={true}
              />
              <select
                aria-label={copy.shell.localeLabel}
                value={copy.locale}
                onChange={(event) => handleLocaleChange(event.target.value)}
                className="w-[112px] min-w-0 max-w-[136px] appearance-none bg-transparent py-1.5 ps-7 pe-6 text-[12px] font-medium text-zv-primary cursor-pointer sm:w-auto focus:outline-none"
              >
                {supportedLocalesList.map((loc) => (
                  <option key={loc} value={loc}>
                    {LOCALE_ENDONYMS[loc] ?? localeEndonyms[loc] ?? loc}
                    {isRtlOnboardingLocale(loc) ? ` (${copy.shell.rtlBadge})` : ''}
                  </option>
                ))}
              </select>
              <IconChevronDown
                size={12}
                className="pointer-events-none absolute end-2 text-zv-muted"
                aria-hidden={true}
              />
            </div>

            <div ref={optionsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setOptionsMenuOpen((prev) => !prev)}
                aria-expanded={optionsMenuOpen}
                aria-haspopup="menu"
                aria-label={copy.shell.optionsMenuLabel}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zv-raised hover:bg-zv-hover zv-onboarding-surface px-3 py-1.5 text-[12px] font-medium text-zv-primary zv-onboarding-transition cursor-pointer"
              >
                <IconDots size={14} aria-hidden={true} />
                <span>{copy.shell.optionsMenuLabel}</span>
              </button>

              {optionsMenuOpen && (
                <div
                  role="menu"
                  aria-label={copy.shell.optionsMenuLabel}
                  className="zv-onboarding-bubble-enter absolute end-0 mt-1.5 w-48 rounded-2xl bg-zv-overlay zv-onboarding-surface p-1.5 shadow-zv-xl z-30 space-y-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOptionsMenuOpen(false);
                      void refresh();
                    }}
                    disabled={loading || mutating}
                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-start text-[12px] text-zv-primary hover:bg-zv-hover disabled:opacity-40 zv-onboarding-transition cursor-pointer"
                  >
                    <IconRefresh
                      size={14}
                      className={loading ? 'animate-spin' : 'text-zv-secondary'}
                      aria-hidden={true}
                    />
                    <span>{copy.shell.refreshButton}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOptionsMenuOpen(false);
                      setResetDialogOpen(true);
                    }}
                    disabled={loading || mutating}
                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-start text-[12px] text-zv-danger hover:bg-zv-danger-soft disabled:opacity-40 zv-onboarding-transition cursor-pointer"
                  >
                    <IconRotate2 size={14} aria-hidden={true} />
                    <span>{copy.shell.resetButton}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Centered Single Focal Stage */}
      <div className="mx-auto w-full max-w-[580px] flex-1 px-6 py-8 space-y-6">
        {snapshot && (
          <div className="sr-only">
            <StatusPill variant="journey" status={snapshot.status} copy={copy} />
          </div>
        )}
        {/* Inline Replay Strip */}
        {lastMutationOutcome?.replayed && !error && (
          <div
            role="status"
            aria-live="polite"
            className="zv-onboarding-soft-enter flex items-center gap-2 rounded-lg border border-zv-line-info bg-zv-info-soft px-3 py-2 text-[12px] text-zv-info"
          >
            <IconInfoCircle size={14} className="shrink-0" aria-hidden={true} />
            <span>
              {copy.idempotentReplay.title} — {copy.idempotentReplay.message}
            </span>
          </div>
        )}

        {/* Inline Error Strip */}
        {error && (
          <div
            role="alert"
            className="zv-onboarding-soft-enter flex items-start justify-between gap-3 rounded-lg border border-zv-line-danger bg-zv-danger-soft px-3.5 py-2.5 text-[12px]"
          >
            <div className="flex items-start gap-2 text-zv-danger">
              <IconAlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden={true} />
              <div className="space-y-0.5">
                <div className="font-medium">
                  {error.kind === 'auth'
                    ? error.status === 403
                      ? copy.errors.auth.forbiddenTitle
                      : copy.errors.auth.unauthenticatedTitle
                    : error.kind === 'validation'
                      ? copy.errors.validation.title
                      : error.kind === 'conflict'
                        ? error.code === 'ONBOARDING_IDEMPOTENCY_CONFLICT'
                          ? copy.errors.conflict.idempotencyTitle
                          : copy.errors.conflict.title
                        : error.kind === 'network'
                          ? copy.errors.network.title
                          : copy.errors.internal.title}
                </div>
                <p className="text-zv-primary">
                  {error.kind === 'auth'
                    ? error.status === 403
                      ? copy.errors.auth.forbiddenMessage
                      : copy.errors.auth.unauthenticatedMessage
                    : error.kind === 'conflict'
                      ? error.code === 'ONBOARDING_IDEMPOTENCY_CONFLICT'
                        ? copy.errors.conflict.idempotencyMessage
                        : copy.errors.conflict.message
                      : error.kind === 'network'
                        ? copy.errors.network.message
                        : error.kind === 'internal'
                          ? copy.errors.internal.message
                          : error.code === 'ONBOARDING_CREDENTIAL_REJECTED'
                            ? copy.errors.validation.credentialRejectedMessage
                            : copy.errors.validation.message}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(error.kind === 'network' || error.kind === 'internal') && (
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
                  className="rounded-md border border-zv-line bg-zv-raised px-2.5 py-1 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  {error.kind === 'network'
                    ? copy.errors.network.actionLabel
                    : copy.errors.internal.actionLabel}
                </button>
              )}
              {error.kind === 'conflict' && (
                <button
                  type="button"
                  onClick={() => {
                    void refresh();
                  }}
                  disabled={loading}
                  className="rounded-md border border-zv-line bg-zv-raised px-2.5 py-1 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  {copy.errors.conflict.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={dismissError}
                aria-label={copy.shell.dismissLabel}
                className="rounded-md p-1 text-zv-muted hover:text-zv-primary cursor-pointer"
              >
                <IconX size={13} aria-hidden={true} />
              </button>
            </div>
          </div>
        )}

        {/* Loading State */}
        {loading && !snapshot ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center py-20 gap-3 text-[13px] text-zv-muted"
          >
            <IconLoader2 size={20} className="animate-spin text-zv-accent" aria-hidden={true} />
            <span>{copy.shell.loading}</span>
          </div>
        ) : !catalog ? (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
            <IconAlertTriangle size={22} className="text-zv-warning" aria-hidden={true} />
            <div className="space-y-1">
              <h2 className="text-[15px] font-medium text-zv-primary">
                {copy.shell.emptyCatalogTitle}
              </h2>
              <p className="text-[13px] text-zv-muted">{copy.shell.emptyCatalogMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                void refresh();
              }}
              className="rounded-lg bg-zv-accent-solid px-4 py-2 text-[12.5px] font-medium text-zv-on-brand hover:bg-zv-accent-hover cursor-pointer"
            >
              {copy.shell.refreshButton}
            </button>
          </div>
        ) : variant === 'quick' ? (
          <>
            <div className="flex justify-center pb-2">
              <div className="inline-flex items-center rounded-full border border-zv-line bg-zv-surface/80 p-0.5 text-[11.5px]">
                <button
                  type="button"
                  data-testid="onboarding-mode-steps"
                  onClick={() => setOnboardingUiStyle('steps')}
                  className={`px-3 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                    onboardingUiStyle === 'steps'
                      ? 'bg-zv-primary text-zv-canvas'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {t('onboarding.chat.modeSteps')}
                </button>
                <button
                  type="button"
                  data-testid="onboarding-mode-chat"
                  onClick={() => setOnboardingUiStyle('chat')}
                  className={`px-3 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                    onboardingUiStyle === 'chat'
                      ? 'bg-zv-primary text-zv-canvas'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {t('onboarding.chat.modeChat')}
                </button>
              </div>
            </div>

            {onboardingUiStyle === 'chat' ? (
              <ConversationalOnboardingView
                providers={(() => {
                  const seen = new Set(catalog.providers.map((p) => p.id.toLowerCase()));
                  const extras = registeredProviders
                    .filter((p) => !seen.has(p.id.toLowerCase()))
                    .map((p) => ({
                      id: p.id,
                      name: p.name,
                      configured: p.enabled && p.credentialState === 'present',
                      selectableInDraft: true,
                    }));
                  return [...catalog.providers, ...extras];
                })()}
                selectedProfileId={selectedProfileId}
                mutating={mutating}
                onSelectProvider={(pid) => {
                  void saveProviderDraft(pid, null);
                }}
                onConnectProvider={handleQuickConnect}
                onSelectProfile={(profId) => {
                  handleSelectUnifiedProfile(profId);
                }}
                onSkipProvider={() => {
                  void handleQuickDeferProvider();
                }}
                onOpenCustomProvider={() => {
                  onNavigateBack?.();
                  openSettings('providers');
                }}
                onFinish={() => {
                  completeOnboarding();
                }}
              />
            ) : (
              <>
                {quickStep === 'connect' ? (
                  <OnboardingHero locale={resolveLocale(effectiveLocale)} />
                ) : null}

                <QuickStepRail
                  activeStep={quickStep}
                  labels={quickStepLabels}
                  ariaLabel={copy.shell.stepRailAriaLabel}
                  onSelectStep={setQuickStep}
                />

                <div key={quickStep} className="zv-onboarding-stage-enter pt-1">
                  {quickStep === 'connect' && (
                    <QuickConnectStep
                      providers={catalog.providers}
                      snapshot={snapshot}
                      copy={copy}
                      mutating={mutating}
                      onStart={handleQuickStart}
                      onConnect={handleQuickConnect}
                      onDefer={handleQuickDeferProvider}
                    />
                  )}

                  {quickStep === 'identity' && (
                    <IdentityStep
                      snapshot={snapshot}
                      selectedProfileId={selectedProfileId}
                      onSelectProfile={handleSelectUnifiedProfile}
                      copy={copy}
                      mutating={mutating}
                      onSaveAndContinue={handleQuickIdentity}
                    />
                  )}

                  {quickStep === 'mission' && (
                    <QuickMissionStep
                      templates={catalog.missionTemplates}
                      selectedProfile={selectedProfile}
                      snapshot={snapshot}
                      copy={copy}
                      mutating={mutating}
                      onStartMission={handleQuickMission}
                      onSayHi={handleQuickSayHi}
                    />
                  )}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <OnboardingStepRail
              activeStep={activeStep}
              steps={snapshot?.steps ?? []}
              copy={copy}
              onSelectStep={setActiveStep}
            />

            <div key={activeStep} className="zv-onboarding-stage-enter pt-1">
              {activeStep === 'installation' && (
                <InstallationStep
                  snapshot={snapshot}
                  step={stepsById.get('installation')}
                  copy={copy}
                  mutating={mutating}
                  onStartJourney={startJourney}
                  onContinue={() => setActiveStep('profile')}
                />
              )}

              {activeStep === 'profile' && (
                <ProfileStep
                  profiles={catalog.profiles}
                  selectedProfileId={selectedProfileId}
                  copy={copy}
                  mutating={mutating}
                  onSelectProfile={handleSelectUnifiedProfile}
                  onContinue={() => setActiveStep('provider')}
                />
              )}

              {activeStep === 'provider' && (
                <ProviderStep
                  providers={catalog.providers}
                  snapshot={snapshot}
                  modelPicker={modelPicker}
                  modelCatalog={catalog.modelCatalog}
                  copy={copy}
                  mutating={mutating}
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
                  copy={copy}
                  mutating={mutating}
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
                  copy={copy}
                  mutating={mutating}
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
                  copy={copy}
                  mutating={mutating}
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
                  copy={copy}
                  mutating={mutating}
                  onSaveFirstMissionDraft={saveFirstMissionDraft}
                  onExecuteFirstMission={executeFirstMission}
                />
              )}
            </div>
          </>
        )}
      </div>

      {/* Welcome Celebration Overlay */}
      {welcomeVisible &&
        (() => {
          const welcomeSubtitle = t('onboarding.welcome.subtitle');
          const scrambleGlyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·—•';
          const settledPart = welcomeBrandText.slice(0, welcomeDecodedChars);
          const pendingPart = welcomeBrandText
            .slice(welcomeDecodedChars)
            .split('')
            .map((ch, idx) =>
              ch === ' '
                ? ' '
                : scrambleGlyphs[(welcomeScrambleTick + idx * 7) % scrambleGlyphs.length],
            )
            .join('');
          const welcomeNode = (
            <div
              role="status"
              aria-live="polite"
              data-testid="onboarding-welcome-overlay"
              onClick={finalizeOnboardingExit}
              className={`${welcomeExiting ? 'zv-welcome-backdrop-exit' : 'zv-welcome-backdrop'} fixed inset-0 z-50 flex flex-col items-center justify-center px-6 backdrop-blur-2xl cursor-pointer select-none`}
            >
              <div className="flex flex-col items-center text-center max-w-2xl space-y-5">
                <p className="zv-welcome-eyebrow">{welcomeEyebrowText}</p>
                <h2 className="zv-welcome-wordmark">
                  {settledPart.length > 0 && (
                    <span className="zv-welcome-brand-settled">{settledPart}</span>
                  )}
                  {pendingPart.length > 0 && (
                    <span className="font-mono font-normal text-white/35">
                      {pendingPart}
                    </span>
                  )}
                </h2>
                <div className="zv-welcome-horizon" aria-hidden="true" />
                <p className="zv-welcome-subtitle">{welcomeSubtitle}</p>
              </div>
            </div>
          );
          return typeof document !== 'undefined' && document.body
            ? createPortal(welcomeNode, document.body)
            : welcomeNode;
        })()}

      {/* Reset Confirmation Dialog */}
      {resetDialogOpen &&
        (() => {
          const dialogNode = (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="desktop-onboarding-reset-title"
              aria-describedby="desktop-onboarding-reset-desc"
              className="fixed inset-0 z-50 flex items-center justify-center bg-zv-scrim p-4 backdrop-blur-xs"
            >
              <div className="zv-onboarding-modal-in w-full max-w-sm rounded-2xl border border-zv-line-subtle bg-zv-overlay p-5 shadow-zv-xl space-y-4">
                <div className="flex items-start gap-3">
                  <IconAlertTriangle
                    size={18}
                    className="mt-0.5 shrink-0 text-zv-warning"
                    aria-hidden={true}
                  />
                  <div className="space-y-1.5 text-start">
                    <h2
                      id="desktop-onboarding-reset-title"
                      className="text-[14.5px] font-medium text-zv-primary"
                    >
                      {copy.resetDialog.title}
                    </h2>
                    <p
                      id="desktop-onboarding-reset-desc"
                      className="text-[12.5px] leading-relaxed text-zv-secondary"
                    >
                      {copy.resetDialog.description}
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    ref={resetCancelRef}
                    type="button"
                    onClick={() => setResetDialogOpen(false)}
                    className="rounded-lg border border-zv-line-subtle bg-zv-raised px-3.5 py-1.5 text-[12.5px] text-zv-primary hover:bg-zv-hover cursor-pointer"
                  >
                    {copy.resetDialog.cancelLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleConfirmReset();
                    }}
                    disabled={mutating}
                    className="rounded-lg bg-zv-danger-solid px-3.5 py-1.5 text-[12.5px] font-medium text-zv-on-brand hover:bg-zv-danger-hover disabled:opacity-50 cursor-pointer"
                  >
                    {copy.resetDialog.confirmLabel}
                  </button>
                </div>
              </div>
            </div>
          );
          return typeof document !== 'undefined' && document.body
            ? createPortal(dialogNode, document.body)
            : dialogNode;
        })()}
    </div>
  );
};
