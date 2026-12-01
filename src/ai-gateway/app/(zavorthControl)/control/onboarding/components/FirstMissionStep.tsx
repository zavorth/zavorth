'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  FileCode,
  FileText,
  Folder,
  RefreshCw,
  Shield,
  Sparkles,
} from '@/shared/lib/icons';
import {
  getLocalizedMissionCopy,
  type ResolvedOnboardingCopy,
} from '../onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  UnifiedOnboardingMissionTemplateItem,
  UnifiedOnboardingProfileCatalogItem,
} from '../onboardingTypes';

type OnboardingJourneyStep = OnboardingJourneySnapshot['steps'][number];

export interface FirstMissionStepProps {
  templates: UnifiedOnboardingMissionTemplateItem[];
  selectedProfile: UnifiedOnboardingProfileCatalogItem | null;
  snapshot: OnboardingJourneySnapshot | null;
  step: OnboardingJourneyStep | undefined;
  copy: ResolvedOnboardingCopy;
  mutating: boolean;
  refreshing: boolean;
  onSaveFirstMissionDraft: (templateId: string) => Promise<unknown>;
  onExecuteFirstMission?: (templateId: string) => Promise<unknown>;
  onRefresh: () => Promise<unknown>;
}

export function FirstMissionStep({
  templates,
  selectedProfile,
  snapshot,
  step,
  copy,
  mutating,
  refreshing,
  onSaveFirstMissionDraft,
  onExecuteFirstMission,
  onRefresh,
}: FirstMissionStepProps) {
  const stepCopy = copy.steps['first-mission'];
  const savedTemplateId = snapshot?.drafts.firstMission?.templateId ?? null;
  const receipt = snapshot?.firstMissionReceipt ?? null;
  const isDoneWithReceipt = receipt !== null;

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => savedTemplateId ?? templates[0]?.id ?? '',
  );
  const hasUserEditedRef = useRef<boolean>(false);
  const editVersionRef = useRef<number>(0);

  useEffect(() => {
    if (snapshot?.revision === 0 && !savedTemplateId) {
      hasUserEditedRef.current = false;
    }
    if (hasUserEditedRef.current && savedTemplateId === selectedTemplateId) {
      hasUserEditedRef.current = false;
    }
    if (hasUserEditedRef.current) {
      return;
    }
    setSelectedTemplateId(savedTemplateId ?? templates[0]?.id ?? '');
  }, [snapshot?.revision, savedTemplateId, templates, selectedTemplateId]);

  const recommendedIds = useMemo(
    () => new Set(selectedProfile?.firstMissionIds ?? []),
    [selectedProfile],
  );

  const sortedTemplates = useMemo(
    () =>
      [...templates].sort((a, b) => {
        const aRec = recommendedIds.has(a.id) ? 0 : 1;
        const bRec = recommendedIds.has(b.id) ? 0 : 1;
        return aRec - bRec;
      }),
    [templates, recommendedIds],
  );

  const handleSelectTemplate = (templateId: string) => {
    editVersionRef.current += 1;
    hasUserEditedRef.current = true;
    setSelectedTemplateId(templateId);
  };

  const handleFinish = async () => {
    if (!selectedTemplateId || !onExecuteFirstMission || isDoneWithReceipt) {
      return;
    }
    const submittedTemplateId = selectedTemplateId;
    const submittedVersion = editVersionRef.current;
    if (savedTemplateId !== submittedTemplateId) {
      const saved = await onSaveFirstMissionDraft(submittedTemplateId);
      if (!saved || editVersionRef.current !== submittedVersion) {
        return;
      }
      hasUserEditedRef.current = false;
    }
    await onExecuteFirstMission(submittedTemplateId);
  };

  return (
    <section
      aria-labelledby="onboarding-step-first-mission-heading"
      data-step-status={step?.status ?? 'pending'}
      className="space-y-5"
    >
      <div className="space-y-1 text-start">
        <h2
          id="onboarding-step-first-mission-heading"
          className="text-[18px] font-medium tracking-tight text-[var(--zv-alias-text-primary)]"
        >
          {stepCopy.title}
        </h2>
        <p dir="auto" className="text-[13px] text-[var(--zv-alias-text-muted)]">{stepCopy.description}</p>
      </div>

      {/* 5 Clean Spaced Selectable Starter Cards */}
      <div className="space-y-2">
        {sortedTemplates.map((template) => {
          const isSelected = selectedTemplateId === template.id;
          const isSaved = savedTemplateId === template.id;
          const missionCopy = getLocalizedMissionCopy(copy, template);
          const MissionIcon =
            template.id === 'pdf-summary'
              ? FileText
              : template.id === 'file-organization'
                ? Folder
                : template.id === 'dev-repo-review'
                  ? FileCode
                  : template.id === 'safe-audit'
                    ? Shield
                    : Sparkles;

          return (
            <article key={template.id}>
              <button
                type="button"
                onClick={() => handleSelectTemplate(template.id)}
                aria-pressed={isSelected}
                className="w-full flex items-center justify-between gap-4 rounded-2xl zv-onboarding-card-option px-4 py-3.5 text-start zv-onboarding-transition cursor-pointer"
              >
                <div className="min-w-0 flex items-center gap-3.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-secondary)]">
                    <MissionIcon size={17} aria-hidden={true} />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-medium text-[var(--zv-alias-text-primary)]">
                        {missionCopy.label}
                      </span>
                      <span className="sr-only">{template.id}</span>
                      {isSaved && (
                        <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]">
                          {copy.shell.currentDraftLabel}
                        </span>
                      )}
                    </div>
                    <p dir="auto" className="text-[12.5px] leading-snug text-[var(--zv-alias-text-secondary)]">
                      {missionCopy.summary}
                    </p>
                  </div>
                </div>

                <span
                  aria-hidden={true}
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full border zv-onboarding-transition ${
                    isSelected
                      ? 'zv-onboarding-primary-btn border-transparent'
                      : 'border-[var(--zv-alias-border-subtle)] bg-transparent text-transparent'
                  }`}
                >
                  <Check size={12} />
                </span>
              </button>
            </article>
          );
        })}
      </div>

      <div className="flex flex-col gap-2.5 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!isDoneWithReceipt ? (
            <button
              type="button"
              onClick={() => {
                void onRefresh();
              }}
              disabled={mutating || refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] text-[var(--zv-alias-text-muted)] hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] disabled:opacity-50 zv-onboarding-transition cursor-pointer"
            >
              <RefreshCw
                size={13}
                className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''}
                aria-hidden={true}
              />
              <span>{stepCopy.checkReceiptLabel}</span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => {
              void handleFinish();
            }}
            disabled={mutating || !selectedTemplateId || !onExecuteFirstMission || isDoneWithReceipt}
            className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
          >
            <span>{copy.shell.finishSetupButton}</span>
          </button>
        </div>

        {isDoneWithReceipt ? (
          <div className="space-y-1 text-[12px] text-[var(--zv-alias-text-secondary)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--zv-alias-text-primary)]">
                <CheckCircle2 size={14} aria-hidden={true} />
                <span>{stepCopy.recordedReceiptTitle}</span>
              </span>
              <span className="font-mono text-[11.5px] text-[var(--zv-alias-text-muted)]">
                {receipt.missionId} · {receipt.receiptId} · {stepCopy.recordedAtLabel}: {receipt.recordedAt}
              </span>
            </div>
            <p dir="auto" className="text-[11.5px] text-[var(--zv-alias-text-muted)]">
              {stepCopy.receiptReferenceNotice}
            </p>
          </div>
        ) : (
          <p dir="auto" className="text-start text-[12px] text-[var(--zv-alias-text-muted)]">
            <span className="sr-only">
              {stepCopy.awaitingReceiptTitle} — {stepCopy.awaitingReceiptDescription} —{' '}
            </span>
            {stepCopy.draftNotExecutedNotice}
          </p>
        )}
      </div>
    </section>
  );
}
