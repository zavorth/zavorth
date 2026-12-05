/**
 * Quick onboarding, step three: one real first action.
 *
 * Three catalog missions are offered, recommended for the selected profile.
 * "Just say hi" is honest: it defers the first mission and opens the workspace,
 * so the journey is reported as attention instead of pretending it is ready.
 */

import React, { useMemo, useState } from 'react';
import {
  IconArrowRight,
  IconCheck,
  IconFileCode,
  IconFileText,
  IconFolder,
  IconSparkles,
} from '@tabler/icons-react';

import {
  getLocalizedMissionCopy,
  type OnboardingCopy,
} from '@/core/onboarding/onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  UnifiedOnboardingMissionTemplateItem,
  UnifiedOnboardingProfileCatalogItem,
} from '@/core/onboarding/onboardingTypes';

const MISSION_ICONS = {
  'dev-repo-review': IconFileCode,
  'pdf-summary': IconFileText,
  'file-organization': IconFolder,
  'daily-assistant': IconSparkles,
  'safe-audit': IconCheck,
} as const;

export interface QuickMissionStepProps {
  readonly templates: readonly UnifiedOnboardingMissionTemplateItem[];
  readonly selectedProfile: UnifiedOnboardingProfileCatalogItem | null;
  readonly snapshot: OnboardingJourneySnapshot | null;
  readonly copy: OnboardingCopy;
  readonly mutating: boolean;
  readonly onStartMission: (templateId: string) => Promise<unknown>;
  readonly onSayHi: () => Promise<unknown>;
}

export const QuickMissionStep: React.FC<QuickMissionStepProps> = ({
  templates,
  selectedProfile,
  snapshot,
  copy,
  mutating,
  onStartMission,
  onSayHi,
}) => {
  const stepCopy = copy.steps['first-mission'];
  const recommendedIds = useMemo(
    () => new Set(selectedProfile?.firstMissionIds ?? []),
    [selectedProfile],
  );
  const suggestions = useMemo(() => {
    const sorted = [...templates].sort((left, right) => {
      const leftRecommended = recommendedIds.has(left.id) ? 0 : 1;
      const rightRecommended = recommendedIds.has(right.id) ? 0 : 1;
      return leftRecommended - rightRecommended;
    });
    return sorted.slice(0, 3);
  }, [recommendedIds, templates]);

  const savedTemplateId = snapshot?.drafts.firstMission?.templateId ?? null;
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    savedTemplateId ?? suggestions[0]?.id ?? '',
  );
  const receipt = snapshot?.firstMissionReceipt ?? null;

  if (receipt) {
    return (
      <section aria-labelledby="desktop-onboarding-quick-mission-heading" className="space-y-5">
        <div className="flex flex-col items-center gap-3 rounded-2xl zv-onboarding-surface-subtle px-5 py-8 text-center">
          <span className="flex size-11 items-center justify-center rounded-full zv-onboarding-primary-btn">
            <IconCheck size={20} aria-hidden={true} />
          </span>
          <div className="space-y-1">
            <h2
              id="desktop-onboarding-quick-mission-heading"
              className="text-[17px] font-medium text-zv-primary"
            >
              {stepCopy.recordedReceiptTitle}
            </h2>
            <p className="text-[12.5px] text-zv-secondary">
              {stepCopy.receiptReferenceNotice}
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (suggestions.length === 0) {
    return (
      <section aria-labelledby="desktop-onboarding-quick-mission-heading" className="space-y-4">
        <h2
          id="desktop-onboarding-quick-mission-heading"
          className="text-[18px] font-medium tracking-tight text-zv-primary"
        >
          {stepCopy.title}
        </h2>
        <p className="text-[13px] text-zv-muted">{stepCopy.emptyFilterNotice}</p>
        <button
          type="button"
          onClick={() => void onSayHi()}
          disabled={mutating}
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          <span>{copy.shell.deferStepButton}</span>
          <IconArrowRight
            size={14}
            className={copy.isRtl ? 'rotate-180' : ''}
            aria-hidden={true}
          />
        </button>
      </section>
    );
  }

  return (
    <section aria-labelledby="desktop-onboarding-quick-mission-heading" className="space-y-5">
      <div className="space-y-1 text-start">
        <h2
          id="desktop-onboarding-quick-mission-heading"
          className="text-[18px] font-medium tracking-tight text-zv-primary"
        >
          {stepCopy.title}
        </h2>
        <p className="text-[13px] text-zv-muted">{stepCopy.description}</p>
      </div>

      <div className="space-y-2">
        {suggestions.map((template) => {
          const selected = template.id === selectedTemplateId;
          const missionCopy = getLocalizedMissionCopy(copy, template);
          const MissionIcon = MISSION_ICONS[template.id as keyof typeof MISSION_ICONS] ?? IconSparkles;
          return (
            <button
              key={template.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setSelectedTemplateId(template.id)}
              className="w-full flex items-center justify-between gap-4 rounded-2xl zv-onboarding-card-option px-4 py-3.5 text-start zv-onboarding-transition cursor-pointer"
            >
              <div className="min-w-0 flex items-center gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zv-sunken text-zv-secondary">
                  <MissionIcon size={17} aria-hidden={true} />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <span className="block text-[14px] font-medium text-zv-primary">
                    {missionCopy.label}
                  </span>
                  <p dir="auto" className="text-[12.5px] leading-snug text-zv-secondary">
                    {missionCopy.summary}
                  </p>
                </div>
              </div>
              <span
                aria-hidden={true}
                className={[
                  'flex size-5 shrink-0 items-center justify-center rounded-full border zv-onboarding-transition',
                  selected
                    ? 'zv-onboarding-primary-btn border-transparent'
                    : 'border-zv-line-subtle bg-transparent text-transparent',
                ].join(' ')}
              >
                <IconCheck size={12} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <button
          type="button"
          onClick={() => void onSayHi()}
          disabled={mutating}
          className="rounded-xl px-3 py-2 text-[12px] text-zv-muted hover:bg-zv-hover hover:text-zv-primary disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          {copy.shell.sayHiButton}
        </button>

        <button
          type="button"
          onClick={() => void onStartMission(selectedTemplateId)}
          disabled={mutating || !selectedTemplateId}
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          <span>{stepCopy.finishSetupButton}</span>
          <IconArrowRight
            size={14}
            className={copy.isRtl ? 'rotate-180' : ''}
            aria-hidden={true}
          />
        </button>
      </div>
    </section>
  );
};
