import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertCircle,
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconSend,
  IconX,
} from '@tabler/icons-react';
import {
  AssistantAvatar,
  AssistantAvatarPicker,
  findAvatarPreset,
  useTranslator,
} from '@zavorth/ui';
import { findOnboardingCredentialField } from '@/core/onboarding/onboardingClient';
import {
  getOnboardingLanguageSuggestions,
  type OnboardingCopy,
  type OnboardingPersonalizationFieldKey,
} from '@/core/onboarding/onboardingI18n';
import {
  PERSONALIZATION_ANSWER_KEYS,
  type OnboardingJourneySnapshot,
  type OnboardingOperationalStep,
  type OnboardingPersonalizationAnswers,
} from '@/core/onboarding/onboardingTypes';

const QUICK_SUGGESTIONS: Partial<Record<OnboardingPersonalizationFieldKey, readonly string[]>> = {
  agentName: ['Zavorth', 'Nova', 'Atlas'],
  preferredTone: ['calm, direct, helpful', 'warm, concise, supportive', 'formal, analytical'],
  responseDensity: ['concise', 'balanced', 'thorough'],
  initiativeLevel: ['ask before acting', 'suggest next steps', 'proactive on routine tasks'],
  candorLevel: ['direct and honest', 'gentle and encouraging', 'strictly objective'],
  challengePreference: ['flag risks early', 'challenge weak assumptions', 'only when asked'],
  externalActionPosture: ['always ask confirmation', 'draft only', 'safe read-only actions'],
  learningStyle: ['examples-first', 'step-by-step', 'theory-first'],
  errorHandlingDefault: ['ask-user', 'retry-safe-then-report', 'halt-and-log'],
  outputFormatDefault: ['answer-first-then-explain', 'executive-bullets', 'structured-report'],
  weekendPolicy: ['urgent-only', 'normal', 'silent'],
};

const EMPTY_ANSWERS: OnboardingPersonalizationAnswers = {};

interface ChatTurn {
  readonly id: string;
  readonly role: 'agent' | 'user';
  readonly fieldKey: OnboardingPersonalizationFieldKey;
  readonly text: string;
}

export interface PersonalizationChatStepProps {
  readonly snapshot: OnboardingJourneySnapshot | null;
  readonly copy: OnboardingCopy;
  readonly mutating: boolean;
  readonly onSavePersonalizationDraft: (patch: OnboardingPersonalizationAnswers) => Promise<unknown>;
  readonly onApplyStep?: (operation: OnboardingOperationalStep) => Promise<unknown>;
  readonly onContinue: () => void;
}

export const PersonalizationChatStep: React.FC<PersonalizationChatStepProps> = ({
  snapshot,
  copy,
  mutating,
  onSavePersonalizationDraft,
  onApplyStep,
  onContinue,
}) => {
  const stepCopy = copy.steps.personalization;
  const t = useTranslator();
  const savedAnswers = useMemo(
    () => snapshot?.drafts.personalization?.answers ?? EMPTY_ANSWERS,
    [snapshot?.drafts.personalization?.answers],
  );
  const backendEvidence = snapshot?.personalization ?? null;
  const missingSet = useMemo(
    () => new Set(backendEvidence?.missingFields ?? []),
    [backendEvidence?.missingFields],
  );

  const [activeField, setActiveField] = useState<OnboardingPersonalizationFieldKey>('agentName');
  const [inputValue, setInputValue] = useState<string>(() => savedAnswers.agentName ?? '');
  const [credentialError, setCredentialError] = useState<string | null>(null);
  // Session-only chat turns live strictly in React memory (never written to browser storage).
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);
  // The face is a choice beside the questions, so it is remembered on its own
  // and shown the instant it is picked — before the draft round-trip confirms it.
  const [avatarOverride, setAvatarOverride] = useState<string | null | undefined>(undefined);
  const [facePickerOpen, setFacePickerOpen] = useState(false);
  const avatarSaveChainRef = useRef<Promise<unknown>>(Promise.resolve());

  const existingActiveAnswer = savedAnswers[activeField];

  useEffect(() => {
    setInputValue(typeof existingActiveAnswer === 'string' ? existingActiveAnswer : '');
    setCredentialError(null);
  }, [activeField, existingActiveAnswer]);

  const answeredCount = useMemo(
    () =>
      PERSONALIZATION_ANSWER_KEYS.filter((key) => {
        const val = savedAnswers[key];
        return typeof val === 'string' && val.trim().length > 0;
      }).length,
    [savedAnswers],
  );

  const activeIndex = PERSONALIZATION_ANSWER_KEYS.indexOf(activeField);
  const activeFieldCopy = stepCopy.fields[activeField];

  /**
   * The face the product shows right now.
   *
   * The optimistic value wins while a choice is on its way to the draft, so
   * the operator sees the face they picked instead of the one they replaced.
   */
  const currentAvatar = avatarOverride === undefined ? (savedAnswers.avatar ?? null) : avatarOverride;

  /** The name the assistant answers to, and the initials of its fallback face. */
  const assistantName = useMemo(() => {
    const saved = savedAnswers.agentName?.trim();
    return saved && saved.length > 0 ? saved : 'Zavorth';
  }, [savedAnswers.agentName]);

  /** One honest line about the face that is chosen right now. */
  const faceSummary = useMemo(() => {
    const raw = typeof currentAvatar === 'string' ? currentAvatar.trim() : '';
    if (!raw) return t('avatar.picker.none');
    if (raw.startsWith('preset:')) {
      const preset = findAvatarPreset(raw.slice('preset:'.length).trim());
      return preset ? preset.name : t('avatar.picker.none');
    }
    if (raw.startsWith('emoji:')) return t('avatar.tab.emoji');
    if (raw.startsWith('image:')) return t('avatar.tab.image');
    return t('avatar.picker.none');
  }, [currentAvatar, t]);

  /**
   * Writes the face to the draft.
   *
   * The writes queue behind one another: the onboarding client refuses a
   * mutation while another one is running, so a fast second pick waits for
   * the first to land instead of being dropped.
   */
  const persistAvatar = (next: string | null): void => {
    setAvatarOverride(next);
    const queued = avatarSaveChainRef.current
      .catch(() => undefined)
      .then(() => onSavePersonalizationDraft({ avatar: next }))
      .then(() => {
        setAvatarOverride((current) => (current === next ? undefined : current));
      })
      .catch(() => {
        setAvatarOverride((current) => (current === next ? undefined : current));
      });
    avatarSaveChainRef.current = queued;
  };

  const handleAvatarChange = (next: string): void => {
    persistAvatar(next);
  };

  const handleAvatarReset = (): void => {
    persistAvatar(null);
  };

  const suggestions = useMemo(() => {
    const localizedSuggestions = activeFieldCopy.suggestions;
    if (localizedSuggestions && localizedSuggestions.length > 0) {
      return localizedSuggestions;
    }
    const base = QUICK_SUGGESTIONS[activeField] ?? [];
    if (activeField === 'primaryLanguage') {
      const detectedLocales = typeof navigator === 'undefined' ? [] : navigator.languages;
      return getOnboardingLanguageSuggestions(copy.locale, detectedLocales);
    }
    if (activeField === 'timezone') {
      try {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
        return detected && detected !== 'UTC' ? [detected, 'UTC'] : ['UTC'];
      } catch {
        return ['UTC'];
      }
    }
    return base;
  }, [activeField, activeFieldCopy.suggestions, copy.locale]);

  const submitValue = async (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed || mutating) {
      return;
    }

    const offendingPath = findOnboardingCredentialField({ [activeField]: trimmed });
    if (offendingPath) {
      setInputValue('');
      setCredentialError(copy.errors.validation.credentialRejectedMessage);
      return;
    }

    setCredentialError(null);
    const nowId = Date.now();
    setChatHistory((prev) => [
      ...prev,
      { id: `agent-${activeField}-${nowId}`, role: 'agent', fieldKey: activeField, text: activeFieldCopy.prompt },
      { id: `user-${activeField}-${nowId}`, role: 'user', fieldKey: activeField, text: trimmed },
    ]);

    const result = await onSavePersonalizationDraft({ [activeField]: trimmed });
    if (result && activeIndex < PERSONALIZATION_ANSWER_KEYS.length - 1) {
      setActiveField(PERSONALIZATION_ANSWER_KEYS[activeIndex + 1]);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    await submitValue(inputValue);
  };

  const handleContinue = async () => {
    if (!onApplyStep) {
      return;
    }
    const result = await onApplyStep({ step: 'personalization', answers: savedAnswers });
    if (result) {
      onContinue();
    }
  };

  const handleClearField = async () => {
    setCredentialError(null);
    setInputValue('');
    await onSavePersonalizationDraft({ [activeField]: null });
  };

  return (
    <section aria-labelledby="desktop-onboarding-personalization-heading" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 text-start">
          <h2
            id="desktop-onboarding-personalization-heading"
            className="text-[18px] font-medium tracking-tight text-zv-primary"
          >
            {stepCopy.title}
          </h2>
          <p className="text-[13px] text-zv-muted">{stepCopy.description}</p>
        </div>

        <span className="text-[12px] font-mono text-zv-muted">
          {answeredCount} / {PERSONALIZATION_ANSWER_KEYS.length}
        </span>
      </div>

      {/* The face: a choice beside the questions, not one of them. */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => setFacePickerOpen((open) => !open)}
          aria-expanded={facePickerOpen}
          aria-controls="desktop-onboarding-avatar-picker"
          className="flex w-full items-center gap-3 rounded-2xl zv-onboarding-card-option px-3 py-2.5 text-start zv-onboarding-transition cursor-pointer"
        >
          <AssistantAvatar value={currentAvatar} name={assistantName} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] font-medium text-zv-primary">
              {t('avatar.picker.title')}
            </span>
            <span className="block truncate text-[11.5px] text-zv-muted">{faceSummary}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] text-zv-secondary">
            {facePickerOpen ? t('action.close') : t('avatar.picker.choose')}
            <IconChevronDown
              size={13}
              className={`transition-transform duration-200 ${facePickerOpen ? 'rotate-180' : ''}`}
              aria-hidden={true}
            />
          </span>
        </button>

        <div id="desktop-onboarding-avatar-picker">
          {facePickerOpen ? (
            <div className="zv-onboarding-bubble-enter rounded-2xl zv-onboarding-surface-subtle p-3">
              <AssistantAvatarPicker
                value={currentAvatar}
                name={assistantName}
                showHeader={false}
                onChange={handleAvatarChange}
                onReset={handleAvatarReset}
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Editorial Airy Conversational Chat Stream (no heavy outer box) */}
      <div className="space-y-4">
        {chatHistory.length > 0 && (
          <div className="max-h-36 space-y-2 overflow-y-auto pe-1">
            {chatHistory.slice(-4).map((turn) => (
              <div
                key={turn.id}
                className={`zv-onboarding-bubble-enter flex ${turn.role === 'user' ? 'justify-end' : 'justify-start items-start gap-2'}`}
              >
                {turn.role === 'agent' && (
                  <AssistantAvatar
                    value={currentAvatar}
                    name={assistantName}
                    size={24}
                    className="mt-0.5 shrink-0"
                  />
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[12.5px] ${
                    turn.role === 'user'
                      ? 'zv-onboarding-surface-subtle text-zv-primary font-medium'
                      : 'text-zv-secondary'
                  }`}
                >
                  {turn.text}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Active Agent Prompt */}
        <div key={activeField} className="zv-onboarding-bubble-enter flex items-start gap-3">
          <AssistantAvatar
            value={currentAvatar}
            name={assistantName}
            size={24}
            className="mt-0.5 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <label
              htmlFor="desktop-personalization-input"
              className="block text-[12px] font-medium text-zv-muted"
            >
              {activeIndex + 1} / {PERSONALIZATION_ANSWER_KEYS.length} · {activeFieldCopy.label}
            </label>
            <p className="text-[17px] font-medium leading-snug text-zv-primary">
              {activeFieldCopy.prompt}
            </p>
            <p className="text-[13px] text-zv-muted">{activeFieldCopy.help}</p>
          </div>
        </div>

        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 ps-9">
            {suggestions.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={mutating}
                onClick={() => {
                  setInputValue(chip);
                  setCredentialError(null);
                  void submitValue(chip);
                }}
                aria-pressed={inputValue === chip}
                className="rounded-full zv-onboarding-card-option px-3 py-1 text-[12px] text-zv-primary disabled:opacity-50 zv-onboarding-transition cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="space-y-2 ps-9"
        >
          <div className="flex items-center gap-2 rounded-full zv-onboarding-surface px-4 py-1.5">
            <input
              id="desktop-personalization-input"
              type="text"
              value={inputValue}
              onChange={(event) => {
                setInputValue(event.target.value);
                if (credentialError) {
                  setCredentialError(null);
                }
              }}
              placeholder={activeFieldCopy.placeholder}
              className="min-w-0 flex-1 bg-transparent py-1 text-[13.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />
            <button
              type="submit"
              disabled={mutating || inputValue.trim().length === 0}
              aria-label={stepCopy.sendAnswerLabel}
              title={stepCopy.sendAnswerLabel}
              className="flex size-8 shrink-0 items-center justify-center rounded-full zv-onboarding-primary-btn disabled:opacity-40 zv-onboarding-transition cursor-pointer"
            >
              <IconSend size={14} aria-hidden={true} />
            </button>
          </div>

          {credentialError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-zv-line-danger bg-zv-danger-soft px-3 py-2 text-[12px] text-zv-danger"
            >
              <IconAlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden={true} />
              <span>{credentialError}</span>
            </div>
          )}
        </form>
      </div>

      {/* Discrete Footer Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const nextIndex = (activeIndex + 1) % PERSONALIZATION_ANSWER_KEYS.length;
              setActiveField(PERSONALIZATION_ANSWER_KEYS[nextIndex]);
            }}
            className="rounded-xl px-2.5 py-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary zv-onboarding-transition cursor-pointer"
          >
            {stepCopy.skipOptionalFieldLabel}
          </button>

          {typeof savedAnswers[activeField] === 'string' &&
            savedAnswers[activeField]!.trim().length > 0 && (
              <button
                type="button"
                onClick={() => {
                  void handleClearField();
                }}
                disabled={mutating}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-zv-muted hover:text-zv-primary hover:bg-zv-hover disabled:opacity-50 cursor-pointer"
              >
                <IconX size={12} aria-hidden={true} />
                <span>{stepCopy.clearFieldLabel}</span>
              </button>
            )}
        </div>

        <button
          type="button"
          onClick={() => {
            void handleContinue();
          }}
          disabled={mutating || !onApplyStep}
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

      {/* Collapsed-by-default Review & Edit All 16 Answers Drawer */}
      <details className="group text-[12px]">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-xl px-2.5 py-1.5 font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary zv-onboarding-transition">
          <span>
            {stepCopy.allFieldsTitle} ({answeredCount}/{PERSONALIZATION_ANSWER_KEYS.length})
          </span>
          <IconChevronDown
            size={13}
            className="text-zv-muted transition-transform group-open:rotate-180"
            aria-hidden={true}
          />
        </summary>

        <div className="mt-2.5 rounded-2xl zv-onboarding-surface-subtle p-3 grid max-h-52 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
          {PERSONALIZATION_ANSWER_KEYS.map((fieldKey, idx) => {
            const val = savedAnswers[fieldKey];
            const isAnswered = typeof val === 'string' && val.trim().length > 0;
            const isActive = fieldKey === activeField;
            const isMissing = missingSet.has(fieldKey);

            return (
              <button
                key={fieldKey}
                type="button"
                onClick={() => setActiveField(fieldKey)}
                aria-current={isActive ? 'true' : undefined}
                aria-pressed={isActive}
                className="flex items-center justify-between gap-2 rounded-xl zv-onboarding-card-option px-3 py-2 text-start zv-onboarding-transition cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[11.5px] font-medium text-zv-primary truncate">
                    {idx + 1}. {stepCopy.fields[fieldKey].label}
                  </div>
                  <div className="text-[11px] text-zv-muted truncate">
                    {isAnswered ? val : isMissing ? stepCopy.missingBadge : stepCopy.unansweredBadge}
                  </div>
                </div>
                {isAnswered && (
                  <IconCheck size={12} className="shrink-0 text-zv-primary" aria-hidden={true} />
                )}
              </button>
            );
          })}
        </div>
      </details>

      <p className="text-[12px] text-zv-muted">
        {backendEvidence?.ready
          ? `${stepCopy.backendReadyLabel}${backendEvidence.identityName ? `: ${backendEvidence.identityName}` : ''}`
          : stepCopy.draftSavedNotReadyNotice}
      </p>
    </section>
  );
};
