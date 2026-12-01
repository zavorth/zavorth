'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  Send,
  Sparkles,
  X,
} from '@/shared/lib/icons';
import { findOnboardingCredentialField } from '../onboardingClient';
import {
  getOnboardingLanguageSuggestions,
  type OnboardingPersonalizationFieldKey,
  type ResolvedOnboardingCopy,
} from '../onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingOperationalStep,
  OnboardingPersonalizationAnswers,
} from '../onboardingTypes';

type OnboardingJourneyStep = OnboardingJourneySnapshot['steps'][number];

export const PERSONALIZATION_FIELDS_ORDER: readonly OnboardingPersonalizationFieldKey[] = [
  'agentName',
  'userName',
  'preferredAddress',
  'primaryLanguage',
  'preferredTone',
  'responseDensity',
  'initiativeLevel',
  'candorLevel',
  'challengePreference',
  'externalActionPosture',
  'domain',
  'learningStyle',
  'errorHandlingDefault',
  'outputFormatDefault',
  'weekendPolicy',
  'timezone',
];

const QUICK_SUGGESTIONS: Partial<Record<OnboardingPersonalizationFieldKey, readonly string[]>> = {
  agentName: ['Zavorth', 'Nova', 'Atlas'],
  preferredTone: ['calm, direct, helpful', 'warm, concise, supportive', 'formal, analytical'],
  responseDensity: ['concise', 'balanced', 'thorough'],
  initiativeLevel: ['ask before acting', 'suggest next steps', 'proactive on routine tasks'],
  candorLevel: ['direct and honest', 'gentle and encouraging', 'strictly objective'],
  challengePreference: ['flag risks early', 'challenge weak assumptions', 'only when asked'],
  externalActionPosture: ['always ask confirmation', 'draft only', 'safe read-only actions'],
  learningStyle: ['examples-first', 'theory-first', 'step-by-step'],
  errorHandlingDefault: ['ask-user', 'retry-safe-then-report', 'halt-and-log'],
  outputFormatDefault: ['answer-first-then-explain', 'executive-bullets', 'structured-report'],
  weekendPolicy: ['urgent-only', 'normal', 'silent'],
};

const EMPTY_ANSWERS: OnboardingPersonalizationAnswers = {};

const MISSING_FIELD_ALIASES: Readonly<Record<string, OnboardingPersonalizationFieldKey>> = {
  Name: 'userName',
  'What to call them': 'preferredAddress',
  'Primary language': 'primaryLanguage',
  'Preferred tone from the agent': 'preferredTone',
  'Default response density': 'responseDensity',
  'Initiative level': 'initiativeLevel',
  'Candor level': 'candorLevel',
  'External action posture': 'externalActionPosture',
};

function resolveMissingFieldKey(value: string): OnboardingPersonalizationFieldKey | null {
  return PERSONALIZATION_FIELDS_ORDER.find((key) => key === value)
    ?? MISSING_FIELD_ALIASES[value]
    ?? null;
}

interface ChatTurn {
  id: string;
  role: 'agent' | 'user';
  fieldKey: OnboardingPersonalizationFieldKey;
  text: string;
}

export interface PersonalizationChatStepProps {
  snapshot: OnboardingJourneySnapshot | null;
  step: OnboardingJourneyStep | undefined;
  copy: ResolvedOnboardingCopy;
  mutating: boolean;
  onSavePersonalizationDraft: (patch: OnboardingPersonalizationAnswers) => Promise<unknown>;
  onApplyStep?: (operation: OnboardingOperationalStep) => Promise<unknown>;
  onContinue: () => void;
}

export function PersonalizationChatStep({
  snapshot,
  step,
  copy,
  mutating,
  onSavePersonalizationDraft,
  onApplyStep,
  onContinue,
}: PersonalizationChatStepProps) {
  const stepCopy = copy.steps.personalization;
  const savedAnswers = useMemo(
    () => snapshot?.drafts.personalization?.answers ?? EMPTY_ANSWERS,
    [snapshot?.drafts.personalization?.answers],
  );
  const backendEvidence = snapshot?.personalization ?? null;
  const missingSet = useMemo(() => {
    const keys = (backendEvidence?.missingFields ?? []).map(resolveMissingFieldKey);
    return new Set<OnboardingPersonalizationFieldKey>(
      keys.filter((key): key is OnboardingPersonalizationFieldKey => key !== null),
    );
  }, [backendEvidence?.missingFields]);

  const [activeField, setActiveField] = useState<OnboardingPersonalizationFieldKey>('agentName');
  const [localAnswers, setLocalAnswers] = useState<OnboardingPersonalizationAnswers>(
    () => ({ ...savedAnswers }),
  );
  const [credentialError, setCredentialError] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);
  const dirtyFieldsRef = useRef<Set<OnboardingPersonalizationFieldKey>>(new Set());
  const fieldEditVersionsRef = useRef<Map<OnboardingPersonalizationFieldKey, number>>(new Map());

  useEffect(() => {
    if (snapshot?.revision === 0 && !snapshot.drafts.personalization) {
      dirtyFieldsRef.current.clear();
      fieldEditVersionsRef.current.clear();
      setLocalAnswers({});
      setChatHistory([]);
      setCredentialError(null);
      return;
    }

    setLocalAnswers((previous) => {
      const next = { ...previous };
      for (const fieldKey of PERSONALIZATION_FIELDS_ORDER) {
        const savedValue = savedAnswers[fieldKey];
        const localValue = previous[fieldKey];
        if (dirtyFieldsRef.current.has(fieldKey)) {
          const localText = typeof localValue === 'string' ? localValue.trim() : '';
          const savedText = typeof savedValue === 'string' ? savedValue.trim() : '';
          if (localText !== savedText) {
            continue;
          }
          dirtyFieldsRef.current.delete(fieldKey);
        }
        if (typeof savedValue === 'string') {
          next[fieldKey] = savedValue;
        } else {
          delete next[fieldKey];
        }
      }
      return next;
    });
  }, [snapshot?.revision, snapshot?.drafts.personalization, savedAnswers]);

  const answeredCount = useMemo(
    () =>
      PERSONALIZATION_FIELDS_ORDER.filter((key) => {
        const val = savedAnswers[key];
        return typeof val === 'string' && val.trim().length > 0;
      }).length,
    [savedAnswers],
  );

  const activeIndex = PERSONALIZATION_FIELDS_ORDER.indexOf(activeField);
  const activeFieldCopy = stepCopy.fields[activeField];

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

  const activeLocalAnswer = localAnswers[activeField];
  const inputValue = typeof activeLocalAnswer === 'string' ? activeLocalAnswer : '';
  const missingFieldLabels = PERSONALIZATION_FIELDS_ORDER
    .filter((fieldKey) => missingSet.has(fieldKey))
    .map((fieldKey) => stepCopy.fields[fieldKey].label);

  const setActiveInputValue = (value: string) => {
    fieldEditVersionsRef.current.set(
      activeField,
      (fieldEditVersionsRef.current.get(activeField) ?? 0) + 1,
    );
    dirtyFieldsRef.current.add(activeField);
    setLocalAnswers((previous) => ({ ...previous, [activeField]: value }));
  };

  const restoreActiveSavedAnswer = () => {
    fieldEditVersionsRef.current.set(
      activeField,
      (fieldEditVersionsRef.current.get(activeField) ?? 0) + 1,
    );
    dirtyFieldsRef.current.delete(activeField);
    setLocalAnswers((previous) => {
      const next = { ...previous };
      const savedValue = savedAnswers[activeField];
      if (typeof savedValue === 'string') {
        next[activeField] = savedValue;
      } else {
        delete next[activeField];
      }
      return next;
    });
  };

  const rejectCredentialInput = () => {
    restoreActiveSavedAnswer();
    setCredentialError(copy.errors.validation.credentialRejectedMessage);
  };

  const submitValue = async (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed || mutating) {
      return;
    }

    const offendingPath = findOnboardingCredentialField({ [activeField]: trimmed });
    if (offendingPath) {
      rejectCredentialInput();
      return;
    }

    const submittedField = activeField;
    const submittedVersion = fieldEditVersionsRef.current.get(submittedField) ?? 0;
    setCredentialError(null);
    const result = await onSavePersonalizationDraft({ [submittedField]: trimmed });
    if (!result) {
      return;
    }

    const fieldRemainsUnchanged =
      (fieldEditVersionsRef.current.get(submittedField) ?? 0) === submittedVersion;
    if (fieldRemainsUnchanged) {
      dirtyFieldsRef.current.delete(submittedField);
      setLocalAnswers((previous) => ({ ...previous, [submittedField]: trimmed }));
    }
    const nowId = Date.now();
    setChatHistory((prev) => [
      ...prev,
      {
        id: `agent-${submittedField}-${nowId}`,
        role: 'agent',
        fieldKey: submittedField,
        text: activeFieldCopy.prompt,
      },
      {
        id: `user-${submittedField}-${nowId}`,
        role: 'user',
        fieldKey: submittedField,
        text: trimmed,
      },
    ]);
    if (fieldRemainsUnchanged && activeIndex < PERSONALIZATION_FIELDS_ORDER.length - 1) {
      setActiveField(PERSONALIZATION_FIELDS_ORDER[activeIndex + 1]);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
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
    const clearedField = activeField;
    setCredentialError(null);
    setActiveInputValue('');
    const clearedVersion = fieldEditVersionsRef.current.get(clearedField) ?? 0;
    const result = await onSavePersonalizationDraft({ [clearedField]: null });
    if (
      result &&
      (fieldEditVersionsRef.current.get(clearedField) ?? 0) === clearedVersion
    ) {
      dirtyFieldsRef.current.delete(clearedField);
    }
  };

  return (
    <section
      aria-labelledby="onboarding-step-personalization-heading"
      data-step-status={step?.status ?? 'pending'}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 text-start">
          <h2
            id="onboarding-step-personalization-heading"
            className="text-[18px] font-medium tracking-tight text-[var(--zv-alias-text-primary)]"
          >
            {stepCopy.title}
          </h2>
          <p dir="auto" className="text-[13px] text-[var(--zv-alias-text-muted)]">{stepCopy.description}</p>
        </div>

        <span className="text-[12px] font-mono text-[var(--zv-alias-text-muted)]">
          {answeredCount} / {PERSONALIZATION_FIELDS_ORDER.length}
        </span>
      </div>

      {/* Editorial Airy Conversational Chat Stream (no heavy outer box) */}
      <div className="space-y-4">
        {chatHistory.length > 0 && (
          <div className="max-h-36 space-y-2 overflow-y-auto pe-1">
            {chatHistory.slice(-4).map((turn) => (
              <div
                key={turn.id}
                className={`zv-onboarding-bubble-enter flex ${
                  turn.role === 'user' ? 'justify-end' : 'justify-start items-start gap-2'
                }`}
              >
                {turn.role === 'agent' && (
                  <Sparkles
                    size={14}
                    className="mt-1 shrink-0 text-[var(--zv-alias-text-primary)]"
                    aria-hidden={true}
                  />
                )}
                <div
                  dir="auto"
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[12.5px] ${
                    turn.role === 'user'
                      ? 'zv-onboarding-surface-subtle text-[var(--zv-alias-text-primary)] font-medium'
                      : 'text-[var(--zv-alias-text-secondary)]'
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
          <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full zv-onboarding-surface-subtle text-[var(--zv-alias-text-primary)]">
            <Sparkles size={13} aria-hidden={true} />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <label
              htmlFor="personalization-chat-input"
              className="block text-[12px] font-medium text-[var(--zv-alias-text-muted)]"
            >
              {activeIndex + 1} / {PERSONALIZATION_FIELDS_ORDER.length} · {activeFieldCopy.label}
            </label>
            <p dir="auto" className="text-[17px] font-medium leading-snug text-[var(--zv-alias-text-primary)]">
              {activeFieldCopy.prompt}
            </p>
            <p dir="auto" className="text-[13px] text-[var(--zv-alias-text-muted)]">
              {activeFieldCopy.help}
            </p>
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
                  setActiveInputValue(chip);
                  setCredentialError(null);
                  void submitValue(chip);
                }}
                aria-pressed={inputValue === chip}
                className="rounded-full zv-onboarding-card-option px-3 py-1 text-[12px] text-[var(--zv-alias-text-primary)] disabled:opacity-50 zv-onboarding-transition cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-2 ps-9">
          <div className="flex items-center gap-2 rounded-full zv-onboarding-surface px-4 py-1.5">
            <input
              id="personalization-chat-input"
              type="text"
              value={inputValue}
              onChange={(event) => {
                const value = event.target.value;
                if (findOnboardingCredentialField({ [activeField]: value })) {
                  rejectCredentialInput();
                  return;
                }
                setActiveInputValue(value);
                if (credentialError) {
                  setCredentialError(null);
                }
              }}
              placeholder={activeFieldCopy.placeholder}
              className="min-w-0 flex-1 bg-transparent py-1 text-[13.5px] text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={mutating || inputValue.trim().length === 0}
              aria-label={stepCopy.sendAnswerLabel}
              title={stepCopy.sendAnswerLabel}
              className="flex size-8 shrink-0 items-center justify-center rounded-full zv-onboarding-primary-btn disabled:opacity-40 zv-onboarding-transition cursor-pointer"
            >
              <Send size={14} aria-hidden={true} />
            </button>
          </div>

          {credentialError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[var(--zv-alias-border-danger)] bg-[var(--zv-alias-danger-soft)] px-3 py-2 text-[12px] text-[var(--zv-alias-text-danger)]"
            >
              <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden={true} />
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
              const nextIndex = (activeIndex + 1) % PERSONALIZATION_FIELDS_ORDER.length;
              setActiveField(PERSONALIZATION_FIELDS_ORDER[nextIndex]);
            }}
            className="rounded-xl px-2.5 py-1.5 text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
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
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-50 cursor-pointer"
              >
                <X size={12} aria-hidden={true} />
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
          <ArrowRight
            size={14}
            className={copy.isRtl ? 'rotate-180' : ''}
            aria-hidden={true}
          />
        </button>
      </div>

      {/* Collapsed-by-default Review & Edit All 16 Answers Drawer */}
      <details className="group text-[12px]">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-xl px-2.5 py-1.5 font-medium text-[var(--zv-alias-text-secondary)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] zv-onboarding-transition">
          <span>
            {stepCopy.allFieldsTitle} ({answeredCount}/{PERSONALIZATION_FIELDS_ORDER.length})
          </span>
          <ChevronDown
            size={13}
            className="text-[var(--zv-alias-text-muted)] transition-transform group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden={true}
          />
        </summary>

        <div className="mt-2.5 rounded-2xl zv-onboarding-surface-subtle p-3 grid max-h-52 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
          {PERSONALIZATION_FIELDS_ORDER.map((fieldKey, idx) => {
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
                  <div className="text-[11.5px] font-medium text-[var(--zv-alias-text-primary)] truncate">
                    {idx + 1}. {stepCopy.fields[fieldKey].label}
                  </div>
                  <div className="text-[11px] text-[var(--zv-alias-text-muted)] truncate">
                    {isAnswered ? val : isMissing ? stepCopy.missingBadge : stepCopy.unansweredBadge}
                  </div>
                </div>
                {isAnswered && (
                  <Check
                    size={12}
                    className="shrink-0 text-[var(--zv-alias-text-primary)]"
                    aria-hidden={true}
                  />
                )}
              </button>
            );
          })}
        </div>
      </details>

      {!backendEvidence?.ready && missingFieldLabels.length > 0 && (
        <p dir="auto" className="text-[11.5px] text-[var(--zv-alias-text-muted)]">
          <span className="font-medium text-[var(--zv-alias-text-secondary)]">
            {stepCopy.missingFieldsLabel}:
          </span>{' '}
          {missingFieldLabels.join(', ')}
        </p>
      )}

      <div className="space-y-1 text-[12px] text-[var(--zv-alias-text-muted)]">
        <p dir="auto">
          {backendEvidence?.ready
            ? `${stepCopy.backendReadyLabel}${backendEvidence.identityName ? `: ${backendEvidence.identityName}` : ''}`
            : stepCopy.draftSavedNotReadyNotice}
        </p>
        <p dir="auto" className="text-[11px]">{stepCopy.chatMemoryNotice}</p>
      </div>
    </section>
  );
}
