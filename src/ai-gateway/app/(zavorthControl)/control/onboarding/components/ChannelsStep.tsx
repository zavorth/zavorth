'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  Info,
  Search,
  X,
} from '@/shared/lib/icons';
import type { ResolvedOnboardingCopy } from '../onboardingI18n';
import type {
  ChannelIdValue,
  OnboardingJourneySnapshot,
  OnboardingOperationalStep,
  UnifiedOnboardingChannelCatalogItem,
  UnifiedOnboardingProfileCatalogItem,
} from '../onboardingTypes';

type OnboardingJourneyStep = OnboardingJourneySnapshot['steps'][number];
type ChannelPublicAnswer = string | string[] | boolean;
type ChannelPublicAnswers = Record<string, ChannelPublicAnswer>;
type ChannelCredentials = Record<string, string>;

const MAX_SELECTED_CHANNELS = 32;
const POPULAR_CHANNEL_COUNT = 12;
const EMPTY_CHANNEL_IDS: readonly ChannelIdValue[] = [];

function hasSubmittedAnswer(value: ChannelPublicAnswer | string | undefined): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === 'boolean';
}

function canApplyChannel(
  channel: UnifiedOnboardingChannelCatalogItem | null,
  onApplyStep: ((operation: OnboardingOperationalStep) => Promise<unknown>) | undefined,
): boolean {
  if (!channel || !onApplyStep || !channel.hasManifest) {
    return false;
  }
  return channel.supportLevel !== 'manual' && channel.supportLevel !== 'template';
}

export interface ChannelsStepProps {
  channels: UnifiedOnboardingChannelCatalogItem[];
  selectedProfile: UnifiedOnboardingProfileCatalogItem | null;
  snapshot: OnboardingJourneySnapshot | null;
  step: OnboardingJourneyStep | undefined;
  copy: ResolvedOnboardingCopy;
  mutating: boolean;
  onSaveChannelsDraft: (channelIds: ChannelIdValue[]) => Promise<unknown>;
  onApplyStep?: (operation: OnboardingOperationalStep) => Promise<unknown>;
  onDefer: () => Promise<unknown>;
  onSkip: () => Promise<unknown>;
  onContinue: () => void;
}

export function ChannelsStep({
  channels,
  selectedProfile: _selectedProfile,
  snapshot,
  step,
  copy,
  mutating,
  onSaveChannelsDraft,
  onApplyStep,
  onDefer,
  onSkip,
  onContinue,
}: ChannelsStepProps) {
  const stepCopy = copy.steps.channels;
  const savedChannelsDraft = snapshot?.drafts.channels ?? null;
  const savedChannelIds = savedChannelsDraft?.channelIds ?? EMPTY_CHANNEL_IDS;
  const channelEvidence = snapshot?.channels ?? null;

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showAllChannels, setShowAllChannels] = useState<boolean>(false);
  const [inspectedChannelId, setInspectedChannelId] = useState<ChannelIdValue | null>(null);
  const [selectedIds, setSelectedIds] = useState<ChannelIdValue[]>(() =>
    savedChannelIds.slice(0, MAX_SELECTED_CHANNELS) as ChannelIdValue[],
  );
  const [channelAnswers, setChannelAnswers] = useState<ChannelPublicAnswers>({});
  const [channelCredentials, setChannelCredentials] = useState<ChannelCredentials>({});
  const [applyingChannel, setApplyingChannel] = useState<boolean>(false);
  const channelOperationVersionRef = useRef<number>(0);

  const closeInspectedChannel = () => {
    channelOperationVersionRef.current += 1;
    setChannelCredentials({});
    setChannelAnswers({});
    setInspectedChannelId(null);
  };

  const openInspectedChannel = (channelId: ChannelIdValue) => {
    channelOperationVersionRef.current += 1;
    setChannelCredentials({});
    setChannelAnswers({});
    setInspectedChannelId(channelId);
  };

  useEffect(() => {
    channelOperationVersionRef.current += 1;
    setChannelCredentials({});
    setChannelAnswers({});
  }, [inspectedChannelId]);

  useEffect(() => {
    if (!inspectedChannelId) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeInspectedChannel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectedChannelId]);

  const inspectedChannel = useMemo(
    () => channels.find((ch) => ch.id === inspectedChannelId) ?? null,
    [channels, inspectedChannelId],
  );
  const hasUserEditedRef = useRef<boolean>(false);
  const editVersionRef = useRef<number>(0);

  useEffect(() => {
    if (step?.status === 'skipped') {
      hasUserEditedRef.current = false;
      setSelectedIds((previous) => previous.length === 0 ? previous : []);
      return;
    }
    if (snapshot?.revision === 0 && !savedChannelsDraft) {
      hasUserEditedRef.current = false;
    }
    if (
      hasUserEditedRef.current &&
      savedChannelsDraft &&
      savedChannelIds.length === selectedIds.length &&
      savedChannelIds.every((channelId, index) => channelId === selectedIds[index])
    ) {
      hasUserEditedRef.current = false;
    }
    if (hasUserEditedRef.current) {
      return;
    }
    const nextIds = savedChannelIds.slice(0, MAX_SELECTED_CHANNELS) as ChannelIdValue[];
    setSelectedIds((previous) => (
      previous.length === nextIds.length && previous.every((id, index) => id === nextIds[index])
        ? previous
        : nextIds
    ));
  }, [snapshot?.revision, savedChannelsDraft, savedChannelIds, selectedIds, step?.status]);

  const selectedSet = useMemo(() => new Set<string>(selectedIds), [selectedIds]);
  const configuredChannelIds = useMemo(
    () => new Set(channelEvidence?.configuredChannelIds ?? []),
    [channelEvidence?.configuredChannelIds],
  );
  const readyChannelIds = useMemo(
    () => new Set(channelEvidence?.readyChannelIds ?? []),
    [channelEvidence?.readyChannelIds],
  );
  const healthyChannelIds = useMemo(
    () => new Set(channelEvidence?.healthyChannelIds ?? []),
    [channelEvidence?.healthyChannelIds],
  );
  const attentionChannelIds = useMemo(
    () => new Set(channelEvidence?.attentionChannelIds ?? []),
    [channelEvidence?.attentionChannelIds],
  );
  const capReached = selectedIds.length >= MAX_SELECTED_CHANNELS;
  const hasUnsavedChanges = step?.status !== 'skipped' && hasUserEditedRef.current && (
    !savedChannelsDraft ||
    savedChannelIds.length !== selectedIds.length ||
    savedChannelIds.some((channelId, index) => channelId !== selectedIds[index])
  );

  const filteredChannels = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    if (!needle) {
      return channels;
    }
    return channels.filter(
      (channel) =>
        channel.id.toLowerCase().includes(needle) ||
        channel.label.toLowerCase().includes(needle) ||
        channel.aliases.some((alias) => alias.toLowerCase().includes(needle)) ||
        channel.capabilities.some((cap) => cap.toLowerCase().includes(needle)),
    );
  }, [channels, searchQuery]);

  const visibleChannels = useMemo(() => {
    if (searchQuery.trim().length > 0 || showAllChannels) {
      return filteredChannels;
    }
    const popularSlice = filteredChannels.slice(0, POPULAR_CHANNEL_COUNT);
    const popularSet = new Set(popularSlice.map((ch) => ch.id));
    const extraActive = filteredChannels.filter(
      (ch) => !popularSet.has(ch.id) && (selectedSet.has(ch.id) || configuredChannelIds.has(ch.id)),
    );
    return [...popularSlice, ...extraActive];
  }, [filteredChannels, searchQuery, showAllChannels, selectedSet, configuredChannelIds]);

  const toggleChannel = (channelId: ChannelIdValue) => {
    channelOperationVersionRef.current += 1;
    setChannelCredentials({});
    setSelectedIds((prev) => {
      if (prev.includes(channelId)) {
        editVersionRef.current += 1;
        hasUserEditedRef.current = true;
        return prev.filter((id) => id !== channelId);
      }
      if (prev.length >= MAX_SELECTED_CHANNELS) {
        return prev;
      }
      editVersionRef.current += 1;
      hasUserEditedRef.current = true;
      return [...prev, channelId];
    });
  };

  const handleSave = async (): Promise<boolean> => {
    const submittedVersion = editVersionRef.current;
    const result = await onSaveChannelsDraft(selectedIds);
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
    if (await savePendingChanges()) {
      onContinue();
    }
  };

  const handleSkip = async () => {
    const result = await onSkip();
    if (result) {
      editVersionRef.current += 1;
      channelOperationVersionRef.current += 1;
      hasUserEditedRef.current = false;
      setSelectedIds([]);
      setChannelCredentials({});
      setChannelAnswers({});
    }
  };

  const updateChannelAnswer = (questionId: string, value: ChannelPublicAnswer) => {
    channelOperationVersionRef.current += 1;
    setChannelAnswers((previous) => ({ ...previous, [questionId]: value }));
  };

  const updateChannelCredential = (questionId: string, value: string) => {
    channelOperationVersionRef.current += 1;
    setChannelCredentials((previous) => ({ ...previous, [questionId]: value }));
  };

  const missingRequiredAnswers = inspectedChannel?.onboardingQuestions.some(
    (question) => question.required &&
      question.type !== 'secret' &&
      !hasSubmittedAnswer(channelAnswers[question.id]),
  ) ?? false;
  const applyAllowed = canApplyChannel(inspectedChannel, onApplyStep);
  const hasSecretQuestion = inspectedChannel?.onboardingQuestions.some((question) => question.type === 'secret') ?? false;

  const handleApplyChannel = async () => {
    if (!inspectedChannel || !onApplyStep || !applyAllowed || missingRequiredAnswers) {
      return;
    }
    const publicAnswers: ChannelPublicAnswers = {};
    for (const question of inspectedChannel.onboardingQuestions) {
      if (question.type === 'secret') {
        continue;
      }
      const value = channelAnswers[question.id];
      if (value !== undefined && hasSubmittedAnswer(value)) {
        publicAnswers[question.id] = value;
      }
    }
    const credentials: ChannelCredentials = {};
    for (const question of inspectedChannel.onboardingQuestions) {
      if (question.type !== 'secret') {
        continue;
      }
      const value = channelCredentials[question.id];
      if (typeof value === 'string' && value.trim()) {
        credentials[question.id] = value;
      }
    }

    const submittedVersion = channelOperationVersionRef.current;
    setApplyingChannel(true);
    try {
      const result = await onApplyStep({
        step: 'channels',
        channelId: inspectedChannel.id,
        ...(inspectedChannel.defaultMode ? { mode: inspectedChannel.defaultMode } : {}),
        answers: publicAnswers,
        credentials,
      });
      if (result && channelOperationVersionRef.current === submittedVersion) {
        setChannelCredentials({});
        setChannelAnswers({});
        setInspectedChannelId(null);
      }
    } finally {
      setApplyingChannel(false);
    }
  };

  return (
    <section
      aria-labelledby="onboarding-step-channels-heading"
      data-step-status={step?.status ?? 'pending'}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 text-start">
          <h2
            id="onboarding-step-channels-heading"
            className="text-[18px] font-medium tracking-tight text-[var(--zv-alias-text-primary)]"
          >
            {stepCopy.title}
          </h2>
          <p className="text-[13px] text-[var(--zv-alias-text-muted)]">{stepCopy.description}</p>
        </div>

        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11.5px] font-mono ${
            capReached
              ? 'border-[var(--zv-alias-border-warning)] bg-[var(--zv-alias-warning-soft)] text-[var(--zv-alias-text-warning)]'
              : 'border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-raised)] text-[var(--zv-alias-text-secondary)]'
          }`}
        >
          {selectedIds.length} / {MAX_SELECTED_CHANNELS}
        </span>
      </div>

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

      <div className="space-y-2.5">
        {visibleChannels.length === 0 ? (
          <p className="py-6 text-center text-[12.5px] text-[var(--zv-alias-text-muted)]">
            {stepCopy.emptyFilterNotice}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {visibleChannels.map((channel) => {
              const isSelected = selectedSet.has(channel.id);
              const isDisabled = !isSelected && capReached;
              const isConfigured = configuredChannelIds.has(channel.id);
              const isReady = readyChannelIds.has(channel.id) || healthyChannelIds.has(channel.id);
              const needsAttention = attentionChannelIds.has(channel.id);
              const isManualOnly = channel.supportLevel === 'manual' || channel.supportLevel === 'template';

              return (
                <div
                  key={channel.id}
                  className={`flex items-center justify-between gap-1.5 rounded-2xl zv-onboarding-card-option px-3 py-2.5 zv-onboarding-transition ${
                    isDisabled ? 'opacity-50' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleChannel(channel.id)}
                    disabled={isDisabled}
                    aria-pressed={isSelected}
                    className={`min-w-0 flex-1 flex items-center justify-between gap-2 text-start ${
                      isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="text-[12.5px] font-medium text-[var(--zv-alias-text-primary)] truncate">
                        {channel.label}
                      </span>
                      <span className="sr-only">{channel.id}</span>
                      {isManualOnly && (
                        <span className="shrink-0 rounded-full zv-onboarding-surface-subtle px-1.5 py-0.5 text-[9.5px] text-[var(--zv-alias-text-muted)]">
                          {stepCopy.catalogEntryBadge}
                        </span>
                      )}
                      {needsAttention && (
                        <span
                          title={copy.providerReadiness.attention.label}
                          className="size-1.5 shrink-0 rounded-full bg-[var(--zv-alias-warning-solid)]"
                        />
                      )}
                      {!needsAttention && isReady && (
                        <span
                          title={copy.shell.providerReadyChip}
                          className="size-1.5 shrink-0 rounded-full zv-onboarding-pill-dot-active"
                        />
                      )}
                      {!needsAttention && !isReady && isConfigured && (
                        <span
                          title={copy.shell.providerConfiguredChip}
                          className="size-1.5 shrink-0 rounded-full bg-[var(--zv-alias-text-muted)]"
                        />
                      )}
                    </div>

                    <span
                      aria-hidden={true}
                      className={`flex size-4 shrink-0 items-center justify-center rounded-full border zv-onboarding-transition ${
                        isSelected
                          ? 'zv-onboarding-primary-btn border-transparent'
                          : 'border-[var(--zv-alias-border-subtle)] bg-transparent text-transparent'
                      }`}
                    >
                      <Check size={10} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openInspectedChannel(channel.id)}
                    aria-label={`${stepCopy.inspectChannelAriaLabel}: ${channel.label}`}
                    title={stepCopy.inspectChannelAriaLabel}
                    className="shrink-0 rounded-full p-1 text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
                  >
                    <Info size={14} aria-hidden={true} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {filteredChannels.length > POPULAR_CHANNEL_COUNT && !searchQuery.trim() && (
          <button
            type="button"
            onClick={() => setShowAllChannels((prev) => !prev)}
            className="text-[12px] font-medium text-[var(--zv-alias-text-secondary)] hover:text-[var(--zv-alias-text-primary)] zv-onboarding-transition cursor-pointer"
          >
            {showAllChannels
              ? stepCopy.showFewerChannelsLabel
              : `${stepCopy.showAllChannelsLabel} (${filteredChannels.length})`}
          </button>
        )}
      </div>

      <p className="text-[12px] text-[var(--zv-alias-text-muted)]">
        {capReached
          ? stepCopy.limitReachedNotice
          : hasUnsavedChanges
            ? stepCopy.unsavedSelectionNotice
            : stepCopy.draftNotConnectedNotice}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              void handleDefer();
            }}
            disabled={mutating}
            className="rounded-xl px-2.5 py-2 text-[12px] text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            {copy.shell.deferStepButton}
          </button>

          <button
            type="button"
            onClick={() => {
              void handleSkip();
            }}
            disabled={mutating}
            className="rounded-xl px-2.5 py-2 text-[12px] text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            {copy.shell.skipStepButton}
          </button>

          <button
            type="button"
            onClick={() => {
              void handleSave();
            }}
            disabled={mutating}
            className="rounded-xl px-3 py-2 text-[12px] font-medium text-[var(--zv-alias-text-secondary)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            {stepCopy.saveChannelsDraftLabel}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            void handleContinue();
          }}
          disabled={mutating}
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

      {/* Channel Details Pop-up Modal */}
      {inspectedChannel &&
        (() => {
          const modalNode = (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`${stepCopy.channelDetailsTitle}: ${inspectedChannel.label}`}
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  closeInspectedChannel();
                }
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--zv-alias-scrim)] p-4 backdrop-blur-xs"
            >
              <div className="zv-onboarding-modal-in max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-[var(--zv-alias-surface-overlay)] zv-onboarding-surface p-5 shadow-[var(--zv-alias-shadow-xl)] space-y-3.5 text-start">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--zv-alias-text-muted)]">
                      {stepCopy.channelDetailsTitle}
                    </div>
                    <h3 className="text-[16px] font-medium text-[var(--zv-alias-text-primary)]">
                      {inspectedChannel.label}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]">
                        {applyAllowed ? stepCopy.manifestReadyBadge : stepCopy.catalogEntryBadge}
                      </span>
                      {healthyChannelIds.has(inspectedChannel.id) && (
                        <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]">
                          {copy.shell.providerReadyChip}
                        </span>
                      )}
                      {readyChannelIds.has(inspectedChannel.id) && !healthyChannelIds.has(inspectedChannel.id) && (
                        <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]">
                          {copy.shell.providerReadyChip}
                        </span>
                      )}
                      {configuredChannelIds.has(inspectedChannel.id) &&
                        !readyChannelIds.has(inspectedChannel.id) &&
                        !healthyChannelIds.has(inspectedChannel.id) && (
                          <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]">
                            {copy.shell.providerConfiguredChip}
                          </span>
                        )}
                      {attentionChannelIds.has(inspectedChannel.id) && (
                        <span className="rounded-full border border-[var(--zv-alias-border-warning)] bg-[var(--zv-alias-warning-soft)] px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-warning)]">
                          {copy.providerReadiness.attention.label}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeInspectedChannel}
                    aria-label={copy.shell.dismissLabel}
                    className="rounded-lg p-1 text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] cursor-pointer"
                  >
                    <X size={16} aria-hidden={true} />
                  </button>
                </div>

                {inspectedChannel.summary && (
                  <p dir="auto" className="text-[13px] leading-relaxed text-[var(--zv-alias-text-secondary)]">
                    {inspectedChannel.summary}
                  </p>
                )}

                {inspectedChannel.requirementLabels && inspectedChannel.requirementLabels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {inspectedChannel.requirementLabels.map((label) => (
                      <span
                        key={label}
                        className="rounded-full zv-onboarding-surface-subtle px-2.5 py-1 text-[11.5px] text-[var(--zv-alias-text-secondary)]"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                )}

                {inspectedChannel.onboardingQuestions.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <div className="text-[12px] font-medium text-[var(--zv-alias-text-primary)]">
                      {stepCopy.manifestReadyBadge}
                    </div>
                    {inspectedChannel.onboardingQuestions.map((question, questionIndex) => {
                      const inputId = `onboarding-channel-question-${questionIndex}`;
                      const publicValue = channelAnswers[question.id];
                      const credentialValue = channelCredentials[question.id] ?? '';
                      const disabled = !applyAllowed || applyingChannel;

                      return (
                        <fieldset
                          key={question.id}
                          disabled={disabled}
                          className="space-y-1.5 rounded-xl zv-onboarding-surface-subtle p-3"
                        >
                          <legend className="px-1 text-[12px] font-medium text-[var(--zv-alias-text-primary)]">
                            {question.label}{' '}
                            <span className="text-[10.5px] font-normal text-[var(--zv-alias-text-muted)]">
                              {question.required ? copy.shell.requiredBadge : copy.shell.optionalBadge}
                            </span>
                          </legend>
                          {question.help && (
                            <p dir="auto" className="text-[11.5px] text-[var(--zv-alias-text-muted)]">
                              {question.help}
                            </p>
                          )}

                          {question.type === 'single_choice' && (
                            <div className="space-y-1.5">
                              {(question.choices ?? []).map((choice) => (
                                <label key={choice.value} className="flex items-start gap-2 text-[12px] text-[var(--zv-alias-text-secondary)]">
                                  <input
                                    type="radio"
                                    name={inputId}
                                    value={choice.value}
                                    checked={publicValue === choice.value}
                                    onChange={() => updateChannelAnswer(question.id, choice.value)}
                                    className="mt-0.5"
                                  />
                                  <span>
                                    <span className="font-medium text-[var(--zv-alias-text-primary)]">{choice.label}</span>
                                    {choice.description && (
                                      <span className="block text-[11px] text-[var(--zv-alias-text-muted)]">{choice.description}</span>
                                    )}
                                  </span>
                                </label>
                              ))}
                            </div>
                          )}

                          {question.type === 'multi_choice' && (
                            <div className="space-y-1.5">
                              {(question.choices ?? []).map((choice) => {
                                const selectedValues = Array.isArray(publicValue) ? publicValue : [];
                                const isChecked = selectedValues.includes(choice.value);
                                return (
                                  <label key={choice.value} className="flex items-start gap-2 text-[12px] text-[var(--zv-alias-text-secondary)]">
                                    <input
                                      type="checkbox"
                                      value={choice.value}
                                      checked={isChecked}
                                      onChange={(event) => {
                                        updateChannelAnswer(
                                          question.id,
                                          event.target.checked
                                            ? [...selectedValues, choice.value]
                                            : selectedValues.filter((value) => value !== choice.value),
                                        );
                                      }}
                                      className="mt-0.5"
                                    />
                                    <span>
                                      <span className="font-medium text-[var(--zv-alias-text-primary)]">{choice.label}</span>
                                      {choice.description && (
                                        <span className="block text-[11px] text-[var(--zv-alias-text-muted)]">{choice.description}</span>
                                      )}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {question.type === 'text' && (
                            <input
                              id={inputId}
                              type="text"
                              value={typeof publicValue === 'string' ? publicValue : ''}
                              placeholder={question.placeholder}
                              onChange={(event) => updateChannelAnswer(question.id, event.target.value)}
                              className="w-full rounded-lg bg-[var(--zv-alias-surface-raised)] px-3 py-2 text-[12px] text-[var(--zv-alias-text-primary)] focus:outline-none"
                            />
                          )}

                          {question.type === 'boolean' && (
                            <label className="flex items-center gap-2 text-[12px] text-[var(--zv-alias-text-secondary)]">
                              <input
                                id={inputId}
                                type="checkbox"
                                checked={publicValue === true}
                                onChange={(event) => updateChannelAnswer(question.id, event.target.checked)}
                                className="size-4"
                              />
                              <span>{copy.steps.security.yesLabel}</span>
                            </label>
                          )}

                          {question.type === 'secret' && (
                            <input
                              id={inputId}
                              type="password"
                              value={credentialValue}
                              autoComplete="new-password"
                              onChange={(event) => updateChannelCredential(question.id, event.target.value)}
                              className="w-full rounded-lg bg-[var(--zv-alias-surface-raised)] px-3 py-2 text-[12px] text-[var(--zv-alias-text-primary)] focus:outline-none"
                            />
                          )}
                        </fieldset>
                      );
                    })}
                  </div>
                )}

                {!applyAllowed && (
                  <p className="zv-onboarding-section-top pt-2 text-[11.5px] text-[var(--zv-alias-text-muted)]">
                    {copy.shell.intentOnlyNotice}
                  </p>
                )}

                {!hasSecretQuestion && (
                  <p className="zv-onboarding-section-top pt-2 text-[11.5px] text-[var(--zv-alias-text-muted)]">
                    {stepCopy.channelNoCredentialsNowNotice}
                  </p>
                )}

                {applyAllowed && (
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        void handleApplyChannel();
                      }}
                      disabled={applyingChannel || missingRequiredAnswers}
                      className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-5 py-2 text-[12.5px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
                    >
                      <span>{copy.shell.continueButton}</span>
                      <ArrowRight
                        size={14}
                        className={copy.isRtl ? 'rotate-180' : ''}
                        aria-hidden={true}
                      />
                    </button>
                  </div>
                )}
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
