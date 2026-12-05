// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activeSurfaceStore,
  closeSurface,
  openOnboardingFromLink,
  openSurface,
  previousSurfaceStore,
} from '../src/core/shell/SurfaceBus';
import { localeStore } from '../src/core/i18n/LocaleBus';
import {
  SUPPORTED_LOCALES,
  getOnboardingCopy,
  isRtlOnboardingLocale,
  resolveOnboardingLocale,
} from '../src/core/onboarding/onboardingI18n';
import {
  assertNoOnboardingCredentialMaterial,
  findOnboardingCredentialField,
  mergePersonalizationAnswers,
} from '../src/core/onboarding/onboardingClient';
import {
  PERSONALIZATION_ANSWER_KEYS,
  type OnboardingJourneySnapshot,
  type OnboardingOperationalStep,
  type OnboardingProfileId,
  type UnifiedOnboardingCatalogPayload,
  type UnifiedOnboardingChannelCatalogItem,
} from '../src/core/onboarding/onboardingTypes';
import { OnboardingSurface } from '../src/presentation/zones/onboarding/OnboardingSurface';
import { ChannelsStep } from '../src/presentation/zones/onboarding/steps/ChannelsStep';
import { FirstMissionStep } from '../src/presentation/zones/onboarding/steps/FirstMissionStep';
import { ProviderStep } from '../src/presentation/zones/onboarding/steps/ProviderStep';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function createCatalogFixture(): UnifiedOnboardingCatalogPayload {
  const channelIds = [
    'telegram',
    'discord',
    'whatsapp',
    'instagram',
    'slack',
    'signal',
    'imessage',
    'teams',
    'email',
    'matrix',
    'feishu',
    'google-chat',
    'irc',
    'zalo',
    'wecom',
    'weixin',
    'yuanbao',
    'sms',
    'home-assistant',
    'voice-call',
    'google-meet',
    'line',
    'twitch',
    'qq',
    'nextcloud-talk',
    'mattermost',
    'synology-chat',
    'clickclack',
    'nostr',
    'a2a',
    'ntfy',
    'x',
    'twilio',
    'zulip',
  ] as const;

  return {
    contractVersion: 'zavorth-onboarding-journey/1',
    generatedAt: '2026-11-22T06:00:00.000Z',
    modelCatalog: {
      dynamicAvailable: false,
      usingStaticFallback: true,
    },
    profiles: [
      {
        id: 'personal',
        label: 'Personal',
        audience: 'Daily users',
        summary: 'Fast autonomous help for routine tasks.',
        posture: { dailyMode: 'personal', detailMode: 'simple', autonomy: 'full', explanation: 'plain' },
        firstMissionIds: ['daily-assistant'],
        suggestedChannels: ['telegram'],
        suggestedCapabilities: ['reminders'],
        approvalTone: 'Minimal interruptions',
        riskBoundary: 'Ask on external sends',
      },
      {
        id: 'creator',
        label: 'Creator',
        audience: 'Content builders',
        summary: 'Draft and research with source previews.',
        posture: { dailyMode: 'personal', detailMode: 'simple', autonomy: 'balanced', explanation: 'guided' },
        firstMissionIds: ['pdf-summary'],
        suggestedChannels: ['telegram'],
        suggestedCapabilities: ['drafting'],
        approvalTone: 'Preview before publish',
        riskBoundary: 'Publishing requires approval',
      },
      {
        id: 'developer',
        label: 'Developer',
        audience: 'Software builders',
        summary: 'Code-aware reviews, diffs, and tests.',
        posture: { dailyMode: 'personal', detailMode: 'advanced', autonomy: 'advanced', explanation: 'technical' },
        firstMissionIds: ['dev-repo-review'],
        suggestedChannels: ['cli'],
        suggestedCapabilities: ['code-review'],
        approvalTone: 'Show diffs before mutation',
        riskBoundary: 'Shell and writes are policy gated',
      },
      {
        id: 'business',
        label: 'Business',
        audience: 'Teams',
        summary: 'Audit-heavy operation with receipts.',
        posture: { dailyMode: 'governed', detailMode: 'advanced', autonomy: 'business', explanation: 'audit' },
        firstMissionIds: ['safe-audit'],
        suggestedChannels: ['email'],
        suggestedCapabilities: ['receipts'],
        approvalTone: 'Scoped and auditable',
        riskBoundary: 'Policy evidence required',
      },
      {
        id: 'power',
        label: 'Power',
        audience: 'Advanced operators',
        summary: 'Maximum runtime visibility under governance.',
        posture: { dailyMode: 'governed', detailMode: 'advanced', autonomy: 'advanced', explanation: 'technical' },
        firstMissionIds: ['safe-audit'],
        suggestedChannels: ['telegram'],
        suggestedCapabilities: ['provider-mesh'],
        approvalTone: 'Expose budgets and receipts',
        riskBoundary: 'Policy Broker governs execution',
      },
    ],
    providers: [
      {
        id: 'openai',
        name: 'OpenAI',
        category: 'cloud',
        protocol: 'openai_compatible',
        runtimeSupported: true,
        authType: null,
        models: [
          { id: 'gpt-4o', name: 'GPT-4o', contextLength: 128000, source: 'static' },
          { id: 'gpt-4.1', name: 'GPT-4.1', contextLength: 128000, source: 'static' },
        ],
      },
      {
        id: 'liteLLM',
        name: 'liteLLM',
        category: 'aggregator',
        protocol: 'openai_compatible',
        runtimeSupported: true,
        authType: null,
        models: [],
      },
      {
        id: 'llama.cpp',
        name: 'llama.cpp',
        category: 'local',
        protocol: 'openai_compatible',
        runtimeSupported: true,
        authType: null,
        models: [],
      },
    ],
    securityPresets: [
      {
        id: 'personal',
        aliases: ['home'],
        label: 'Personal',
        audience: 'Personal workstation',
        summary: 'Low friction with dangerous MCP blocking.',
        securityProfile: 'personal',
        mcpPolicy: { profile: 'safe', allowlist: [] },
        skillPolicy: { defaultPolicy: 'allow', allowedSourceIds: ['zavorth-native'], rules: [] },
        continuousSecurity: { strictByDefault: false, requireBaseline: false },
        operatorNotes: ['Blocks dangerous MCP tools.'],
      },
      {
        id: 'professional',
        aliases: ['pro'],
        label: 'Professional',
        audience: 'Builders',
        summary: 'Balanced policy with baseline checks.',
        securityProfile: 'professional',
        mcpPolicy: { profile: 'trusted', allowlist: [] },
        skillPolicy: { defaultPolicy: 'allow', allowedSourceIds: ['zavorth-native'], rules: [] },
        continuousSecurity: { strictByDefault: true, requireBaseline: true },
        operatorNotes: ['Requires security baseline.'],
      },
      {
        id: 'enterprise',
        aliases: ['org'],
        label: 'Enterprise',
        audience: 'Teams',
        summary: 'Strict deny-by-default governance.',
        securityProfile: 'enterprise',
        mcpPolicy: { profile: 'trusted', allowlist: [] },
        skillPolicy: { defaultPolicy: 'deny', allowedSourceIds: ['zavorth-native'], rules: [] },
        continuousSecurity: { strictByDefault: true, requireBaseline: true },
        operatorNotes: ['Strict enforcement.'],
      },
    ],
    channels: channelIds.map((id): UnifiedOnboardingChannelCatalogItem => ({
      id,
      label: id,
      aliases: [],
      summary: `Channel ${id}`,
      description: `Description ${id}`,
      hasManifest: true,
      supportLevel: 'native',
      category: 'remote',
      tags: [],
      capabilities: ['chat'],
      defaultMode: 'api',
      safetyNotes: [],
      goodFor: [],
      onboardingQuestions: id === 'telegram'
        ? [
            {
              id: 'telegram_bot_token',
              label: 'Telegram bot token',
              type: 'secret',
              required: true,
              help: 'Paste the bot token created through BotFather.',
            },
            {
              id: 'telegram_allowed_user_ids',
              label: 'Allowed operators',
              type: 'text',
              required: true,
              help: 'Comma-separated user ids authorized to operate the bot.',
            },
          ]
        : [],
    })),
    missionTemplates: [
      {
        id: 'dev-repo-review',
        label: 'Dev repo review',
        summary: 'Read-only repo risk review.',
        prompt: 'Review repo',
        defaultRisk: 'low',
        requiresMutation: false,
        requiresNetwork: false,
        recommendedMode: 'personal',
        expectedArtifacts: ['risk-summary'],
      },
      {
        id: 'pdf-summary',
        label: 'PDF summary',
        summary: 'Summarize a local PDF.',
        prompt: 'Summarize PDF',
        defaultRisk: 'low',
        requiresMutation: false,
        requiresNetwork: false,
        recommendedMode: 'personal',
        expectedArtifacts: ['summary'],
      },
      {
        id: 'file-organization',
        label: 'File organization',
        summary: 'Preview a folder plan.',
        prompt: 'Organize folder',
        defaultRisk: 'medium',
        requiresMutation: true,
        requiresNetwork: false,
        recommendedMode: 'personal',
        expectedArtifacts: ['plan'],
      },
      {
        id: 'daily-assistant',
        label: 'Daily assistant',
        summary: 'Prepare a local daily summary.',
        prompt: 'Daily summary',
        defaultRisk: 'low',
        requiresMutation: false,
        requiresNetwork: false,
        recommendedMode: 'personal',
        expectedArtifacts: ['daily-summary'],
      },
      {
        id: 'safe-audit',
        label: 'Safe audit',
        summary: 'Run a read-only safety check.',
        prompt: 'Audit workspace',
        defaultRisk: 'low',
        requiresMutation: false,
        requiresNetwork: false,
        recommendedMode: 'governed',
        expectedArtifacts: ['audit'],
      },
    ],
    locales: {
      supported: [...SUPPORTED_LOCALES],
      catalogBacked: [...SUPPORTED_LOCALES],
      rtl: ['ar', 'he', 'fa'],
      endonyms: Object.fromEntries(
        SUPPORTED_LOCALES.map((loc) => [loc, getOnboardingCopy(loc).endonym]),
      ) as Record<(typeof SUPPORTED_LOCALES)[number], string>,
    },
  };
}

function createSnapshotFixture(
  overrides: Partial<OnboardingJourneySnapshot> = {},
): OnboardingJourneySnapshot {
  return {
    contractVersion: 'zavorth-onboarding-journey/1',
    scope: { subjectId: 'local-user', workspaceId: 'default' },
    revision: 0,
    generatedAt: '2026-11-22T06:00:00.000Z',
    startedAt: null,
    surface: 'desktop',
    locale: 'en',
    status: 'in_progress',
    currentStep: 'installation',
    steps: [
      { id: 'installation', status: 'pending', required: true, evidenceRefs: [] },
      { id: 'profile', status: 'pending', required: true, evidenceRefs: [] },
      { id: 'provider', status: 'pending', required: true, evidenceRefs: [] },
      { id: 'security', status: 'pending', required: true, evidenceRefs: [] },
      { id: 'channels', status: 'pending', required: false, evidenceRefs: [] },
      { id: 'personalization', status: 'pending', required: true, evidenceRefs: [] },
      { id: 'first-mission', status: 'pending', required: true, evidenceRefs: [] },
    ],
    drafts: {
      provider: null,
      security: null,
      channels: null,
      personalization: null,
      firstMission: null,
    },
    provider: {
      ready: false,
      status: 'missing_auth',
      activeProvider: null,
      activeModel: null,
      readyProviderCount: 0,
      evidenceRefs: [],
    },
    channels: {
      configuredChannelIds: [],
      readyChannelIds: [],
      healthyChannelIds: [],
      attentionChannelIds: [],
      evidenceRefs: [],
    },
    personalization: {
      ready: false,
      identityName: null,
      missingFields: ['agentName', 'userName'],
      evidenceRefs: [],
    },
    firstMissionReceipt: null,
    availableActions: [
      'start',
      'select_profile',
      'save_draft',
      'defer_step',
      'skip_step',
      'apply_step',
      'execute_first_mission',
      'record_first_mission',
      'reset',
    ],
    ...overrides,
  };
}

function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

async function flush(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
} {
  let resolvePromise: (value: T | PromiseLike<T>) => void = () => {
    throw new Error('Deferred promise was not initialized.');
  };
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve;
  });
  return { promise, resolve: resolvePromise };
}

describe('Desktop Unified Onboarding (Phase 2 Minimalist Redesign)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    activeSurfaceStore.set('workspace');
    previousSurfaceStore.set('workspace');
    window.history.replaceState({}, '', '/');
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    localeStore.set('en');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('routes SurfaceBus onboarding links (?surface=onboarding, ?onboarding=1) and returns to workspace on close', () => {
    window.history.replaceState({}, '', '/?surface=onboarding');
    openOnboardingFromLink();
    expect(activeSurfaceStore.get()).toBe('onboarding');

    closeSurface();
    expect(activeSurfaceStore.get()).toBe('workspace');

    openSurface('marketplace');
    openSurface('onboarding');
    expect(activeSurfaceStore.get()).toBe('onboarding');
    closeSurface();
    expect(activeSurfaceStore.get()).toBe('marketplace');

    window.history.replaceState({}, '', '/?onboarding=1');
    openOnboardingFromLink();
    expect(activeSurfaceStore.get()).toBe('onboarding');
  });

  it('resolves all 37 locales, aliases, RTL direction, and full native translations without English fallback', () => {
    expect(SUPPORTED_LOCALES).toHaveLength(37);
    expect(resolveOnboardingLocale('pt-BR')).toBe('pt');
    expect(resolveOnboardingLocale('en-US')).toBe('en');
    expect(resolveOnboardingLocale('zh-TW')).toBe('zh-hant');
    expect(resolveOnboardingLocale('phi')).toBe('fil');
    expect(resolveOnboardingLocale('tl')).toBe('fil');

    expect(isRtlOnboardingLocale('ar')).toBe(true);
    expect(isRtlOnboardingLocale('he')).toBe(true);
    expect(isRtlOnboardingLocale('fa')).toBe(true);
    expect(isRtlOnboardingLocale('en')).toBe(false);

    const enCopy = getOnboardingCopy('en-US');
    for (const locale of SUPPORTED_LOCALES) {
      const resolvedCopy = getOnboardingCopy(locale);
      expect(resolvedCopy.locale).toBe(locale);
      expect(resolvedCopy.effectiveCopyLocale).toBe(locale);
      expect(resolvedCopy.isFallbackTranslation).toBe(false);
      expect(Object.keys(resolvedCopy.steps.personalization.fields)).toHaveLength(16);
      if (locale !== 'en') {
        expect(resolvedCopy.steps.installation.description).not.toBe(
          enCopy.steps.installation.description,
        );
      }
    }

    const arCopy = getOnboardingCopy('ar');
    expect(arCopy.isRtl).toBe(true);
    expect(arCopy.effectiveCopyLocale).toBe('ar');
    expect(arCopy.isFallbackTranslation).toBe(false);
    expect(arCopy.steps.installation.title).toMatch(/[\u0600-\u06FF]/);
  });

  it('blocks credential material before sending and preserves prior answers during merge', () => {
    expect(findOnboardingCredentialField({ draft: { modelId: 'sk-proj-secret1234567890' } })).toBe(
      'payload.draft.modelId',
    );
    expect(() =>
      assertNoOnboardingCredentialMaterial({ answers: { agentName: 'Bearer secretToken123456' } }),
    ).toThrow(/ONBOARDING_CREDENTIAL_REJECTED|Credential-like/i);

    const merged = mergePersonalizationAnswers(
      { agentName: 'Zavorth', userName: 'Alex', timezone: 'UTC' },
      { preferredTone: 'calm', userName: null },
    );
    expect(merged).toEqual({
      agentName: 'Zavorth',
      timezone: 'UTC',
      preferredTone: 'calm',
    });
  });

  it('allows stored-secret channel retries and ignores stale completions after changing channels', async () => {
    const catalog = createCatalogFixture();
    const copy = getOnboardingCopy('en');
    const telegram = catalog.channels.find((channel) => channel.id === 'telegram')!;
    const discord = catalog.channels.find((channel) => channel.id === 'discord')!;
    const snapshot = createSnapshotFixture({
      startedAt: '2026-11-22T06:01:00.000Z',
      drafts: {
        provider: null,
        security: null,
        channels: { channelIds: ['telegram'] },
        personalization: null,
        firstMission: null,
      },
    });
    const staleApply = createDeferred<{ ok: true }>();
    let applyCount = 0;
    const onApplyStep = vi.fn((_operation: OnboardingOperationalStep): Promise<unknown> => {
      applyCount += 1;
      return applyCount === 3 ? staleApply.promise : Promise.resolve(null);
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          React.createElement(ChannelsStep, {
            channels: catalog.channels,
            selectedProfile: catalog.profiles[0],
            snapshot,
            step: snapshot.steps.find((step) => step.id === 'channels'),
            copy,
            mutating: false,
            onSaveChannelsDraft: async () => ({ ok: true }),
            onApplyStep,
            onDefer: async () => ({ ok: true }),
            onSkip: async () => ({ ok: true }),
            onContinue: () => {},
          }),
        );
      });
      await flush();

      const openTelegram = container.querySelector(
        `button[aria-label="${copy.steps.channels.inspectChannelAriaLabel}: ${telegram.label}"]`,
      ) as HTMLButtonElement;
      await act(async () => {
        openTelegram.click();
      });
      await flush();

      const publicInput = document.body.querySelector(
        '#desktop-onboarding-channel-question-1',
      ) as HTMLInputElement;
      const secretInput = document.body.querySelector(
        '#desktop-onboarding-channel-question-0',
      ) as HTMLInputElement;
      expect(secretInput.type).toBe('password');
      await act(async () => {
        setInputValue(publicInput, '123,456');
      });
      await flush();

      let dialog = document.body.querySelector('[role="dialog"]')!;
      expect(dialog.querySelectorAll('p[dir="auto"]').length).toBeGreaterThanOrEqual(2);
      const applyButton = Array.from(dialog.querySelectorAll('button')).find(
        (button) => button.textContent?.includes(copy.shell.continueButton),
      ) as HTMLButtonElement;
      expect(applyButton.disabled).toBe(false);
      const initialSecret = 'telegram-initial-test-secret';
      await act(async () => {
        setInputValue(secretInput, initialSecret);
      });
      await flush();
      expect(applyButton.disabled).toBe(false);
      await act(async () => {
        applyButton.click();
      });
      await flush();

      expect(onApplyStep).toHaveBeenNthCalledWith(1, {
        step: 'channels',
        channelId: 'telegram',
        mode: telegram.defaultMode,
        answers: { telegram_allowed_user_ids: '123,456' },
        credentials: { telegram_bot_token: initialSecret },
      });
      expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();

      const transientSecret = 'telegram-transient-test-secret';
      await act(async () => {
        setInputValue(secretInput, transientSecret);
      });
      await flush();
      await act(async () => {
        applyButton.click();
      });
      await flush();
      expect(onApplyStep).toHaveBeenNthCalledWith(2, expect.objectContaining({
        credentials: { telegram_bot_token: transientSecret },
      }));

      await act(async () => {
        setInputValue(secretInput, '');
      });
      await flush();
      await act(async () => {
        applyButton.click();
      });
      await flush();
      expect(onApplyStep).toHaveBeenNthCalledWith(3, expect.objectContaining({
        credentials: {},
      }));

      const closeButton = dialog.querySelector(
        `button[aria-label="${copy.shell.dismissLabel}"]`,
      ) as HTMLButtonElement;
      await act(async () => {
        closeButton.click();
      });
      await flush();
      expect(document.body.querySelector('#desktop-onboarding-channel-question-0')).toBeNull();

      const openDiscord = container.querySelector(
        `button[aria-label="${copy.steps.channels.inspectChannelAriaLabel}: ${discord.label}"]`,
      ) as HTMLButtonElement;
      await act(async () => {
        openDiscord.click();
      });
      await flush();
      await act(async () => {
        staleApply.resolve({ ok: true });
        await staleApply.promise;
      });
      await flush();

      dialog = document.body.querySelector('[role="dialog"]')!;
      expect(dialog.getAttribute('aria-label')).toBe(
        `${copy.steps.channels.channelDetailsTitle}: ${discord.label}`,
      );
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it('keeps a provider edit made during an in-flight Desktop save and does not apply the stale choice', async () => {
    const catalog = createCatalogFixture();
    const copy = getOnboardingCopy('en');
    const initialSnapshot = createSnapshotFixture({
      revision: 2,
      drafts: {
        provider: { providerId: 'openai', modelId: 'gpt-4o' },
        security: null,
        channels: null,
        personalization: null,
        firstMission: null,
      },
    });
    const staleSnapshot = createSnapshotFixture({
      revision: 1,
      drafts: {
        provider: { providerId: 'openai', modelId: 'gpt-4o' },
        security: null,
        channels: null,
        personalization: null,
        firstMission: null,
      },
    });
    const deferredSave = createDeferred<{ ok: true }>();
    const onSaveProviderDraft = vi.fn(() => deferredSave.promise);
    const onApplyStep = vi.fn(async () => ({ ok: true }));
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          React.createElement(ProviderStep, {
            providers: catalog.providers,
            snapshot: initialSnapshot,
            modelPicker: null,
            modelCatalog: catalog.modelCatalog,
            copy,
            mutating: false,
            onSaveProviderDraft,
            onApplyStep,
            onDefer: async () => ({ ok: true }),
            onContinue: () => {},
          }),
        );
      });
      await flush();

      const openAiButton = Array.from(container.querySelectorAll('button')).find(
        (button) =>
          button.textContent?.includes('OpenAI') && button.getAttribute('aria-pressed') === 'true',
      ) as HTMLButtonElement;
      const liteLlmButton = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent?.includes('liteLLM'),
      ) as HTMLButtonElement;
      const llamaCppButton = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent?.includes('llama.cpp'),
      ) as HTMLButtonElement;
      expect(openAiButton).toBeDefined();
      expect(liteLlmButton).toBeDefined();
      expect(llamaCppButton).toBeDefined();

      await act(async () => {
        liteLlmButton.click();
      });
      await flush();

      const saveAndContinueButton = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === copy.shell.saveAndContinueButton,
      ) as HTMLButtonElement;
      expect(saveAndContinueButton).toBeDefined();
      await act(async () => {
        saveAndContinueButton.click();
      });
      await flush();

      expect(onSaveProviderDraft).toHaveBeenCalledWith('liteLLM', null);
      expect(onApplyStep).not.toHaveBeenCalled();

      await act(async () => {
        llamaCppButton.click();
      });
      await flush();
      expect(llamaCppButton.getAttribute('aria-pressed')).toBe('true');

      await act(async () => {
        deferredSave.resolve({ ok: true });
        await deferredSave.promise;
      });
      await flush();
      expect(onApplyStep).not.toHaveBeenCalled();

      await act(async () => {
        root.render(
          React.createElement(ProviderStep, {
            providers: catalog.providers,
            snapshot: staleSnapshot,
            modelPicker: null,
            modelCatalog: catalog.modelCatalog,
            copy,
            mutating: false,
            onSaveProviderDraft,
            onApplyStep,
            onDefer: async () => ({ ok: true }),
            onContinue: () => {},
          }),
        );
      });
      await flush();

      expect(llamaCppButton.getAttribute('aria-pressed')).toBe('true');
      expect(openAiButton.getAttribute('aria-pressed')).toBe('false');
      expect(liteLlmButton.getAttribute('aria-pressed')).toBe('false');
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it('shows honest Desktop model-catalog fallback notices for partial and static catalogs', async () => {
    const catalog = createCatalogFixture();
    const copy = getOnboardingCopy('en');
    const partialCatalog: UnifiedOnboardingCatalogPayload = {
      ...catalog,
      modelCatalog: {
        dynamicAvailable: true,
        usingStaticFallback: false,
      },
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          React.createElement(ProviderStep, {
            providers: catalog.providers,
            snapshot: null,
            modelPicker: null,
            modelCatalog: partialCatalog.modelCatalog,
            copy,
            mutating: false,
            onSaveProviderDraft: async () => ({ ok: true }),
            onApplyStep: async () => ({ ok: true }),
            onDefer: async () => ({ ok: true }),
            onContinue: () => {},
          }),
        );
      });
      await flush();

      const partialNotice = container.querySelector('[role="status"]');
      expect(partialNotice?.textContent).toContain(
        copy.steps.provider.partialDynamicCatalogFallbackNotice,
      );
      expect(partialNotice?.textContent).not.toContain(
        copy.steps.provider.dynamicCatalogFallbackNotice,
      );

      await act(async () => {
        root.render(
          React.createElement(ProviderStep, {
            providers: catalog.providers,
            snapshot: null,
            modelPicker: null,
            modelCatalog: catalog.modelCatalog,
            copy,
            mutating: false,
            onSaveProviderDraft: async () => ({ ok: true }),
            onApplyStep: async () => ({ ok: true }),
            onDefer: async () => ({ ok: true }),
            onContinue: () => {},
          }),
        );
      });
      await flush();

      expect(container.querySelector('[role="status"]')?.textContent).toContain(
        copy.steps.provider.dynamicCatalogFallbackNotice,
      );
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it('clears a stale channel selection when the canonical step is skipped', async () => {
    const catalog = createCatalogFixture();
    const copy = getOnboardingCopy('en');
    const snapshot = createSnapshotFixture({
      revision: 2,
      drafts: {
        provider: null,
        security: null,
        channels: { channelIds: ['telegram'] },
        personalization: null,
        firstMission: null,
      },
    });
    const skippedStep = {
      ...snapshot.steps.find((step) => step.id === 'channels')!,
      status: 'skipped' as const,
    };
    const onSaveChannelsDraft = vi.fn(async () => ({ ok: true }));
    const onContinue = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          React.createElement(ChannelsStep, {
            channels: catalog.channels,
            selectedProfile: catalog.profiles[0],
            snapshot,
            step: skippedStep,
            copy,
            mutating: false,
            onSaveChannelsDraft,
            onApplyStep: async () => ({ ok: true }),
            onDefer: async () => ({ ok: true }),
            onSkip: async () => ({ ok: true }),
            onContinue,
          }),
        );
      });
      await flush();

      expect(container.querySelector('button[aria-pressed="true"]')).toBeNull();
      expect(container.textContent).toContain('0 / 32');

      const continueButton = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === copy.shell.continueButton,
      ) as HTMLButtonElement;
      expect(continueButton).toBeDefined();
      await act(async () => {
        continueButton.click();
      });
      await flush();

      expect(onSaveChannelsDraft).not.toHaveBeenCalled();
      expect(onContinue).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it('renders the canonical Desktop mission receipt reference and timestamp with localized details', async () => {
    const catalog = createCatalogFixture();
    const copy = getOnboardingCopy('en');
    const recordedAt = '2026-11-22T06:06:00.000Z';
    const snapshot = createSnapshotFixture({
      revision: 2,
      drafts: {
        provider: null,
        security: null,
        channels: null,
        personalization: null,
        firstMission: { templateId: 'pdf-summary' },
      },
      firstMissionReceipt: {
        missionId: 'pdf-summary',
        receiptId: 'desktop-canonical-receipt',
        recordedAt,
      },
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          React.createElement(FirstMissionStep, {
            templates: catalog.missionTemplates,
            selectedProfile: catalog.profiles[0],
            snapshot,
            step: snapshot.steps.find((step) => step.id === 'first-mission'),
            copy,
            mutating: false,
            onSaveFirstMissionDraft: async () => ({ ok: true }),
            onExecuteFirstMission: async () => ({ ok: true }),
          }),
        );
      });
      await flush();

      expect(container.textContent).toContain('desktop-canonical-receipt');
      expect(container.textContent).toContain(copy.steps['first-mission'].recordedAtLabel);
      expect(container.textContent).toContain(recordedAt);
      expect(container.textContent).toContain(copy.steps['first-mission'].receiptReferenceNotice);
      expect(container.querySelector('p[dir="auto"]')).not.toBeNull();
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it('renders canonical Desktop validation and idempotency conflict errors without raw backend details', async () => {
    const catalog = createCatalogFixture();
    const copy = getOnboardingCopy('en');
    const scenarios = [
      {
        status: 422,
        code: 'ONBOARDING_VALIDATION_ERROR',
        message: 'raw-backend-validation-detail-should-not-render',
        title: copy.errors.validation.title,
        expectedMessage: copy.errors.validation.message,
      },
      {
        status: 409,
        code: 'ONBOARDING_IDEMPOTENCY_CONFLICT',
        message: 'raw-backend-idempotency-detail-should-not-render',
        title: copy.errors.conflict.idempotencyTitle,
        expectedMessage: copy.errors.conflict.idempotencyMessage,
      },
    ] as const;

    for (const scenario of scenarios) {
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/onboarding/unified/catalog')) {
          return new Response(JSON.stringify({ success: true, catalog }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url.includes('/api/onboarding/model-picker')) {
          return new Response(JSON.stringify({ picker: null }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: scenario.code, message: scenario.message },
          }),
          { status: scenario.status, headers: { 'content-type': 'application/json' } },
        );
      }) as unknown as typeof fetch;

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      try {
        await act(async () => {
          root.render(React.createElement(OnboardingSurface, { onNavigateBack: () => {}, variant: 'full' }));
        });
        await flush();

        const alert = container.querySelector('[role="alert"]');
        expect(alert?.textContent).toContain(scenario.title);
        expect(alert?.textContent).toContain(scenario.expectedMessage);
        expect(alert?.textContent).not.toContain(scenario.message);
      } finally {
        await act(async () => {
          root.unmount();
        });
        container.remove();
      }
    }
  });

  it('drives the full 7-step Desktop onboarding journey with honest state, defer/skip boundaries, retry/replay/409, reload restore, reset confirmation, and RTL', async () => {
    const catalog = createCatalogFixture();
    let serverSnapshot = createSnapshotFixture();
    const postedActions: Array<Record<string, unknown>> = [];
    let postBehavior: 'normal' | 'network-fail' | 'replay' | 'conflict' = 'normal';

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/onboarding/unified/catalog')) {
        return new Response(JSON.stringify({ success: true, catalog }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/onboarding/model-picker')) {
        return new Response(JSON.stringify({ picker: null }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ success: true, snapshot: serverSnapshot }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/onboarding/unified') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        postedActions.push(body);

        if (postBehavior === 'network-fail') {
          throw new TypeError('offline');
        }
        if (postBehavior === 'conflict') {
          serverSnapshot = createSnapshotFixture({
            ...serverSnapshot,
            revision: serverSnapshot.revision + 5,
          });
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'ONBOARDING_REVISION_CONFLICT', message: 'Stale revision' },
            }),
            { status: 409, headers: { 'content-type': 'application/json' } },
          );
        }

        const replayed = postBehavior === 'replay';
        const action = String(body.action);
        if (!replayed) {
          const nextRevision = serverSnapshot.revision + 1;
          if (action === 'start') {
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              startedAt: '2026-11-22T06:05:00.000Z',
              currentStep: 'profile',
              locale: typeof body.locale === 'string' ? (body.locale as OnboardingJourneySnapshot['locale']) : serverSnapshot.locale,
              steps: serverSnapshot.steps.map((s) =>
                s.id === 'installation' ? { ...s, status: 'done' } : s,
              ),
            };
          } else if (action === 'select_profile') {
            const profileId = body.profileId as OnboardingProfileId;
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              currentStep: 'provider',
              steps: serverSnapshot.steps.map((s) =>
                s.id === 'profile'
                  ? { ...s, status: 'done', evidenceRefs: [`profile:${profileId}`] }
                  : s,
              ),
            };
          } else if (action === 'save_draft') {
            const draft = body.draft as Record<string, unknown>;
            const step = String(draft.step);
            if (step === 'provider') {
              serverSnapshot = {
                ...serverSnapshot,
                revision: nextRevision,
                drafts: {
                  ...serverSnapshot.drafts,
                  provider: {
                    providerId: String(draft.providerId),
                    modelId: (draft.modelId as string | null) ?? null,
                  },
                },
                steps: serverSnapshot.steps.map((s) =>
                  s.id === 'provider' ? { ...s, status: 'in_progress' } : s,
                ),
              };
            } else if (step === 'security') {
              serverSnapshot = {
                ...serverSnapshot,
                revision: nextRevision,
                drafts: {
                  ...serverSnapshot.drafts,
                  security: { preset: draft.preset as 'personal' | 'professional' | 'enterprise' },
                },
                steps: serverSnapshot.steps.map((s) =>
                  s.id === 'security' ? { ...s, status: 'in_progress' } : s,
                ),
              };
            } else if (step === 'channels') {
              serverSnapshot = {
                ...serverSnapshot,
                revision: nextRevision,
                drafts: {
                  ...serverSnapshot.drafts,
                  channels: { channelIds: draft.channelIds as string[] },
                },
                steps: serverSnapshot.steps.map((s) =>
                  s.id === 'channels' ? { ...s, status: 'in_progress' } : s,
                ),
              };
            } else if (step === 'personalization') {
              serverSnapshot = {
                ...serverSnapshot,
                revision: nextRevision,
                drafts: {
                  ...serverSnapshot.drafts,
                  personalization: {
                    answers: draft.answers as Record<string, string | null>,
                  },
                },
                steps: serverSnapshot.steps.map((s) =>
                  s.id === 'personalization' ? { ...s, status: 'in_progress' } : s,
                ),
              };
            } else if (step === 'first-mission') {
              serverSnapshot = {
                ...serverSnapshot,
                revision: nextRevision,
                drafts: {
                  ...serverSnapshot.drafts,
                  firstMission: { templateId: String(draft.templateId) },
                },
                steps: serverSnapshot.steps.map((s) =>
                  s.id === 'first-mission' ? { ...s, status: 'in_progress' } : s,
                ),
              };
            }
          } else if (action === 'execute_first_mission') {
            const templateId = String(body.templateId);
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              currentStep: 'first-mission',
              status: 'ready',
              firstMissionReceipt: {
                missionId: templateId,
                receiptId: 'desktop-canonical-receipt',
                recordedAt: '2026-11-22T06:06:00.000Z',
              },
              steps: serverSnapshot.steps.map((step) =>
                step.id === 'first-mission' ? { ...step, status: 'done' } : step,
              ),
            };
          } else if (action === 'defer_step') {
            const stepId = String(body.stepId);
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              steps: serverSnapshot.steps.map((s) =>
                s.id === stepId ? { ...s, status: 'deferred' } : s,
              ),
            };
          } else if (action === 'skip_step') {
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              steps: serverSnapshot.steps.map((s) =>
                s.id === 'channels' ? { ...s, status: 'skipped' } : s,
              ),
            };
          } else if (action === 'reset') {
            serverSnapshot = createSnapshotFixture();
          }
        }

        return new Response(
          JSON.stringify({
            success: true,
            snapshot: serverSnapshot,
            receipt: {
              actionId: String(body.actionId),
              action,
              requestHash: 'a'.repeat(64),
              resultingRevision: serverSnapshot.revision,
              occurredAt: '2026-11-22T06:06:00.000Z',
              outcome: 'applied',
              evidenceRefs: [],
            },
            replayed,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    let root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(OnboardingSurface, { onNavigateBack: () => {}, variant: 'full' }));
    });
    await flush();

    // 1. Installation: honest not-started state, no skip/defer
    expect(container.textContent).toContain('Not started');
    expect(container.textContent).not.toContain('Skip Step');
    const getStartedBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Get Started'),
    )!;
    await act(async () => {
      getStartedBtn.click();
    });
    await flush();

    // 2. Profile: select developer
    const devBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Developer'),
    )!;
    await act(async () => {
      devBtn.click();
    });
    await flush();
    expect(serverSnapshot.steps.find((s) => s.id === 'profile')?.evidenceRefs).toContain(
      'profile:developer',
    );

    const continueToProvider = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continue'),
    )!;
    await act(async () => {
      continueToProvider.click();
    });
    await flush();

    // 3. Provider: exact-case liteLLM, transient credential control, defer available, network retry + replay
    expect(container.querySelector('#desktop-onboarding-provider-credential')).not.toBeNull();
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
    expect(container.textContent).toContain('liteLLM');
    expect(container.textContent).toContain('Missing Auth');
    expect(container.textContent).not.toContain('Skip Step');

    const liteLlmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('liteLLM'),
    )!;
    await act(async () => {
      liteLlmBtn.click();
    });
    await flush();
    const transientProviderCredential = 'sk-test-desktop-transient-provider';
    const providerCredentialInput = container.querySelector(
      '#desktop-onboarding-provider-credential',
    ) as HTMLInputElement;
    await act(async () => {
      setInputValue(providerCredentialInput, transientProviderCredential);
    });
    await flush();

    postBehavior = 'network-fail';
    const saveProviderBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save & Continue'),
    )!;
    await act(async () => {
      saveProviderBtn.click();
    });
    await flush();

    const failedActionId = postedActions.at(-1)?.actionId;
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Network Unavailable');

    postBehavior = 'replay';
    const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry Request'),
    )!;
    await act(async () => {
      retryBtn.click();
    });
    await flush();

    expect(postedActions.at(-1)?.actionId).toBe(failedActionId);
    expect(container.textContent).toContain('Idempotent Replay');
    expect(postedActions.every((action) => !JSON.stringify(action).includes(transientProviderCredential))).toBe(true);

    // Also test normal save + simulated reload restoring currentStep & saved provider draft
    postBehavior = 'normal';
    const openaiBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('OpenAI'),
    )!;
    await act(async () => {
      openaiBtn.click();
    });
    await flush();
    expect((container.querySelector('#desktop-onboarding-provider-credential') as HTMLInputElement).value).toBe('');
    await act(async () => {
      const liteLlmRetryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('liteLLM'),
      )!;
      liteLlmRetryBtn.click();
    });
    await flush();
    await act(async () => {
      setInputValue(
        container.querySelector('#desktop-onboarding-provider-credential') as HTMLInputElement,
        transientProviderCredential,
      );
    });
    await flush();
    await act(async () => {
      const saveAndContinueBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Save & Continue'),
      )!;
      saveAndContinueBtn.click();
    });
    await flush();
    expect(postedActions.at(-1)).toMatchObject({
      action: 'apply_step',
      operation: {
        step: 'provider',
        providerId: 'liteLLM',
        credential: transientProviderCredential,
      },
    });
    expect(JSON.stringify(postedActions.at(-2))).not.toContain(transientProviderCredential);
    serverSnapshot = { ...serverSnapshot, currentStep: 'provider' };

    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingSurface, { onNavigateBack: () => {}, variant: 'full' }));
    });
    await flush();

    expect(container.textContent).toContain('Draft intent: liteLLM');

    // Trigger 409 conflict on defer -> reconciles cleanly
    postBehavior = 'conflict';
    const deferProviderBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Defer for Later'),
    )!;
    await act(async () => {
      deferProviderBtn.click();
    });
    await flush();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Revision Conflict (409)',
    );
    postBehavior = 'normal';

    const dismissAlertBtn = container.querySelector('button[aria-label="Dismiss"]') as HTMLButtonElement;
    await act(async () => {
      dismissAlertBtn.click();
    });
    await flush();

    // Navigate to Security -> Channels -> Personalization -> First Mission
    const stepButtons = container.querySelectorAll('nav button');
    expect(stepButtons).toHaveLength(7);

    // 4. Security: saving intent is followed by the canonical operational apply.
    await act(async () => {
      (stepButtons[3] as HTMLButtonElement).click();
    });
    await flush();
    const saveSecurityButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Save & Continue'),
    )!;
    await act(async () => {
      saveSecurityButton.click();
    });
    await flush();
    expect(postedActions.at(-1)).toMatchObject({
      action: 'apply_step',
      operation: { step: 'security', preset: 'personal' },
    });

    // 5. Channels (index 4): 34 channels, cap 32, Skip + Defer available
    await act(async () => {
      (stepButtons[4] as HTMLButtonElement).click();
    });
    await flush();
    expect(container.textContent).toContain('0 / 32');
    expect(container.textContent).toContain('Defer for Later');
    expect(container.textContent).toContain('Skip Step');

    // 6. Personalization (index 5): 16 fields, credential rejection, answer merge preservation
    await act(async () => {
      (stepButtons[5] as HTMLButtonElement).click();
    });
    await flush();
    expect(PERSONALIZATION_ANSWER_KEYS).toHaveLength(16);

    const chatInput = container.querySelector('#desktop-personalization-input') as HTMLTextAreaElement;
    await act(async () => {
      setInputValue(chatInput, 'sk-proj-forbidden1234567890');
    });
    const sendBtn = container.querySelector('button[type="submit"]') as HTMLButtonElement;
    await act(async () => {
      sendBtn.click();
    });
    await flush();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Secrets and API keys cannot be saved here',
    );
    expect(chatInput.value).toBe('');

    await act(async () => {
      setInputValue(chatInput, 'Nova');
    });
    await act(async () => {
      sendBtn.click();
    });
    await flush();
    expect(serverSnapshot.drafts.personalization?.answers).toEqual({ agentName: 'Nova' });
    const continuePersonalizationButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('Continue'),
    )!;
    await act(async () => {
      continuePersonalizationButton.click();
    });
    await flush();
    expect(postedActions.at(-1)).toMatchObject({
      action: 'apply_step',
      operation: {
        step: 'personalization',
        answers: { agentName: 'Nova' },
      },
    });

    // 7. First Mission (index 6): no manual receipt input, honest awaiting receipt, completed when receipt present
    await act(async () => {
      (stepButtons[6] as HTMLButtonElement).click();
    });
    await flush();
    expect(container.textContent).toContain('Waiting for First Task Receipt');
    expect(container.querySelector('input[type="text"]')).toBeNull();
    const finishMissionButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Finish Setup'),
    )!;
    await act(async () => {
      finishMissionButton.click();
    });
    await flush();
    expect(postedActions.at(-2)).toMatchObject({
      action: 'save_draft',
      draft: { step: 'first-mission', templateId: 'dev-repo-review' },
    });
    expect(postedActions.at(-1)).toMatchObject({
      action: 'execute_first_mission',
      templateId: 'dev-repo-review',
    });
    expect(container.textContent).toContain('desktop-canonical-receipt');

    // Switch to Arabic -> native Arabic RTL (zero English fallback banner)
    const arCopy = getOnboardingCopy('ar');
    const localeSelect = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      localeSelect.value = 'ar';
      localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flush();
    expect(container.firstElementChild?.getAttribute('dir')).toBe('rtl');
    expect(container.textContent).not.toContain('Curated English Fallback');
    expect(container.textContent).toContain(arCopy.steps['first-mission'].title);

    // Reset requires opening Options menu and confirming dialog warning external files are preserved
    const optionsBtn = container.querySelector(
      `button[aria-label="${arCopy.shell.optionsMenuLabel}"]`,
    ) as HTMLButtonElement;
    expect(optionsBtn).not.toBeNull();
    await act(async () => {
      optionsBtn.click();
    });
    await flush();
    const resetTrigger = Array.from(container.querySelectorAll('[role="menuitem"]')).find((el) =>
      el.textContent?.includes(arCopy.shell.resetButton),
    ) as HTMLButtonElement;
    expect(resetTrigger).toBeDefined();
    await act(async () => {
      resetTrigger.click();
    });
    await flush();
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain(arCopy.resetDialog.description);

    // Confirm zero localStorage/sessionStorage leakage of drafts or secrets
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    await act(async () => {
      root.unmount();
    });
  });

  it('runs the three-step quick journey over the same backend actions and leaves the full journey intact', async () => {
    const catalog = createCatalogFixture();
    const copy = getOnboardingCopy('en');
    let serverSnapshot = createSnapshotFixture({
      startedAt: '2026-11-22T06:01:00.000Z',
      currentStep: 'provider',
      steps: createSnapshotFixture().steps.map((step) =>
        step.id === 'installation' ? { ...step, status: 'done' } : step,
      ),
    });
    const postedActions: Array<Record<string, unknown>> = [];
    const onNavigateBack = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/onboarding/unified/catalog')) {
        return new Response(JSON.stringify({ success: true, catalog }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/onboarding/model-picker')) {
        return new Response(JSON.stringify({ picker: null }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ success: true, snapshot: serverSnapshot }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/onboarding/unified') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        postedActions.push(body);
        const action = String(body.action);
        const nextRevision = serverSnapshot.revision + 1;

        if (action === 'save_draft') {
          const draft = body.draft as Record<string, unknown>;
          const step = String(draft.step);
          if (step === 'provider') {
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              drafts: {
                ...serverSnapshot.drafts,
                provider: {
                  providerId: String(draft.providerId),
                  modelId: (draft.modelId as string | null) ?? null,
                },
              },
            };
          } else if (step === 'personalization') {
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              drafts: {
                ...serverSnapshot.drafts,
                personalization: {
                  answers: draft.answers as Record<string, string | null>,
                },
              },
            };
          } else if (step === 'first-mission') {
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              drafts: {
                ...serverSnapshot.drafts,
                firstMission: { templateId: String(draft.templateId) },
              },
            };
          }
        } else if (action === 'apply_step') {
          const operation = body.operation as Record<string, unknown>;
          if (operation.step === 'provider') {
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              provider: {
                ...serverSnapshot.provider,
                ready: true,
                status: 'ready',
                activeProvider: String(operation.providerId),
                activeModel: (operation.modelId as string | null) ?? null,
              },
              steps: serverSnapshot.steps.map((step) =>
                step.id === 'provider' ? { ...step, status: 'done' } : step,
              ),
            };
          } else if (operation.step === 'personalization') {
            const answers = operation.answers as Record<string, string | null>;
            serverSnapshot = {
              ...serverSnapshot,
              revision: nextRevision,
              personalization: {
                ready: true,
                identityName: answers.agentName ?? null,
                missingFields: [],
                evidenceRefs: [],
              },
              steps: serverSnapshot.steps.map((step) =>
                step.id === 'personalization' ? { ...step, status: 'done' } : step,
              ),
            };
          }
        } else if (action === 'execute_first_mission') {
          serverSnapshot = {
            ...serverSnapshot,
            revision: nextRevision,
            status: 'ready',
            currentStep: 'first-mission',
            firstMissionReceipt: {
              missionId: String(body.templateId),
              receiptId: 'quick-receipt',
              recordedAt: '2026-11-22T06:06:00.000Z',
            },
            steps: serverSnapshot.steps.map((step) =>
              step.id === 'first-mission' ? { ...step, status: 'done' } : step,
            ),
          };
        }

        return new Response(
          JSON.stringify({
            success: true,
            snapshot: serverSnapshot,
            receipt: {
              actionId: String(body.actionId),
              action,
              requestHash: 'b'.repeat(64),
              resultingRevision: serverSnapshot.revision,
              occurredAt: '2026-11-22T06:06:00.000Z',
              outcome: 'applied',
              evidenceRefs: [],
            },
            replayed: false,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(OnboardingSurface, { onNavigateBack }));
      });
      await flush();

      // The quick rail has exactly three steps and offers the detected local provider.
      const quickTabs = container.querySelectorAll('nav [role="tab"]');
      expect(quickTabs).toHaveLength(3);
      expect(container.textContent).toContain('llama.cpp');

      const buttons = () => Array.from(container.querySelectorAll('button'));
      const localCard = buttons().find((button) => button.textContent?.includes('llama.cpp'));
      expect(localCard).toBeDefined();
      await act(async () => {
        localCard!.click();
      });
      const continueButton = buttons().find((button) => button.textContent?.trim() === copy.shell.continueButton);
      expect(continueButton).toBeDefined();
      await act(async () => {
        continueButton!.click();
      });
      await flush();

      // Identity: the operator is addressed by name, and tone remains optional.
      expect(container.textContent).toContain(copy.steps.personalization.title);
      const textInputs = Array.from(
        container.querySelectorAll<HTMLInputElement>('input[type="text"]'),
      );
      expect(textInputs).toHaveLength(3);
      await act(async () => {
        setInputValue(textInputs[1], 'Alex');
      });
      const identityContinue = buttons().find(
        (button) => button.textContent?.trim() === copy.shell.continueButton,
      );
      expect(identityContinue).toBeDefined();
      await act(async () => {
        identityContinue!.click();
      });
      await flush();

      // First mission: one real action from the catalog.
      expect(container.textContent).toContain(copy.steps['first-mission'].title);
      const finishButton = buttons().find((button) =>
        button.textContent?.includes(copy.steps['first-mission'].finishSetupButton),
      );
      expect(finishButton).toBeDefined();
      await act(async () => {
        finishButton!.click();
      });
      await flush();

      expect(onNavigateBack).toHaveBeenCalled();
      expect(postedActions.map((action) => action.action)).toEqual([
        'save_draft',
        'apply_step',
        'save_draft',
        'apply_step',
        'save_draft',
        'execute_first_mission',
      ]);
      expect(postedActions[1]).toMatchObject({
        action: 'apply_step',
        operation: { step: 'provider', providerId: 'llama.cpp' },
      });
      expect(JSON.stringify(postedActions)).not.toContain('gateway');
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });
});
