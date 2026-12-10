import React, { useEffect, useMemo, useState } from 'react';
import {
  IconArrowRight,
  IconCheck,
  IconCode,
  IconCpu,
  IconLoader2,
  IconLock,
  IconPalette,
  IconPlus,
  IconSearch,
  IconServer,
  IconUserCheck,
} from '@tabler/icons-react';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';
import { AegisCanvasMascot } from './AegisCanvasMascot';
import type { OnboardingProfileId } from '@/core/onboarding/onboardingTypes';

const FEATURED_PROVIDER_PRIORITY: readonly string[] = [
  'openai',
  'anthropic',
  'google',
  'gemini',
  'deepseek',
  'ollama',
  'openrouter',
];

export interface ConversationalOnboardingProviderItem {
  readonly id: string;
  readonly name: string;
  readonly category?: string;
  readonly authType?: string | null;
  readonly detectedModel?: string | null;
  readonly models?: readonly { readonly id: string; readonly label?: string }[];
  readonly selectableInDraft?: boolean;
  readonly configured?: boolean;
  readonly runtimeStatus?: string;
}

export interface ConversationalOnboardingViewProps {
  readonly providers: readonly ConversationalOnboardingProviderItem[];
  readonly selectedProviderId?: string | null;
  readonly selectedProfileId: OnboardingProfileId | null;
  readonly mutating?: boolean;
  readonly onSelectProvider: (providerId: string) => void;
  readonly onConnectProvider?: (
    providerId: string,
    modelId: string | null,
    credential?: string,
  ) => Promise<unknown>;
  readonly onSelectProfile: (profileId: OnboardingProfileId) => void;
  readonly onSkipProvider?: () => void;
  readonly onOpenCustomProvider?: () => void;
  readonly onFinish: () => void;
}

function isLocalOrDetectedProvider(p: ConversationalOnboardingProviderItem): boolean {
  const id = p.id.toLowerCase();
  if (
    p.category === 'local' ||
    id === 'ollama' ||
    id.includes('lmstudio') ||
    id.includes('lm-studio') ||
    id === 'vllm'
  ) {
    return true;
  }
  return Boolean(p.configured || p.runtimeStatus === 'ready' || p.detectedModel || p.authType === 'none' || p.authType === 'local');
}

export const ConversationalOnboardingView: React.FC<ConversationalOnboardingViewProps> = ({
  providers,
  selectedProviderId,
  selectedProfileId,
  mutating = false,
  onSelectProvider,
  onConnectProvider,
  onSelectProfile,
  onSkipProvider,
  onOpenCustomProvider,
  onFinish,
}) => {
  const t = useLocaleTranslator();
  const [chosenProvider, setChosenProvider] = useState<string>(selectedProviderId ?? '');
  const [pendingConnectProvider, setPendingConnectProvider] =
    useState<ConversationalOnboardingProviderItem | null>(null);
  const [credentialInput, setCredentialInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [chosenProfile, setChosenProfile] = useState<OnboardingProfileId | ''>(selectedProfileId ?? '');
  const [showAllProviders, setShowAllProviders] = useState(false);
  const [providerQuery, setProviderQuery] = useState('');
  const [step, setStep] = useState<1 | 2 | 3>(selectedProviderId ? 2 : 1);

  const profileOptions: ReadonlyArray<{
    readonly id: OnboardingProfileId;
    readonly label: string;
    readonly desc: string;
    readonly icon: React.ComponentType<{ size?: number; className?: string }>;
  }> = [
    {
      id: 'developer',
      label: t('onboarding.chat.profileDev'),
      desc: t('onboarding.chat.profileDevDesc'),
      icon: IconCode,
    },
    {
      id: 'personal',
      label: t('onboarding.chat.profileAssistant'),
      desc: t('onboarding.chat.profileAssistantDesc'),
      icon: IconUserCheck,
    },
    {
      id: 'creator',
      label: t('onboarding.chat.profileCreator'),
      desc: t('onboarding.chat.profileCreatorDesc'),
      icon: IconPalette,
    },
  ];

  const selectableProviders = useMemo(
    () => providers.filter((p) => p.selectableInDraft !== false),
    [providers],
  );

  const featuredProviders = useMemo(() => {
    const sorted = [...selectableProviders].sort((a, b) => {
      const aReady = a.configured || a.runtimeStatus === 'ready' ? 0 : 1;
      const bReady = b.configured || b.runtimeStatus === 'ready' ? 0 : 1;
      if (aReady !== bReady) return aReady - bReady;
      const aRank = FEATURED_PROVIDER_PRIORITY.indexOf(a.id.toLowerCase());
      const bRank = FEATURED_PROVIDER_PRIORITY.indexOf(b.id.toLowerCase());
      const normA = aRank === -1 ? FEATURED_PROVIDER_PRIORITY.length : aRank;
      const normB = bRank === -1 ? FEATURED_PROVIDER_PRIORITY.length : bRank;
      return normA - normB;
    });
    return sorted.slice(0, 5);
  }, [selectableProviders]);

  const filteredAllProviders = useMemo(() => {
    const q = providerQuery.trim().toLowerCase();
    if (!q) return selectableProviders;
    return selectableProviders.filter(
      (p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q),
    );
  }, [selectableProviders, providerQuery]);

  const displayedProviders = showAllProviders ? filteredAllProviders : featuredProviders;
  const hasMoreProviders = selectableProviders.length > featuredProviders.length;

  const activeQuestion =
    step === 1
      ? t('onboarding.chat.askProvider')
      : step === 2
        ? t('onboarding.chat.askProfile')
        : t('onboarding.chat.readyBanner');

  const [typedLength, setTypedLength] = useState(0);
  useEffect(() => {
    setTypedLength(0);
    if (typeof window === 'undefined') {
      setTypedLength(activeQuestion.length);
      return;
    }
    let current = 0;
    const timer = window.setInterval(() => {
      current += 3;
      if (current >= activeQuestion.length) {
        setTypedLength(activeQuestion.length);
        window.clearInterval(timer);
      } else {
        setTypedLength(current);
      }
    }, 16);
    return () => window.clearInterval(timer);
  }, [activeQuestion]);

  const displayedQuestion = activeQuestion.slice(0, typedLength || activeQuestion.length);
  const chosenProviderName =
    selectableProviders.find((p) => p.id === chosenProvider)?.name ?? chosenProvider;
  const chosenProfileLabel =
    profileOptions.find((p) => p.id === (chosenProfile || selectedProfileId))?.label ??
    chosenProfile ??
    selectedProfileId;

  return (
    <div
      data-testid="onboarding-conversational-view"
      className="mx-auto w-full max-w-[740px] flex flex-col items-center py-6 sm:py-10 px-2 space-y-6"
    >
      {/* Floating Borderless 3D Mascot (follows user's mouse) */}
      <div className="flex flex-col items-center text-center space-y-3 max-w-[540px]">
        <div className="relative flex items-center justify-center">
          <span className="pointer-events-none absolute h-20 w-20 rounded-full bg-zv-accent/15 blur-2xl" />
          <AegisCanvasMascot size={88} className="relative" />
        </div>

        <div className="space-y-1.5">
          {step === 1 && (
            <p className="m-0 text-[12.5px] text-zv-muted">
              {t('onboarding.chat.greeting')}
            </p>
          )}
          <h2 className="m-0 text-[20px] sm:text-[22px] font-semibold tracking-tight text-zv-primary leading-snug min-h-[30px]">
            {displayedQuestion}
          </h2>
        </div>

        {/* Minimal Step Progress Indicator */}
        <div className="flex items-center gap-1.5 pt-0.5">
          {([1, 2, 3] as const).map((idx) => (
            <span
              key={idx}
              className={`h-1 rounded-full transition-all duration-300 ${
                idx === step
                  ? 'w-7 bg-zv-accent'
                  : idx < step
                    ? 'w-3 bg-zv-accent/45'
                    : 'w-2 bg-zv-line'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Compact Answered History Chips */}
      {(chosenProvider || step === 3) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {chosenProvider && (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-full border border-zv-line/80 bg-zv-surface/80 px-3 py-1 text-[11.5px] text-zv-secondary hover:text-zv-primary hover:border-zv-accent/50 transition-colors cursor-pointer"
            >
              <IconCheck size={12} className="text-zv-accent" />
              <span>{chosenProviderName}</span>
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-full border border-zv-line/80 bg-zv-surface/80 px-3 py-1 text-[11.5px] text-zv-secondary hover:text-zv-primary hover:border-zv-accent/50 transition-colors cursor-pointer"
            >
              <IconCheck size={12} className="text-zv-accent" />
              <span>{chosenProfileLabel}</span>
            </button>
          )}
        </div>
      )}

      {/* Active Step Surface */}
      <div className="w-full space-y-4">
        {step === 1 && (
          <>
            {showAllProviders && (
              <div className="relative mx-auto max-w-[360px] animate-in fade-in duration-150">
                <IconSearch
                  size={14}
                  className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zv-muted"
                />
                <input
                  type="text"
                  data-testid="onboarding-chat-provider-search"
                  value={providerQuery}
                  onChange={(e) => setProviderQuery(e.target.value)}
                  placeholder={t('dialog.integrations.search')}
                  className="w-full h-9 rounded-full border border-zv-line bg-zv-surface/70 ps-8 pe-3 text-[12px] text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent transition-colors"
                />
              </div>
            )}

            <div
              className={`grid gap-2.5 animate-in fade-in slide-in-from-bottom-2 duration-200 ${
                showAllProviders
                  ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 max-h-[290px] overflow-y-auto scrollbar-thin pr-1'
                  : 'grid-cols-2 sm:grid-cols-3 max-w-[620px] mx-auto'
              }`}
            >
              {displayedProviders.map((p) => {
                const active = chosenProvider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`onboarding-chat-provider-${p.id}`}
                    onClick={() => {
                      setChosenProvider(p.id);
                      if (onConnectProvider && !isLocalOrDetectedProvider(p)) {
                        setPendingConnectProvider(p);
                        setCredentialInput('');
                        return;
                      }
                      onSelectProvider(p.id);
                      if (onConnectProvider) {
                        const defaultModel = p.detectedModel ?? p.models?.[0]?.id ?? null;
                        void onConnectProvider(p.id, defaultModel);
                      }
                      setPendingConnectProvider(null);
                      setStep(2);
                    }}
                    className={`group flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-zv-accent bg-zv-accent-soft/35 text-zv-primary'
                        : 'border-zv-line/70 bg-zv-surface/55 text-zv-secondary hover:text-zv-primary hover:border-zv-line-strong hover:bg-zv-surface'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {isLocalOrDetectedProvider(p) && (
                        <IconCpu size={12.5} className="shrink-0 text-zv-accent" />
                      )}
                      <span className="text-[12.5px] font-medium truncate">{p.name}</span>
                    </span>
                    <IconArrowRight
                      size={13}
                      className="shrink-0 text-zv-muted opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                    />
                  </button>
                );
              })}

              {!showAllProviders && hasMoreProviders && (
                <button
                  type="button"
                  data-testid="onboarding-chat-show-all-providers"
                  onClick={() => setShowAllProviders(true)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-zv-line bg-zv-canvas/50 px-3.5 py-2.5 text-[12.5px] font-medium text-zv-secondary hover:text-zv-primary hover:border-zv-accent/60 transition-colors cursor-pointer"
                >
                  <IconPlus size={13.5} />
                  <span>
                    {t('marketplace.showAll')} ({selectableProviders.length})
                  </span>
                </button>
              )}
            </div>

            {/* Inline Live Credential Connection Drawer for Cloud Providers */}
            {pendingConnectProvider && onConnectProvider && (
              <div
                data-testid="onboarding-chat-connect-card"
                className="mx-auto max-w-[520px] rounded-2xl border border-zv-accent/40 bg-zv-surface/80 p-4 space-y-3 animate-in fade-in slide-in-from-bottom-1 duration-150"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] font-semibold text-zv-primary">
                    <IconLock size={14} className="text-zv-accent" />
                    <span>{pendingConnectProvider.name}</span>
                  </div>
                  <button
                    type="button"
                    data-testid="onboarding-chat-continue-without-key"
                    onClick={() => {
                      onSelectProvider(pendingConnectProvider.id);
                      setPendingConnectProvider(null);
                      setStep(2);
                    }}
                    className="text-[11.5px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    {t('composer.clarify.skip')}
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="password"
                    data-testid="onboarding-chat-credential-input"
                    value={credentialInput}
                    onChange={(e) => setCredentialInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && credentialInput.trim() && !connecting && !mutating) {
                        e.preventDefault();
                        const defaultModel =
                          pendingConnectProvider.detectedModel ??
                          pendingConnectProvider.models?.[0]?.id ??
                          null;
                        setConnecting(true);
                        void onConnectProvider(
                          pendingConnectProvider.id,
                          defaultModel,
                          credentialInput.trim(),
                        ).finally(() => {
                          setConnecting(false);
                          setPendingConnectProvider(null);
                          setStep(2);
                        });
                      }
                    }}
                    placeholder={t('providers.modal.apiKey')}
                    autoFocus
                    className="flex-1 h-9 rounded-xl border border-zv-line bg-zv-canvas px-3 text-[12px] text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent transition-colors"
                  />
                  <button
                    type="button"
                    data-testid="onboarding-chat-connect-submit"
                    disabled={!credentialInput.trim() || connecting || mutating}
                    onClick={() => {
                      const defaultModel =
                        pendingConnectProvider.detectedModel ??
                        pendingConnectProvider.models?.[0]?.id ??
                        null;
                      setConnecting(true);
                      void onConnectProvider(
                        pendingConnectProvider.id,
                        defaultModel,
                        credentialInput.trim(),
                      ).finally(() => {
                        setConnecting(false);
                        setPendingConnectProvider(null);
                        setStep(2);
                      });
                    }}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-zv-primary px-4 text-[12px] font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer shrink-0"
                  >
                    {connecting || mutating ? (
                      <IconLoader2 size={13.5} className="animate-spin" />
                    ) : (
                      <IconCheck size={13.5} />
                    )}
                    <span>{t('dialog.integrations.connect')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Secondary Actions: Existing Custom Provider System & Skip */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {onOpenCustomProvider && (
                <button
                  type="button"
                  data-testid="onboarding-chat-custom-provider"
                  onClick={onOpenCustomProvider}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zv-line/70 bg-zv-surface/60 px-3.5 py-1.5 text-[12px] font-medium text-zv-secondary hover:text-zv-primary hover:border-zv-line-strong transition-colors cursor-pointer"
                >
                  <IconServer size={13} />
                  <span>{t('dialog.integrations.custom')}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="onboarding-chat-skip-provider"
                onClick={() => {
                  onSkipProvider?.();
                  setStep(2);
                }}
                className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
              >
                <span>{t('composer.clarify.skip')}</span>
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
            {profileOptions.map((opt) => {
              const active = (chosenProfile || selectedProfileId) === opt.id;
              const IconComp = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`onboarding-chat-profile-${opt.id}`}
                  onClick={() => {
                    setChosenProfile(opt.id);
                    onSelectProfile(opt.id);
                    setStep(3);
                  }}
                  className={`flex flex-col items-start gap-2.5 rounded-2xl border p-4 text-left transition-all cursor-pointer hover:-translate-y-0.5 ${
                    active
                      ? 'border-zv-accent bg-zv-accent-soft/35 text-zv-primary shadow-sm'
                      : 'border-zv-line/80 bg-zv-surface/60 text-zv-secondary hover:text-zv-primary hover:border-zv-line-strong hover:bg-zv-surface'
                  }`}
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-zv-line/70 bg-zv-canvas/80 text-zv-accent">
                    <IconComp size={17} />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[13px] font-semibold text-zv-primary">{opt.label}</div>
                    <div className="text-[11.5px] text-zv-muted leading-snug">{opt.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col items-center gap-4 pt-1 animate-in fade-in zoom-in-95 duration-200">
            <button
              type="button"
              data-testid="onboarding-chat-finish-btn"
              onClick={onFinish}
              className="inline-flex items-center gap-2 rounded-full bg-zv-primary px-6 py-2.5 text-[13px] font-semibold text-zv-canvas shadow-lg hover:opacity-90 transition-all cursor-pointer"
            >
              <span>{t('onboarding.chat.finishBtn')}</span>
              <IconArrowRight size={15} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
