import {
  LOCALE_ALIASES,
  LOCALE_ENDONYMS,
  RTL_LOCALES,
  SUPPORTED_LOCALES,
  resolveLocaleTag,
  type SupportedLocale,
} from '../../../../../i18n/localization/localeContracts.js';
import {
  DICTIONARIES,
  createTranslator,
  resolveLocaleDetailed,
  type Translator,
  type ZavorthLocale,
} from '../../../../../../packages/zavorth-ui/src/i18n/index.js';
import type {
  OnboardingJourneyEvidence,
  OnboardingJourneySnapshot,
  OnboardingJourneyStepStatus,
  OnboardingPersonalizationAnswers,
} from './onboardingTypes';

export {
  LOCALE_ALIASES,
  LOCALE_ENDONYMS,
  RTL_LOCALES,
  SUPPORTED_LOCALES,
  resolveLocaleTag,
  type SupportedLocale,
};

export type OnboardingCopyLocale = SupportedLocale;
export type OnboardingPersonalizationFieldKey = keyof Required<OnboardingPersonalizationAnswers>;
export type OnboardingJourneyStatus = OnboardingJourneySnapshot['status'];
export type OnboardingProviderReadinessStatus = OnboardingJourneyEvidence['provider']['status'];

export interface OnboardingPersonalizationFieldCopy {
  label: string;
  prompt: string;
  placeholder: string;
  help: string;
  suggestions?: readonly string[];
}

export interface OnboardingLocalizedProfileCopy {
  title: string;
  label: string;
  summary: string;
  audience: string;
  approvalTone: string;
  riskBoundary: string;
}

export interface OnboardingLocalizedSecurityPresetCopy {
  title: string;
  label: string;
  summary: string;
  audience: string;
  operatorNotes: string[];
}

export interface OnboardingLocalizedMissionTemplateCopy {
  title: string;
  label: string;
  summary: string;
  prompt: string;
}

export interface OnboardingCatalogCopy {
  profiles: Record<string, OnboardingLocalizedProfileCopy>;
  securityPresets: Record<string, OnboardingLocalizedSecurityPresetCopy>;
  missionTemplates: Record<string, OnboardingLocalizedMissionTemplateCopy>;
}

export interface OnboardingStepBaseCopy {
  title: string;
  subtitle: string;
  description: string;
}

export interface OnboardingInstallationPillarItem {
  id: 'style' | 'ai' | 'channels';
  label: string;
  summary: string;
}

export interface OnboardingStepsCopy {
  installation: OnboardingStepBaseCopy & {
    startActionLabel: string;
    resumeActionLabel: string;
    startedLabel: string;
    surfaceLabel: string;
    localeLabel: string;
    startedAtLabel: string;
    notStartedLabel: string;
    runtimeCheckTitle: string;
    runtimeCheckDescription: string;
    pillarStyleLabel: string;
    pillarAiLabel: string;
    pillarChannelsLabel: string;
    pillars: readonly [string, string, string];
    pillarItems: readonly [
      OnboardingInstallationPillarItem,
      OnboardingInstallationPillarItem,
      OnboardingInstallationPillarItem,
    ];
  };
  profile: OnboardingStepBaseCopy & {
    selectActionLabel: string;
    selectedBadgeLabel: string;
    audienceLabel: string;
    postureLabel: string;
    dailyModeLabel: string;
    detailModeLabel: string;
    autonomyLabel: string;
    explanationLabel: string;
    approvalToneLabel: string;
    riskBoundaryLabel: string;
    suggestedChannelsLabel: string;
    suggestedCapabilitiesLabel: string;
    saveAndContinueButton: string;
  };
  provider: OnboardingStepBaseCopy & {
    categoryFilterAllLabel: string;
    categoryLabels: Record<'cloud' | 'silicon' | 'asian_global' | 'search_rag' | 'local' | 'aggregator', string>;
    searchPlaceholder: string;
    modelSearchPlaceholder: string;
    allowNullModelLabel: string;
    emptyProvidersNotice: string;
    emptyModelsFilterNotice: string;
    modelPickerSupplementTitle: string;
    stateDraftTitle: string;
    stateAuthTitle: string;
    stateProbeTitle: string;
    stateReadyTitle: string;
    runtimeEvidenceNotSeparatedNotice: string;
    selectedProviderLabel: string;
    selectedModelLabel: string;
    catalogOnlyNotice: string;
    protocolLabel: string;
    runtimeSupportedLabel: string;
    runtimeUnsupportedLabel: string;
    authTypeLabel: string;
    noAuthTypeLabel: string;
    modelSelectLabel: string;
    noModelsNotice: string;
    dynamicCatalogFallbackNotice: string;
    partialDynamicCatalogFallbackNotice: string;
    modelPickerRoutesLabel: string;
    modelPickerSelectedModelLabel: string;
    activeProviderLabel: string;
    activeModelLabel: string;
    readyCountLabel: string;
    credentialBoundaryNotice: string;
    saveProviderDraftLabel: string;
    providerReadyChip: string;
    providerConfiguredChip: string;
    providerUnconfiguredChip: string;
    showAllModelsLabel: string;
    showFewerModelsLabel: string;
    recommendedModelsLabel: string;
    syncCatalogLabel: string;
    browseProvidersLabel: string;
    browseModelsLabel: string;
    extendedCatalogBadge: string;
    extendedProviderNotice: string;
    guideSupportedGroupLabel: string;
    extendedGroupLabel: string;
    dynamicSourceNote: string;
    modelSpecContextLabel: string;
    modelSpecInputLabel: string;
    modelSpecOutputLabel: string;
    modelSpecParamsLabel: string;
    modelSpecSupportsLabel: string;
    modelHoverHint: string;
    capText: string;
    capImage: string;
    capVideo: string;
    capAudio: string;
    capPdf: string;
    capTools: string;
    capReasoning: string;
    capFiles: string;
    saveAndContinueButton: string;
  };
  security: OnboardingStepBaseCopy & {
    securityProfileLabel: string;
    mcpProfileLabel: string;
    mcpAllowlistLabel: string;
    skillPolicyLabel: string;
    allowedSourcesLabel: string;
    strictByDefaultLabel: string;
    requireBaselineLabel: string;
    operatorNotesLabel: string;
    saveSecurityDraftLabel: string;
    draftIntentNotice: string;
    yesLabel: string;
    noLabel: string;
    rulesLabel: string;
    emptyAllowlistLabel: string;
    saveAndContinueButton: string;
  };
  channels: OnboardingStepBaseCopy & {
    searchPlaceholder: string;
    selectedCountLabel: string;
    selectionLimitLabel: string;
    limitReachedNotice: string;
    draftNotConnectedNotice: string;
    unsavedSelectionNotice: string;
    suggestedForProfileBadge: string;
    reviseDecisionHint: string;
    manifestReadyBadge: string;
    catalogEntryBadge: string;
    capabilitiesLabel: string;
    goodForLabel: string;
    safetyNotesLabel: string;
    saveChannelsDraftLabel: string;
    emptyFilterNotice: string;
    showAllChannelsLabel: string;
    showFewerChannelsLabel: string;
    popularChannelsLabel: string;
    channelDetailsTitle: string;
    channelAsksLaterLabel: string;
    channelNoCredentialsNowNotice: string;
    inspectChannelAriaLabel: string;
    saveAndContinueButton: string;
  };
  personalization: OnboardingStepBaseCopy & {
    chatIntro: string;
    chatProgressLabel: string;
    identityNameLabel: string;
    missingFieldsLabel: string;
    savePersonalizationDraftLabel: string;
    sendAnswerLabel: string;
    skipOptionalFieldLabel: string;
    backendEvidenceTitle: string;
    backendReadyLabel: string;
    backendPendingLabel: string;
    backendBlockedLabel: string;
    allFieldsTitle: string;
    quickSuggestionsLabel: string;
    clearFieldLabel: string;
    chatHistoryTitle: string;
    chatMemoryNotice: string;
    draftSavedNotReadyNotice: string;
    answeredBadge: string;
    unansweredBadge: string;
    missingBadge: string;
    saveAndContinueButton: string;
    fields: Record<OnboardingPersonalizationFieldKey, OnboardingPersonalizationFieldCopy>;
  };
  'first-mission': OnboardingStepBaseCopy & {
    missionIdLabel: string;
    receiptIdLabel: string;
    riskLabel: string;
    riskLevels: Record<'low' | 'medium' | 'high', string>;
    mutationRequiredLabel: string;
    readOnlyLabel: string;
    networkRequiredLabel: string;
    offlineSafeLabel: string;
    recommendedModeLabel: string;
    expectedArtifactsLabel: string;
    promptPreviewLabel: string;
    saveTemplateDraftLabel: string;
    recordMissionLabel: string;
    recordedReceiptTitle: string;
    searchPlaceholder: string;
    recommendedForProfileBadge: string;
    draftNotExecutedNotice: string;
    awaitingReceiptTitle: string;
    awaitingReceiptDescription: string;
    receiptReferenceNotice: string;
    recordedAtLabel: string;
    checkReceiptLabel: string;
    emptyFilterNotice: string;
    saveAndContinueButton: string;
    finishSetupButton: string;
  };
}

export interface OnboardingErrorCopy {
  auth: {
    unauthenticatedTitle: string;
    unauthenticatedMessage: string;
    forbiddenTitle: string;
    forbiddenMessage: string;
    actionLabel: string;
  };
  validation: {
    title: string;
    message: string;
    credentialRejectedMessage: string;
  };
  conflict: {
    title: string;
    message: string;
    actionLabel: string;
    idempotencyTitle: string;
    idempotencyMessage: string;
  };
  network: {
    title: string;
    message: string;
    actionLabel: string;
  };
  internal: {
    title: string;
    message: string;
    actionLabel: string;
  };
}

export interface OnboardingCopyBundle {
  shell: {
    title: string;
    subtitle: string;
    loading: string;
    revisionLabel: string;
    localeLabel: string;
    rtlBadge: string;
    backToControl: string;
    resetButton: string;
    refreshButton: string;
    saveDraftButton: string;
    deferStepButton: string;
    skipStepButton: string;
    continueButton: string;
    previousButton: string;
    nextButton: string;
    requiredBadge: string;
    optionalBadge: string;
    emptyValue: string;
    evidenceRefsLabel: string;
    stepCounterLabel: string;
    scopeLabel: string;
    subjectLabel: string;
    workspaceLabel: string;
    dismissLabel: string;
    closeLabel: string;
    localeSearchPlaceholder: string;
    localeApplyAliasLabel: string;
    invalidLocaleMessage: string;
    catalogContentNotice: string;
    emptyCatalogTitle: string;
    emptyCatalogMessage: string;
    stepRailAriaLabel: string;
    mutationAppliedLabel: string;
    mutationAppliedMessage: string;
    draftSavedLabel: string;
    draftSavedMessage: string;
    loginLinkLabel: string;
    intentOnlyBadge: string;
    intentOnlyNotice: string;
    savingLabel: string;
    noEvidenceLabel: string;
    currentDraftLabel: string;
    unsavedChangesLabel: string;
    backendStatusLabel: string;
    clearSearchLabel: string;
    optionsMenuLabel: string;
    returnWorkspaceButton: string;
    saveAndContinueButton: string;
    finishSetupButton: string;
    providerReadyChip: string;
    providerConfiguredChip: string;
    providerUnconfiguredChip: string;
    showAllModelsLabel: string;
    showFewerModelsLabel: string;
    recommendedModelsLabel: string;
    showAllChannelsLabel: string;
    showFewerChannelsLabel: string;
    popularChannelsLabel: string;
  };
  catalogCopy: OnboardingCatalogCopy;
  steps: OnboardingStepsCopy;
  stepStatuses: Record<OnboardingJourneyStepStatus, { label: string; description: string }>;
  journeyStatuses: Record<OnboardingJourneyStatus, { label: string; summary: string }>;
  providerReadiness: Record<OnboardingProviderReadinessStatus, { label: string; description: string }>;
  errors: OnboardingErrorCopy;
  idempotentReplay: {
    title: string;
    message: string;
  };
  resetDialog: {
    title: string;
    description: string;
    confirmLabel: string;
    cancelLabel: string;
  };
  fallbackNotice: {
    title: string;
    message: string;
  };
}

export interface ResolvedOnboardingCopy extends OnboardingCopyBundle {
  locale: SupportedLocale;
  effectiveCopyLocale: OnboardingCopyLocale;
  endonym: string;
  isRtl: boolean;
  isFallbackTranslation: boolean;
}

export type OnboardingCopy = ResolvedOnboardingCopy;


export function buildOnboardingCopyBundle(
  t: Translator,
  locale: SupportedLocale = 'en',
): OnboardingCopyBundle {
  return {
    shell: {
      title: t('onboarding.shell.title'),
      subtitle: t('onboarding.shell.subtitle'),
      loading: t('onboarding.shell.loading'),
      revisionLabel: t('onboarding.shell.revisionLabel'),
      localeLabel: t('onboarding.shell.localeLabel'),
      rtlBadge: t('onboarding.shell.rtlBadge'),
      backToControl: t('onboarding.shell.backToControl'),
      resetButton: t('onboarding.shell.resetButton'),
      refreshButton: t('onboarding.shell.refreshButton'),
      saveDraftButton: t('onboarding.shell.saveDraftButton'),
      deferStepButton: t('onboarding.shell.deferStepButton'),
      skipStepButton: t('onboarding.shell.skipStepButton'),
      continueButton: t('onboarding.shell.continueButton'),
      previousButton: t('onboarding.shell.previousButton'),
      nextButton: t('onboarding.shell.nextButton'),
      requiredBadge: t('onboarding.shell.requiredBadge'),
      optionalBadge: t('onboarding.shell.optionalBadge'),
      emptyValue: t('onboarding.shell.emptyValue'),
      evidenceRefsLabel: t('onboarding.shell.evidenceRefsLabel'),
      stepCounterLabel: t('onboarding.shell.stepCounterLabel'),
      scopeLabel: t('onboarding.shell.scopeLabel'),
      subjectLabel: t('onboarding.shell.subjectLabel'),
      workspaceLabel: t('onboarding.shell.workspaceLabel'),
      dismissLabel: t('onboarding.shell.dismissLabel'),
      closeLabel: t('onboarding.shell.closeLabel'),
      localeSearchPlaceholder: t('onboarding.shell.localeSearchPlaceholder'),
      localeApplyAliasLabel: t('onboarding.shell.localeApplyAliasLabel'),
      invalidLocaleMessage: t('onboarding.shell.invalidLocaleMessage'),
      catalogContentNotice: '',
      emptyCatalogTitle: t('onboarding.shell.emptyCatalogTitle'),
      emptyCatalogMessage: t('onboarding.shell.emptyCatalogMessage'),
      stepRailAriaLabel: t('onboarding.shell.stepRailAriaLabel'),
      mutationAppliedLabel: t('onboarding.shell.mutationAppliedLabel'),
      mutationAppliedMessage: t('onboarding.shell.mutationAppliedMessage'),
      draftSavedLabel: t('onboarding.shell.mutationAppliedLabel'),
      draftSavedMessage: t('onboarding.shell.draftSavedMessage'),
      loginLinkLabel: t('onboarding.shell.loginLinkLabel'),
      intentOnlyBadge: t('onboarding.shell.intentOnlyBadge'),
      intentOnlyNotice: t('onboarding.shell.intentOnlyNotice'),
      savingLabel: t('onboarding.shell.savingLabel'),
      noEvidenceLabel: t('onboarding.shell.noEvidenceLabel'),
      currentDraftLabel: t('onboarding.shell.currentDraftLabel'),
      unsavedChangesLabel: t('onboarding.shell.unsavedChangesLabel'),
      backendStatusLabel: t('onboarding.shell.backendStatusLabel'),
      clearSearchLabel: t('onboarding.shell.clearSearchLabel'),
      optionsMenuLabel: t('onboarding.shell.optionsMenuLabel'),
      returnWorkspaceButton: t('onboarding.shell.backToControl'),
      saveAndContinueButton: t('onboarding.shell.saveAndContinueButton'),
      finishSetupButton: t('onboarding.shell.finishSetupButton'),
      providerReadyChip: t('onboarding.shell.providerReadyChip'),
      providerConfiguredChip: t('onboarding.shell.providerConfiguredChip'),
      providerUnconfiguredChip: t('onboarding.shell.providerUnconfiguredChip'),
      showAllModelsLabel: t('onboarding.shell.showAllModelsLabel'),
      showFewerModelsLabel: t('onboarding.shell.showFewerModelsLabel'),
      recommendedModelsLabel: t('onboarding.shell.recommendedModelsLabel'),
      showAllChannelsLabel: t('onboarding.shell.showAllChannelsLabel'),
      showFewerChannelsLabel: t('onboarding.shell.showFewerChannelsLabel'),
      popularChannelsLabel: t('onboarding.shell.popularChannelsLabel'),
    },
    catalogCopy: {
      profiles: {
      personal: {
        title: t('onboarding.catalogCopy.profiles.personal.title'),
        label: t('onboarding.catalogCopy.profiles.personal.title'),
        summary: t('onboarding.catalogCopy.profiles.personal.summary'),
        audience: t('onboarding.catalogCopy.profiles.personal.audience'),
        approvalTone: t('onboarding.catalogCopy.profiles.personal.approvalTone'),
        riskBoundary: t('onboarding.catalogCopy.profiles.personal.riskBoundary'),
      },
      creator: {
        title: t('onboarding.catalogCopy.profiles.creator.title'),
        label: t('onboarding.catalogCopy.profiles.creator.title'),
        summary: t('onboarding.catalogCopy.profiles.creator.summary'),
        audience: t('onboarding.catalogCopy.profiles.creator.audience'),
        approvalTone: t('onboarding.catalogCopy.profiles.creator.approvalTone'),
        riskBoundary: t('onboarding.catalogCopy.profiles.creator.riskBoundary'),
      },
      developer: {
        title: t('onboarding.catalogCopy.profiles.developer.title'),
        label: t('onboarding.catalogCopy.profiles.developer.title'),
        summary: t('onboarding.catalogCopy.profiles.developer.summary'),
        audience: t('onboarding.catalogCopy.profiles.developer.audience'),
        approvalTone: t('onboarding.catalogCopy.profiles.developer.approvalTone'),
        riskBoundary: t('onboarding.catalogCopy.profiles.developer.riskBoundary'),
      },
      business: {
        title: t('onboarding.catalogCopy.profiles.business.title'),
        label: t('onboarding.catalogCopy.profiles.business.title'),
        summary: t('onboarding.catalogCopy.profiles.business.summary'),
        audience: t('onboarding.catalogCopy.profiles.business.audience'),
        approvalTone: t('onboarding.catalogCopy.profiles.business.approvalTone'),
        riskBoundary: t('onboarding.catalogCopy.profiles.business.riskBoundary'),
      },
      power: {
        title: t('onboarding.catalogCopy.profiles.power.title'),
        label: t('onboarding.catalogCopy.profiles.power.title'),
        summary: t('onboarding.catalogCopy.profiles.power.summary'),
        audience: t('onboarding.catalogCopy.profiles.power.audience'),
        approvalTone: t('onboarding.catalogCopy.profiles.power.approvalTone'),
        riskBoundary: t('onboarding.catalogCopy.profiles.power.riskBoundary'),
      },
      },
      securityPresets: {
      personal: {
        title: t('onboarding.catalogCopy.securityPresets.personal.title'),
        label: t('onboarding.catalogCopy.securityPresets.personal.title'),
        summary: t('onboarding.catalogCopy.securityPresets.personal.summary'),
        audience: t('onboarding.catalogCopy.securityPresets.personal.audience'),
        operatorNotes: [
          t('onboarding.catalogCopy.securityPresets.personal.operatorNotes.0'),
          t('onboarding.catalogCopy.securityPresets.personal.operatorNotes.1'),
        ],
      },
      professional: {
        title: t('onboarding.catalogCopy.securityPresets.professional.title'),
        label: t('onboarding.catalogCopy.securityPresets.professional.title'),
        summary: t('onboarding.catalogCopy.securityPresets.professional.summary'),
        audience: t('onboarding.catalogCopy.securityPresets.professional.audience'),
        operatorNotes: [
          t('onboarding.catalogCopy.securityPresets.professional.operatorNotes.0'),
          t('onboarding.catalogCopy.securityPresets.professional.operatorNotes.1'),
        ],
      },
      enterprise: {
        title: t('onboarding.catalogCopy.securityPresets.enterprise.title'),
        label: t('onboarding.catalogCopy.securityPresets.enterprise.title'),
        summary: t('onboarding.catalogCopy.securityPresets.enterprise.summary'),
        audience: t('onboarding.catalogCopy.securityPresets.enterprise.audience'),
        operatorNotes: [
          t('onboarding.catalogCopy.securityPresets.enterprise.operatorNotes.0'),
          t('onboarding.catalogCopy.securityPresets.enterprise.operatorNotes.1'),
        ],
      },
      },
      missionTemplates: {
      'daily-assistant': {
        title: t('onboarding.catalogCopy.missionTemplates.daily-assistant.title'),
        label: t('onboarding.catalogCopy.missionTemplates.daily-assistant.title'),
        summary: t('onboarding.catalogCopy.missionTemplates.daily-assistant.summary'),
        prompt: t('onboarding.catalogCopy.missionTemplates.daily-assistant.prompt'),
      },
      'pdf-summary': {
        title: t('onboarding.catalogCopy.missionTemplates.pdf-summary.title'),
        label: t('onboarding.catalogCopy.missionTemplates.pdf-summary.title'),
        summary: t('onboarding.catalogCopy.missionTemplates.pdf-summary.summary'),
        prompt: t('onboarding.catalogCopy.missionTemplates.pdf-summary.prompt'),
      },
      'file-organization': {
        title: t('onboarding.catalogCopy.missionTemplates.file-organization.title'),
        label: t('onboarding.catalogCopy.missionTemplates.file-organization.title'),
        summary: t('onboarding.catalogCopy.missionTemplates.file-organization.summary'),
        prompt: t('onboarding.catalogCopy.missionTemplates.file-organization.prompt'),
      },
      'dev-repo-review': {
        title: t('onboarding.catalogCopy.missionTemplates.dev-repo-review.title'),
        label: t('onboarding.catalogCopy.missionTemplates.dev-repo-review.title'),
        summary: t('onboarding.catalogCopy.missionTemplates.dev-repo-review.summary'),
        prompt: t('onboarding.catalogCopy.missionTemplates.dev-repo-review.prompt'),
      },
      'safe-audit': {
        title: t('onboarding.catalogCopy.missionTemplates.safe-audit.title'),
        label: t('onboarding.catalogCopy.missionTemplates.safe-audit.title'),
        summary: t('onboarding.catalogCopy.missionTemplates.safe-audit.summary'),
        prompt: t('onboarding.catalogCopy.missionTemplates.safe-audit.prompt'),
      },
      },
    },
    steps: {
      installation: {
        title: t('onboarding.steps.installation.title'),
        subtitle: t('onboarding.steps.installation.subtitle'),
        description: t('onboarding.steps.installation.description'),
        startActionLabel: t('onboarding.steps.installation.startActionLabel'),
        resumeActionLabel: t('onboarding.steps.installation.resumeActionLabel'),
        startedLabel: t('onboarding.steps.installation.startedLabel'),
        surfaceLabel: t('onboarding.steps.installation.surfaceLabel'),
        localeLabel: t('onboarding.shell.localeLabel'),
        startedAtLabel: t('onboarding.steps.installation.startedLabel'),
        notStartedLabel: t('onboarding.steps.installation.notStartedLabel'),
        runtimeCheckTitle: t('onboarding.steps.installation.runtimeCheckTitle'),
        runtimeCheckDescription: t('onboarding.steps.installation.runtimeCheckDescription'),
        pillarStyleLabel: t('onboarding.steps.installation.pillarStyleLabel'),
        pillarAiLabel: t('onboarding.steps.installation.pillarAiLabel'),
        pillarChannelsLabel: t('onboarding.steps.installation.pillarChannelsLabel'),
        pillars: [
          t('onboarding.steps.installation.pillarStyleLabel'),
          t('onboarding.steps.installation.pillarAiLabel'),
          t('onboarding.steps.installation.pillarChannelsLabel'),
        ],
        pillarItems: [
          {
            id: 'style',
            label: t('onboarding.steps.installation.pillarStyleLabel'),
            summary: t('onboarding.steps.installation.pillarItems.0.summary'),
          },
          {
            id: 'ai',
            label: t('onboarding.steps.installation.pillarAiLabel'),
            summary: t('onboarding.steps.installation.pillarItems.1.summary'),
          },
          {
            id: 'channels',
            label: t('onboarding.steps.installation.pillarChannelsLabel'),
            summary: t('onboarding.steps.installation.pillarItems.2.summary'),
          },
        ],
      },
      profile: {
        title: t('onboarding.steps.profile.title'),
        subtitle: t('onboarding.steps.profile.subtitle'),
        description: t('onboarding.steps.profile.description'),
        selectActionLabel: t('onboarding.steps.profile.selectActionLabel'),
        selectedBadgeLabel: t('onboarding.steps.profile.selectedBadgeLabel'),
        audienceLabel: t('onboarding.steps.profile.audienceLabel'),
        postureLabel: t('onboarding.steps.profile.postureLabel'),
        dailyModeLabel: t('onboarding.steps.profile.dailyModeLabel'),
        detailModeLabel: t('onboarding.steps.profile.detailModeLabel'),
        autonomyLabel: t('onboarding.steps.profile.autonomyLabel'),
        explanationLabel: t('onboarding.steps.profile.explanationLabel'),
        approvalToneLabel: t('onboarding.steps.profile.approvalToneLabel'),
        riskBoundaryLabel: t('onboarding.steps.profile.riskBoundaryLabel'),
        suggestedChannelsLabel: t('onboarding.steps.profile.suggestedChannelsLabel'),
        suggestedCapabilitiesLabel: t('onboarding.steps.profile.suggestedCapabilitiesLabel'),
        saveAndContinueButton: t('onboarding.shell.saveAndContinueButton'),
      },
      provider: {
        title: t('onboarding.steps.provider.title'),
        subtitle: t('onboarding.steps.provider.subtitle'),
        description: t('onboarding.steps.provider.description'),
        categoryFilterAllLabel: t('onboarding.steps.provider.categoryFilterAllLabel'),
        categoryLabels: {
          cloud: t('onboarding.steps.provider.categoryLabels.cloud'),
          silicon: t('onboarding.steps.provider.categoryLabels.silicon'),
          asian_global: t('onboarding.steps.provider.categoryLabels.asian_global'),
          search_rag: t('onboarding.steps.provider.categoryLabels.search_rag'),
          local: t('onboarding.steps.provider.categoryLabels.local'),
          aggregator: t('onboarding.steps.provider.categoryLabels.aggregator'),
        },
        searchPlaceholder: t('onboarding.steps.provider.searchPlaceholder'),
        modelSearchPlaceholder: t('onboarding.steps.provider.modelSearchPlaceholder'),
        allowNullModelLabel: t('onboarding.steps.provider.allowNullModelLabel'),
        emptyProvidersNotice: t('onboarding.steps.provider.emptyProvidersNotice'),
        emptyModelsFilterNotice: t('onboarding.steps.provider.emptyModelsFilterNotice'),
        modelPickerSupplementTitle: t('onboarding.steps.provider.modelPickerSupplementTitle'),
        stateDraftTitle: t('onboarding.shell.currentDraftLabel'),
        stateAuthTitle: t('onboarding.steps.provider.stateAuthTitle'),
        stateProbeTitle: t('onboarding.steps.provider.stateProbeTitle'),
        stateReadyTitle: t('onboarding.steps.provider.stateReadyTitle'),
        runtimeEvidenceNotSeparatedNotice: t('onboarding.steps.provider.runtimeEvidenceNotSeparatedNotice'),
        selectedProviderLabel: t('onboarding.steps.provider.selectedProviderLabel'),
        selectedModelLabel: t('onboarding.steps.provider.selectedModelLabel'),
        catalogOnlyNotice: t('onboarding.steps.provider.catalogOnlyNotice'),
        protocolLabel: t('onboarding.steps.provider.protocolLabel'),
        runtimeSupportedLabel: t('onboarding.steps.provider.runtimeSupportedLabel'),
        runtimeUnsupportedLabel: t('onboarding.steps.provider.runtimeUnsupportedLabel'),
        authTypeLabel: t('onboarding.steps.provider.authTypeLabel'),
        noAuthTypeLabel: t('onboarding.steps.provider.noAuthTypeLabel'),
        modelSelectLabel: t('onboarding.steps.provider.modelSelectLabel'),
        noModelsNotice: t('onboarding.steps.provider.noModelsNotice'),
        dynamicCatalogFallbackNotice: t('onboarding.steps.provider.dynamicCatalogFallbackNotice'),
        partialDynamicCatalogFallbackNotice: t('onboarding.steps.provider.partialDynamicCatalogFallbackNotice'),
        modelPickerRoutesLabel: t('onboarding.steps.provider.modelPickerRoutesLabel'),
        modelPickerSelectedModelLabel: t('onboarding.steps.provider.modelPickerSelectedModelLabel'),
        activeProviderLabel: t('onboarding.steps.provider.activeProviderLabel'),
        activeModelLabel: t('onboarding.steps.provider.activeModelLabel'),
        readyCountLabel: t('onboarding.steps.provider.readyCountLabel'),
        credentialBoundaryNotice: t('onboarding.steps.provider.credentialBoundaryNotice'),
        saveProviderDraftLabel: t('onboarding.steps.provider.saveProviderDraftLabel'),
        providerReadyChip: t('onboarding.shell.providerReadyChip'),
        providerConfiguredChip: t('onboarding.shell.providerConfiguredChip'),
        providerUnconfiguredChip: t('onboarding.shell.providerUnconfiguredChip'),
        showAllModelsLabel: t('onboarding.shell.showAllModelsLabel'),
        showFewerModelsLabel: t('onboarding.shell.showFewerModelsLabel'),
        recommendedModelsLabel: t('onboarding.shell.recommendedModelsLabel'),
        syncCatalogLabel: t('onboarding.steps.provider.syncCatalogLabel'),
        browseProvidersLabel: t('onboarding.steps.provider.browseProvidersLabel'),
        browseModelsLabel: t('onboarding.steps.provider.browseModelsLabel'),
        extendedCatalogBadge: t('onboarding.steps.provider.extendedCatalogBadge'),
        extendedProviderNotice: t('onboarding.steps.provider.extendedProviderNotice'),
        guideSupportedGroupLabel: t('onboarding.steps.provider.guideSupportedGroupLabel'),
        extendedGroupLabel: t('onboarding.steps.provider.extendedGroupLabel'),
        dynamicSourceNote: t('onboarding.steps.provider.dynamicSourceNote'),
        modelSpecContextLabel: t('onboarding.steps.provider.modelSpecContextLabel'),
        modelSpecInputLabel: t('onboarding.steps.provider.modelSpecInputLabel'),
        modelSpecOutputLabel: t('onboarding.steps.provider.modelSpecOutputLabel'),
        modelSpecParamsLabel: t('onboarding.steps.provider.modelSpecParamsLabel'),
        modelSpecSupportsLabel: t('onboarding.steps.provider.modelSpecSupportsLabel'),
        modelHoverHint: t('onboarding.steps.provider.modelHoverHint'),
        capText: t('onboarding.steps.provider.capText'),
        capImage: t('onboarding.steps.provider.capImage'),
        capVideo: t('onboarding.steps.provider.capVideo'),
        capAudio: t('onboarding.steps.provider.capAudio'),
        capPdf: t('onboarding.steps.provider.capPdf'),
        capTools: t('onboarding.steps.provider.capTools'),
        capReasoning: t('onboarding.steps.provider.capReasoning'),
        capFiles: t('onboarding.steps.provider.capFiles'),
        saveAndContinueButton: t('onboarding.shell.saveAndContinueButton'),
      },
      security: {
        title: t('onboarding.steps.security.title'),
        subtitle: t('onboarding.steps.security.subtitle'),
        description: t('onboarding.steps.security.description'),
        securityProfileLabel: t('onboarding.steps.security.securityProfileLabel'),
        mcpProfileLabel: t('onboarding.steps.provider.capTools'),
        mcpAllowlistLabel: t('onboarding.steps.security.mcpAllowlistLabel'),
        skillPolicyLabel: t('onboarding.steps.security.skillPolicyLabel'),
        allowedSourcesLabel: t('onboarding.steps.security.allowedSourcesLabel'),
        strictByDefaultLabel: t('onboarding.steps.security.strictByDefaultLabel'),
        requireBaselineLabel: t('onboarding.steps.security.requireBaselineLabel'),
        operatorNotesLabel: t('onboarding.steps.security.operatorNotesLabel'),
        saveSecurityDraftLabel: t('onboarding.steps.security.saveSecurityDraftLabel'),
        draftIntentNotice: t('onboarding.steps.security.draftIntentNotice'),
        yesLabel: t('onboarding.steps.security.yesLabel'),
        noLabel: t('onboarding.steps.security.noLabel'),
        rulesLabel: t('onboarding.steps.security.rulesLabel'),
        emptyAllowlistLabel: t('onboarding.steps.security.emptyAllowlistLabel'),
        saveAndContinueButton: t('onboarding.shell.saveAndContinueButton'),
      },
      channels: {
        title: t('onboarding.steps.channels.title'),
        subtitle: t('onboarding.steps.channels.subtitle'),
        description: t('onboarding.steps.channels.description'),
        searchPlaceholder: t('onboarding.steps.channels.searchPlaceholder'),
        selectedCountLabel: t('onboarding.steps.profile.selectedBadgeLabel'),
        selectionLimitLabel: t('onboarding.steps.channels.selectionLimitLabel'),
        limitReachedNotice: t('onboarding.steps.channels.limitReachedNotice'),
        draftNotConnectedNotice: t('onboarding.steps.channels.draftNotConnectedNotice'),
        unsavedSelectionNotice: t('onboarding.steps.channels.unsavedSelectionNotice'),
        suggestedForProfileBadge: t('onboarding.steps.channels.suggestedForProfileBadge'),
        reviseDecisionHint: t('onboarding.steps.channels.reviseDecisionHint'),
        manifestReadyBadge: t('onboarding.steps.channels.manifestReadyBadge'),
        catalogEntryBadge: t('onboarding.steps.channels.catalogEntryBadge'),
        capabilitiesLabel: t('onboarding.steps.channels.capabilitiesLabel'),
        goodForLabel: t('onboarding.steps.profile.audienceLabel'),
        safetyNotesLabel: t('onboarding.steps.channels.safetyNotesLabel'),
        saveChannelsDraftLabel: t('onboarding.steps.channels.saveChannelsDraftLabel'),
        emptyFilterNotice: t('onboarding.steps.channels.emptyFilterNotice'),
        showAllChannelsLabel: t('onboarding.shell.showAllChannelsLabel'),
        showFewerChannelsLabel: t('onboarding.shell.showFewerChannelsLabel'),
        popularChannelsLabel: t('onboarding.shell.popularChannelsLabel'),
        channelDetailsTitle: t('onboarding.steps.channels.channelDetailsTitle'),
        channelAsksLaterLabel: t('onboarding.steps.channels.channelAsksLaterLabel'),
        channelNoCredentialsNowNotice: t('onboarding.steps.channels.channelNoCredentialsNowNotice'),
        inspectChannelAriaLabel: t('onboarding.steps.channels.inspectChannelAriaLabel'),
        saveAndContinueButton: t('onboarding.shell.saveAndContinueButton'),
      },
      personalization: {
        title: t('onboarding.steps.personalization.title'),
        subtitle: t('onboarding.steps.personalization.subtitle'),
        description: t('onboarding.steps.personalization.description'),
        chatIntro: t('onboarding.steps.personalization.chatIntro'),
        chatProgressLabel: t('onboarding.steps.personalization.chatProgressLabel'),
        identityNameLabel: t('onboarding.steps.personalization.identityNameLabel'),
        missingFieldsLabel: t('onboarding.steps.personalization.missingFieldsLabel'),
        savePersonalizationDraftLabel: t('onboarding.steps.personalization.savePersonalizationDraftLabel'),
        sendAnswerLabel: t('onboarding.steps.personalization.sendAnswerLabel'),
        skipOptionalFieldLabel: t('onboarding.shell.nextButton'),
        backendEvidenceTitle: t('onboarding.steps.personalization.backendEvidenceTitle'),
        backendReadyLabel: t('onboarding.steps.personalization.backendReadyLabel'),
        backendPendingLabel: t('onboarding.steps.personalization.backendPendingLabel'),
        backendBlockedLabel: t('onboarding.steps.personalization.backendBlockedLabel'),
        allFieldsTitle: t('onboarding.steps.personalization.allFieldsTitle'),
        quickSuggestionsLabel: t('onboarding.steps.personalization.quickSuggestionsLabel'),
        clearFieldLabel: t('onboarding.shell.clearSearchLabel'),
        chatHistoryTitle: t('onboarding.steps.personalization.chatHistoryTitle'),
        chatMemoryNotice: t('onboarding.steps.personalization.chatMemoryNotice'),
        draftSavedNotReadyNotice: t('onboarding.steps.personalization.draftSavedNotReadyNotice'),
        answeredBadge: t('onboarding.steps.personalization.answeredBadge'),
        unansweredBadge: t('onboarding.steps.personalization.unansweredBadge'),
        missingBadge: t('onboarding.shell.requiredBadge'),
        saveAndContinueButton: t('onboarding.shell.saveAndContinueButton'),
        fields: {
        avatar: {
          label: 'Avatar',
          prompt: 'Choose an avatar style for your assistant.',
          placeholder: 'orb',
          help: 'Visual identity used across desktop and chat.',
          suggestions: ['orb', 'cat', 'sparkles'],
        },
        agentName: {
          label: t('onboarding.steps.personalization.fields.agentName.label'),
          prompt: t('onboarding.steps.personalization.fields.agentName.prompt'),
          placeholder: 'Zavorth',
          help: t('onboarding.steps.personalization.fields.agentName.help'),
          suggestions: ['Zavorth', t('onboarding.steps.personalization.fields.agentName.suggestions.1'), t('onboarding.steps.personalization.fields.agentName.suggestions.2')],
        },
        userName: {
          label: t('onboarding.steps.personalization.fields.userName.label'),
          prompt: t('onboarding.steps.personalization.fields.userName.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.userName.placeholder'),
          help: t('onboarding.steps.personalization.fields.userName.help'),
          suggestions: [t('onboarding.steps.personalization.fields.userName.suggestions.0'), t('onboarding.steps.personalization.fields.userName.suggestions.1'), t('onboarding.steps.personalization.fields.userName.suggestions.2')],
        },
        preferredAddress: {
          label: t('onboarding.steps.personalization.fields.preferredAddress.label'),
          prompt: t('onboarding.steps.personalization.fields.preferredAddress.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.userName.suggestions.0'),
          help: t('onboarding.steps.personalization.fields.preferredAddress.help'),
          suggestions: [t('onboarding.steps.personalization.fields.preferredAddress.suggestions.0'), t('onboarding.steps.personalization.fields.preferredAddress.suggestions.1'), t('onboarding.steps.personalization.fields.preferredAddress.suggestions.2')],
        },
        primaryLanguage: {
          label: t('onboarding.steps.personalization.fields.primaryLanguage.label'),
          prompt: t('onboarding.steps.personalization.fields.primaryLanguage.prompt'),
          placeholder: locale,
          help: t('onboarding.steps.personalization.fields.primaryLanguage.help'),
        },
        preferredTone: {
          label: t('onboarding.steps.personalization.fields.preferredTone.label'),
          prompt: t('onboarding.steps.personalization.fields.preferredTone.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.preferredTone.placeholder'),
          help: t('onboarding.steps.personalization.fields.preferredTone.help'),
          suggestions: [t('onboarding.steps.personalization.fields.preferredTone.suggestions.0'), t('onboarding.steps.personalization.fields.preferredTone.suggestions.1'), t('onboarding.steps.personalization.fields.preferredTone.suggestions.2')],
        },
        responseDensity: {
          label: t('onboarding.steps.personalization.fields.responseDensity.label'),
          prompt: t('onboarding.steps.personalization.fields.responseDensity.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.responseDensity.placeholder'),
          help: t('onboarding.steps.personalization.fields.responseDensity.help'),
          suggestions: [t('onboarding.steps.personalization.fields.responseDensity.suggestions.0'), t('onboarding.steps.personalization.fields.responseDensity.suggestions.1'), t('onboarding.steps.personalization.fields.responseDensity.suggestions.2')],
        },
        initiativeLevel: {
          label: t('onboarding.steps.personalization.fields.initiativeLevel.label'),
          prompt: t('onboarding.steps.personalization.fields.initiativeLevel.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.initiativeLevel.placeholder'),
          help: t('onboarding.steps.personalization.fields.initiativeLevel.help'),
          suggestions: [t('onboarding.steps.personalization.fields.initiativeLevel.suggestions.0'), t('onboarding.steps.personalization.fields.initiativeLevel.suggestions.1'), t('onboarding.steps.personalization.fields.initiativeLevel.suggestions.2')],
        },
        candorLevel: {
          label: t('onboarding.steps.personalization.fields.candorLevel.label'),
          prompt: t('onboarding.steps.personalization.fields.candorLevel.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.candorLevel.placeholder'),
          help: t('onboarding.steps.personalization.fields.candorLevel.help'),
          suggestions: [t('onboarding.steps.personalization.fields.candorLevel.suggestions.0'), t('onboarding.steps.personalization.fields.candorLevel.suggestions.1'), t('onboarding.steps.personalization.fields.candorLevel.suggestions.2')],
        },
        challengePreference: {
          label: t('onboarding.steps.personalization.fields.challengePreference.label'),
          prompt: t('onboarding.steps.personalization.fields.challengePreference.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.challengePreference.placeholder'),
          help: t('onboarding.steps.personalization.fields.challengePreference.help'),
          suggestions: [t('onboarding.steps.personalization.fields.challengePreference.suggestions.0'), t('onboarding.steps.personalization.fields.challengePreference.suggestions.1'), t('onboarding.steps.personalization.fields.challengePreference.suggestions.2')],
        },
        externalActionPosture: {
          label: t('onboarding.steps.personalization.fields.externalActionPosture.label'),
          prompt: t('onboarding.steps.personalization.fields.externalActionPosture.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.externalActionPosture.placeholder'),
          help: t('onboarding.steps.personalization.fields.externalActionPosture.help'),
          suggestions: [t('onboarding.steps.personalization.fields.externalActionPosture.suggestions.0'), t('onboarding.steps.personalization.fields.externalActionPosture.suggestions.1'), t('onboarding.steps.personalization.fields.externalActionPosture.suggestions.2')],
        },
        domain: {
          label: t('onboarding.steps.personalization.fields.domain.label'),
          prompt: t('onboarding.steps.personalization.fields.domain.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.domain.placeholder'),
          help: t('onboarding.steps.personalization.fields.domain.help'),
          suggestions: [t('onboarding.steps.personalization.fields.domain.suggestions.0'), t('onboarding.steps.personalization.fields.domain.suggestions.1'), t('onboarding.steps.personalization.fields.domain.suggestions.2')],
        },
        learningStyle: {
          label: t('onboarding.steps.personalization.fields.learningStyle.label'),
          prompt: t('onboarding.steps.personalization.fields.learningStyle.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.learningStyle.placeholder'),
          help: t('onboarding.steps.personalization.fields.learningStyle.help'),
          suggestions: [t('onboarding.steps.personalization.fields.learningStyle.suggestions.0'), t('onboarding.steps.personalization.fields.learningStyle.suggestions.1'), t('onboarding.steps.personalization.fields.learningStyle.suggestions.2')],
        },
        errorHandlingDefault: {
          label: t('onboarding.steps.personalization.fields.errorHandlingDefault.label'),
          prompt: t('onboarding.steps.personalization.fields.errorHandlingDefault.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.errorHandlingDefault.placeholder'),
          help: t('onboarding.steps.personalization.fields.errorHandlingDefault.help'),
          suggestions: [t('onboarding.steps.personalization.fields.errorHandlingDefault.suggestions.0'), t('onboarding.steps.personalization.fields.errorHandlingDefault.suggestions.1'), t('onboarding.steps.personalization.fields.errorHandlingDefault.suggestions.2')],
        },
        outputFormatDefault: {
          label: t('onboarding.steps.personalization.fields.outputFormatDefault.label'),
          prompt: t('onboarding.steps.personalization.fields.outputFormatDefault.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.outputFormatDefault.placeholder'),
          help: t('onboarding.steps.personalization.fields.outputFormatDefault.help'),
          suggestions: [t('onboarding.steps.personalization.fields.outputFormatDefault.suggestions.0'), t('onboarding.steps.personalization.fields.outputFormatDefault.suggestions.1'), t('onboarding.steps.personalization.fields.outputFormatDefault.suggestions.2')],
        },
        weekendPolicy: {
          label: t('onboarding.steps.personalization.fields.weekendPolicy.label'),
          prompt: t('onboarding.steps.personalization.fields.weekendPolicy.prompt'),
          placeholder: t('onboarding.steps.personalization.fields.weekendPolicy.placeholder'),
          help: t('onboarding.steps.personalization.fields.weekendPolicy.help'),
          suggestions: [t('onboarding.steps.personalization.fields.weekendPolicy.suggestions.0'), t('onboarding.steps.personalization.fields.weekendPolicy.suggestions.1'), t('onboarding.steps.personalization.fields.weekendPolicy.suggestions.2')],
        },
        timezone: {
          label: t('onboarding.steps.personalization.fields.timezone.label'),
          prompt: t('onboarding.steps.personalization.fields.timezone.prompt'),
          placeholder: 'UTC',
          help: t('onboarding.steps.personalization.fields.timezone.help'),
        },
        },
      },
      'first-mission': {
        title: t('onboarding.steps.first-mission.title'),
        subtitle: t('onboarding.steps.first-mission.subtitle'),
        description: t('onboarding.steps.first-mission.description'),
        missionIdLabel: t('onboarding.steps.first-mission.missionIdLabel'),
        receiptIdLabel: t('onboarding.steps.first-mission.receiptIdLabel'),
        riskLabel: t('onboarding.steps.first-mission.riskLabel'),
        riskLevels: {
          low: t('onboarding.steps.first-mission.riskLevels.low'),
          medium: t('onboarding.steps.first-mission.riskLevels.medium'),
          high: t('onboarding.steps.personalization.backendBlockedLabel'),
        },
        mutationRequiredLabel: t('onboarding.steps.first-mission.mutationRequiredLabel'),
        readOnlyLabel: t('onboarding.steps.first-mission.readOnlyLabel'),
        networkRequiredLabel: t('onboarding.steps.first-mission.networkRequiredLabel'),
        offlineSafeLabel: t('onboarding.steps.first-mission.offlineSafeLabel'),
        recommendedModeLabel: t('onboarding.steps.profile.dailyModeLabel'),
        expectedArtifactsLabel: t('onboarding.steps.first-mission.expectedArtifactsLabel'),
        promptPreviewLabel: t('onboarding.steps.first-mission.promptPreviewLabel'),
        saveTemplateDraftLabel: t('onboarding.steps.first-mission.saveTemplateDraftLabel'),
        recordMissionLabel: t('onboarding.steps.first-mission.recordMissionLabel'),
        recordedReceiptTitle: t('onboarding.steps.first-mission.recordedReceiptTitle'),
        searchPlaceholder: t('onboarding.steps.first-mission.searchPlaceholder'),
        recommendedForProfileBadge: t('onboarding.steps.first-mission.recommendedForProfileBadge'),
        draftNotExecutedNotice: t('onboarding.steps.first-mission.draftNotExecutedNotice'),
        awaitingReceiptTitle: t('onboarding.steps.first-mission.awaitingReceiptTitle'),
        awaitingReceiptDescription: t('onboarding.steps.first-mission.awaitingReceiptDescription'),
        receiptReferenceNotice: t('onboarding.steps.first-mission.receiptReferenceNotice'),
        recordedAtLabel: t('onboarding.steps.first-mission.recordedAtLabel'),
        checkReceiptLabel: t('onboarding.steps.first-mission.checkReceiptLabel'),
        emptyFilterNotice: t('onboarding.steps.first-mission.emptyFilterNotice'),
        saveAndContinueButton: t('onboarding.shell.saveAndContinueButton'),
        finishSetupButton: t('onboarding.shell.finishSetupButton'),
      },
    },
    stepStatuses: {
      pending: { label: t('onboarding.stepStatuses.pending.label'), description: t('onboarding.stepStatuses.pending.description') },
      in_progress: { label: t('onboarding.stepStatuses.in_progress.label'), description: t('onboarding.stepStatuses.in_progress.description') },
      deferred: { label: t('onboarding.stepStatuses.deferred.label'), description: t('onboarding.stepStatuses.deferred.description') },
      skipped: { label: t('onboarding.stepStatuses.skipped.label'), description: t('onboarding.stepStatuses.skipped.description') },
      done: { label: t('onboarding.stepStatuses.done.label'), description: t('onboarding.stepStatuses.done.description') },
      blocked: { label: t('onboarding.stepStatuses.blocked.label'), description: t('onboarding.stepStatuses.blocked.description') },
    },
    journeyStatuses: {
      in_progress: { label: t('onboarding.stepStatuses.in_progress.label'), summary: t('onboarding.journeyStatuses.in_progress.summary') },
      ready: { label: t('onboarding.shell.providerReadyChip'), summary: t('onboarding.journeyStatuses.ready.summary') },
      attention: { label: t('onboarding.journeyStatuses.attention.label'), summary: t('onboarding.journeyStatuses.attention.summary') },
    },
    providerReadiness: {
      ready: { label: t('onboarding.shell.providerReadyChip'), description: t('onboarding.providerReadiness.ready.description') },
      missing_auth: { label: t('onboarding.providerReadiness.missing_auth.label'), description: t('onboarding.providerReadiness.missing_auth.description') },
      needs_probe: { label: t('onboarding.providerReadiness.needs_probe.label'), description: t('onboarding.providerReadiness.needs_probe.description') },
      attention: { label: t('onboarding.journeyStatuses.attention.label'), description: t('onboarding.providerReadiness.attention.description') },
      blocked: { label: t('onboarding.stepStatuses.blocked.label'), description: t('onboarding.providerReadiness.blocked.description') },
    },
    errors: {
      auth: {
        unauthenticatedTitle: t('onboarding.errors.auth.unauthenticatedTitle'),
        unauthenticatedMessage: t('onboarding.errors.auth.unauthenticatedMessage'),
        forbiddenTitle: t('onboarding.errors.auth.forbiddenTitle'),
        forbiddenMessage: t('onboarding.errors.auth.forbiddenMessage'),
        actionLabel: t('onboarding.shell.loginLinkLabel'),
      },
      validation: {
        title: t('onboarding.errors.validation.title'),
        message: t('onboarding.errors.validation.message'),
        credentialRejectedMessage: t('onboarding.errors.validation.credentialRejectedMessage'),
      },
      conflict: {
        title: t('onboarding.errors.conflict.title'),
        message: t('onboarding.errors.conflict.message'),
        actionLabel: t('onboarding.errors.conflict.actionLabel'),
        idempotencyTitle: t('onboarding.errors.conflict.idempotencyTitle'),
        idempotencyMessage: t('onboarding.errors.conflict.idempotencyMessage'),
      },
      network: {
        title: t('onboarding.errors.network.title'),
        message: t('onboarding.errors.network.message'),
        actionLabel: t('onboarding.errors.network.actionLabel'),
      },
      internal: {
        title: t('onboarding.errors.internal.title'),
        message: t('onboarding.errors.internal.message'),
        actionLabel: t('onboarding.errors.internal.actionLabel'),
      },
    },
    idempotentReplay: {
      title: t('onboarding.idempotentReplay.title'),
      message: t('onboarding.idempotentReplay.message'),
    },
    resetDialog: {
      title: t('onboarding.resetDialog.title'),
      description: t('onboarding.resetDialog.description'),
      confirmLabel: t('onboarding.resetDialog.confirmLabel'),
      cancelLabel: t('onboarding.resetDialog.cancelLabel'),
    },
    fallbackNotice: {
      title: '',
      message: '',
    },
  };
}

export function tryResolveOnboardingLocale(input?: string | null): SupportedLocale | null {
  const raw = String(input ?? '').trim();
  if (!raw) {
    return null;
  }
  const direct = resolveLocaleTag(raw);
  if (direct) {
    return direct;
  }
  const detailed = resolveLocaleDetailed(raw);
  if (detailed.exact) {
    return detailed.locale === 'fil' ? 'phi' : (detailed.locale as SupportedLocale);
  }
  return null;
}

export function resolveOnboardingLocale(input?: string | null): SupportedLocale {
  return tryResolveOnboardingLocale(input) ?? 'en';
}

export function getOnboardingLanguageSuggestions(
  locale: string,
  detectedLocales: readonly string[] = [],
): SupportedLocale[] {
  const current = resolveOnboardingLocale(locale);
  const currentIndex = SUPPORTED_LOCALES.indexOf(current);
  const registryOrder = [
    ...SUPPORTED_LOCALES.slice(currentIndex),
    ...SUPPORTED_LOCALES.slice(0, currentIndex),
  ];
  const detected = detectedLocales.map((candidate) => tryResolveOnboardingLocale(candidate));
  return [...new Set([current, ...detected, ...registryOrder].filter(
    (candidate): candidate is SupportedLocale => candidate !== null,
  ))].slice(0, 3);
}

export function isRtlOnboardingLocale(locale?: string | SupportedLocale | null): boolean {
  const resolved = resolveOnboardingLocale(locale);
  return RTL_LOCALES.has(resolved);
}

function toUiLocale(locale: SupportedLocale): ZavorthLocale {
  return locale === 'phi' ? 'fil' : locale;
}

export function getOnboardingCopy(locale?: string | null): ResolvedOnboardingCopy {
  const resolved = resolveOnboardingLocale(locale);
  const uiLocale = toUiLocale(resolved);
  const translator = createTranslator(uiLocale, DICTIONARIES[uiLocale]);
  const bundle = buildOnboardingCopyBundle(translator, resolved);

  return {
    ...bundle,
    locale: resolved,
    effectiveCopyLocale: resolved,
    endonym: LOCALE_ENDONYMS[resolved],
    isRtl: RTL_LOCALES.has(resolved),
    isFallbackTranslation: false,
  };
}
export interface CatalogProfileInput {
  readonly id: string;
  readonly label?: string;
  readonly title?: string;
  readonly summary?: string;
  readonly audience?: string;
  readonly approvalTone?: string;
  readonly riskBoundary?: string;
}

export interface CatalogSecurityPresetInput {
  readonly id: string;
  readonly label?: string;
  readonly title?: string;
  readonly summary?: string;
  readonly audience?: string;
  readonly operatorNotes?: readonly string[];
}

export interface CatalogMissionTemplateInput {
  readonly id: string;
  readonly label?: string;
  readonly title?: string;
  readonly summary?: string;
  readonly prompt?: string;
}

function resolveCopyBundleFromArg(
  arg: OnboardingCopyBundle | CatalogProfileInput | CatalogSecurityPresetInput | CatalogMissionTemplateInput | string | null | undefined,
): OnboardingCopyBundle | null {
  if (!arg) {
    return null;
  }
  if (typeof arg === 'string') {
    return getOnboardingCopy(arg);
  }
  if ('catalogCopy' in arg && arg.catalogCopy) {
    return arg;
  }
  return null;
}

/**
 * Returns human-friendly localized profile copy (`title`, `label`, `summary`,
 * `audience`, `approvalTone`, `riskBoundary`), falling back cleanly to the
 * catalog item fields for unknown profile IDs. Accepts `(copy, profile)` or
 * `(profile, copy)`.
 */
export function getLocalizedProfileCopy(
  first: OnboardingCopyBundle | CatalogProfileInput | string,
  second?: CatalogProfileInput | OnboardingCopyBundle | string | null,
): OnboardingLocalizedProfileCopy {
  const bundle = resolveCopyBundleFromArg(first) ?? resolveCopyBundleFromArg(second) ?? getOnboardingCopy('en');
  const item: CatalogProfileInput =
    typeof first === 'object' && first !== null && 'id' in first
      ? first
      : typeof second === 'object' && second !== null && 'id' in second
        ? second
        : { id: typeof first === 'string' ? first : String(second ?? '') };

  const localized = bundle.catalogCopy.profiles[item.id];
  const fallbackLabel = item.label ?? item.title ?? item.id;
  return {
    title: localized?.title ?? fallbackLabel,
    label: localized?.label ?? fallbackLabel,
    summary: localized?.summary ?? item.summary ?? '',
    audience: localized?.audience ?? item.audience ?? '',
    approvalTone: localized?.approvalTone ?? item.approvalTone ?? '',
    riskBoundary: localized?.riskBoundary ?? item.riskBoundary ?? '',
  };
}

/**
 * Returns human-friendly localized security preset copy (`title`, `label`,
 * `summary`, `audience`, `operatorNotes`), falling back cleanly to the catalog
 * preset fields for unknown IDs. Accepts `(copy, preset)` or `(preset, copy)`.
 */
export function getLocalizedSecurityCopy(
  first: OnboardingCopyBundle | CatalogSecurityPresetInput | string,
  second?: CatalogSecurityPresetInput | OnboardingCopyBundle | string | null,
): OnboardingLocalizedSecurityPresetCopy {
  const bundle = resolveCopyBundleFromArg(first) ?? resolveCopyBundleFromArg(second) ?? getOnboardingCopy('en');
  const item: CatalogSecurityPresetInput =
    typeof first === 'object' && first !== null && 'id' in first
      ? first
      : typeof second === 'object' && second !== null && 'id' in second
        ? second
        : { id: typeof first === 'string' ? first : String(second ?? '') };

  const localized = bundle.catalogCopy.securityPresets[item.id];
  const fallbackLabel = item.label ?? item.title ?? item.id;
  return {
    title: localized?.title ?? fallbackLabel,
    label: localized?.label ?? fallbackLabel,
    summary: localized?.summary ?? item.summary ?? '',
    audience: localized?.audience ?? item.audience ?? '',
    operatorNotes: localized?.operatorNotes ?? (item.operatorNotes ? [...item.operatorNotes] : []),
  };
}

/**
 * Returns human-friendly localized mission template copy (`title`, `label`,
 * `summary`, `prompt`), falling back cleanly to the catalog template fields
 * for unknown IDs. Accepts `(copy, template)` or `(template, copy)`.
 */
export function getLocalizedMissionCopy(
  first: OnboardingCopyBundle | CatalogMissionTemplateInput | string,
  second?: CatalogMissionTemplateInput | OnboardingCopyBundle | string | null,
): OnboardingLocalizedMissionTemplateCopy {
  const bundle = resolveCopyBundleFromArg(first) ?? resolveCopyBundleFromArg(second) ?? getOnboardingCopy('en');
  const item: CatalogMissionTemplateInput =
    typeof first === 'object' && first !== null && 'id' in first
      ? first
      : typeof second === 'object' && second !== null && 'id' in second
        ? second
        : { id: typeof first === 'string' ? first : String(second ?? '') };

  const localized = bundle.catalogCopy.missionTemplates[item.id];
  const fallbackLabel = item.label ?? item.title ?? item.id;
  return {
    title: localized?.title ?? fallbackLabel,
    label: localized?.label ?? fallbackLabel,
    summary: localized?.summary ?? item.summary ?? '',
    prompt: localized?.prompt ?? item.prompt ?? '',
  };
}
