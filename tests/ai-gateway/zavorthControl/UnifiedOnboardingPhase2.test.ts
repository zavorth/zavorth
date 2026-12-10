/**
 * @jest-environment node
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import React from 'react';
import { act } from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { JSDOM } from 'jsdom';

const mockRequireManagementAuth = jest.fn();

jest.mock('@/lib/api/requireManagementAuth', () => ({
  requireManagementAuth: mockRequireManagementAuth,
}));

jest.mock('next-intl/server', () => ({
  getRequestConfig: (factory: unknown) => factory,
}));

jest.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => ({ get: () => null }),
}));

import { GET as getCatalogRoute } from '../../../src/ai-gateway/app/api/onboarding/unified/catalog/route.js';
import {
  parseAcceptLanguage,
  resolveSupportedLocale,
} from '../../../src/ai-gateway/i18n/request.js';
import {
  SUPPORTED_LOCALES,
  getOnboardingCopy,
  isRtlOnboardingLocale,
  resolveOnboardingLocale,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/onboardingI18n.js';
import {
  UnifiedOnboardingRequestError,
  assertNoOnboardingCredentialMaterial,
  createStableActionId,
  extractSelectedProfileId,
  fetchUnifiedOnboardingSnapshot,
  findOnboardingCredentialField,
  mergePersonalizationAnswers,
  postUnifiedOnboardingAction,
  toUnifiedOnboardingClientError,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/onboardingClient.js';
import type {
  OnboardingJourneySnapshot,
  OnboardingOperationalStep,
  OnboardingUnifiedActionInput,
  UnifiedOnboardingCatalogPayload,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/onboardingTypes.js';
import OnboardingPage from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/page.js';
import { StatusBadge } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/StatusBadge.js';
import { InstallationStep } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/InstallationStep.js';
import { ProfileStep } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/ProfileStep.js';
import { ProviderStep } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/ProviderStep.js';
import { SecurityStep } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/SecurityStep.js';
import { ChannelsStep } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/ChannelsStep.js';
import {
  PERSONALIZATION_FIELDS_ORDER,
  PersonalizationChatStep,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/PersonalizationChatStep.js';
import { FirstMissionStep } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/FirstMissionStep.js';
import { UnifiedOnboardingExperience } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/components/UnifiedOnboardingExperience.js';
import { PLATFORM_KEYS } from '../../../src/domain/channels/catalog/ChannelIdentifiers.js';

function createBaseSnapshot(
  overrides: Partial<OnboardingJourneySnapshot> = {},
): OnboardingJourneySnapshot {
  return {
    contractVersion: 'zavorth-onboarding-journey/1',
    scope: { subjectId: 'local-user', workspaceId: 'default' },
    revision: 1,
    generatedAt: '2026-11-22T02:00:00.000Z',
    startedAt: '2026-11-22T01:55:00.000Z',
    surface: 'web',
    locale: 'en',
    status: 'in_progress',
    currentStep: 'installation',
    steps: [
      { id: 'installation', status: 'done', required: true, evidenceRefs: ['surface:web'] },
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

async function loadRealCatalog(): Promise<UnifiedOnboardingCatalogPayload> {
  mockRequireManagementAuth.mockResolvedValue(null);
  const response = await getCatalogRoute(
    new Request('http://localhost/api/onboarding/unified/catalog'),
  );
  const body = (await response.json()) as {
    success: boolean;
    catalog: UnifiedOnboardingCatalogPayload;
  };
  return body.catalog;
}

interface DomRoot {
  render: (children: React.ReactNode) => void;
  unmount: () => void;
}

interface HydrationOptions {
  onRecoverableError?: (error: unknown, errorInfo: React.ErrorInfo) => void;
}

async function setupJsdomEnvironment(): Promise<{
  cleanup: () => void;
  container: HTMLElement;
  createRoot: (container: Element | DocumentFragment) => DomRoot;
  hydrateRoot: (
    container: Element | DocumentFragment,
    children: React.ReactNode,
    options?: HydrationOptions,
  ) => DomRoot;
}> {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/control/onboarding',
  });
  const globalAny = globalThis as Record<string, unknown>;
  const previous = {
    window: globalAny.window,
    document: globalAny.document,
    navigator: globalAny.navigator,
    HTMLElement: globalAny.HTMLElement,
    HTMLInputElement: globalAny.HTMLInputElement,
    HTMLTextAreaElement: globalAny.HTMLTextAreaElement,
    HTMLSelectElement: globalAny.HTMLSelectElement,
    Event: globalAny.Event,
    KeyboardEvent: globalAny.KeyboardEvent,
    IS_REACT_ACT_ENVIRONMENT: globalAny.IS_REACT_ACT_ENVIRONMENT,
  };

  globalAny.window = dom.window;
  globalAny.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', {
    value: dom.window.navigator,
    configurable: true,
    writable: true,
  });
  globalAny.HTMLElement = dom.window.HTMLElement;
  globalAny.HTMLInputElement = dom.window.HTMLInputElement;
  globalAny.HTMLTextAreaElement = dom.window.HTMLTextAreaElement;
  globalAny.HTMLSelectElement = dom.window.HTMLSelectElement;
  globalAny.Event = dom.window.Event;
  globalAny.KeyboardEvent = dom.window.KeyboardEvent;
  globalAny.IS_REACT_ACT_ENVIRONMENT = true;

  // Load react-dom/client only after window/document exist so React detects DOM input events.
  const reactDomClient = (await import('react-dom/client')) as {
    createRoot: (container: Element | DocumentFragment) => DomRoot;
    hydrateRoot: (
      container: Element | DocumentFragment,
      children: React.ReactNode,
      options?: HydrationOptions,
    ) => DomRoot;
  };

  const container = dom.window.document.getElementById('root')!;
  return {
    container,
    createRoot: reactDomClient.createRoot,
    hydrateRoot: reactDomClient.hydrateRoot,
    cleanup: () => {
      dom.window.close();
      globalAny.window = previous.window;
      globalAny.document = previous.document;
      Object.defineProperty(globalThis, 'navigator', {
        value: previous.navigator,
        configurable: true,
        writable: true,
      });
      globalAny.HTMLElement = previous.HTMLElement;
      globalAny.HTMLInputElement = previous.HTMLInputElement;
      globalAny.HTMLTextAreaElement = previous.HTMLTextAreaElement;
      globalAny.HTMLSelectElement = previous.HTMLSelectElement;
      globalAny.Event = previous.Event;
      globalAny.KeyboardEvent = previous.KeyboardEvent;
      globalAny.IS_REACT_ACT_ENVIRONMENT = previous.IS_REACT_ACT_ENVIRONMENT;
    },
  };
}

function decodeHtmlEntities(html: string): string {
  return html
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#x27;', "'");
}

function setReactInputValue(
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const prototype =
    element.tagName === 'TEXTAREA'
      ? globalThis.HTMLTextAreaElement.prototype
      : globalThis.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
  element.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
}

async function flushMicrotasks(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolvePromise: (value: T | PromiseLike<T>) => void = () => {
    throw new Error('Deferred promise was not initialized.');
  };
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve;
  });
  return { promise, resolve: resolvePromise };
}

interface RgbaColor {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

function parseCssColor(value: string): RgbaColor {
  const hex = value.trim().match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (hex) {
    return {
      red: parseInt(hex[1], 16),
      green: parseInt(hex[2], 16),
      blue: parseInt(hex[3], 16),
      alpha: 1,
    };
  }
  const rgb = value.trim().match(
    /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+))?\s*\)$/,
  );
  if (!rgb) {
    throw new Error(`Unsupported test color: ${value}`);
  }
  return {
    red: Number(rgb[1]),
    green: Number(rgb[2]),
    blue: Number(rgb[3]),
    alpha: rgb[4] === undefined ? 1 : Number(rgb[4]),
  };
}

function readRootColor(css: string, token: string): RgbaColor {
  const root = css.match(/:root\s*\{([^}]*)\}/)?.[1] ?? '';
  const value = root.match(new RegExp(`--${token}:\\s*([^;]+);`))?.[1];
  if (!value) {
    throw new Error(`Missing onboarding root color: ${token}`);
  }
  return parseCssColor(value);
}

function compositeOverOpaqueBackground(foreground: RgbaColor, background: RgbaColor): RgbaColor {
  return {
    red: foreground.red * foreground.alpha + background.red * (1 - foreground.alpha),
    green: foreground.green * foreground.alpha + background.green * (1 - foreground.alpha),
    blue: foreground.blue * foreground.alpha + background.blue * (1 - foreground.alpha),
    alpha: 1,
  };
}

function relativeLuminance(color: RgbaColor): number {
  const [red, green, blue] = [color.red, color.green, color.blue]
    .map((channel) => channel / 255)
    .map((channel) => channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4);
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function contrastRatio(foreground: RgbaColor, background: RgbaColor): number {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Unified Onboarding Phase 2 — Catalog API, i18n, Client & UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequireManagementAuth.mockResolvedValue(null);
  });

  describe('1. GET /api/onboarding/unified/catalog', () => {
    it('enforces requireManagementAuth and returns 401 when unauthenticated', async () => {
      mockRequireManagementAuth.mockResolvedValue(
        Response.json({ error: 'Authentication required' }, { status: 401 }),
      );

      const response = await getCatalogRoute(
        new Request('http://localhost/api/onboarding/unified/catalog'),
      );

      expect(response.status).toBe(401);
    });

    it('returns canonical 5 profiles, exact-case providers without env secrets, 3 presets, 34 channels, 5 mission templates, and 37 locales', async () => {
      const response = await getCatalogRoute(
        new Request('http://localhost/api/onboarding/unified/catalog'),
      );
      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        success: boolean;
        catalog: UnifiedOnboardingCatalogPayload;
      };
      expect(body.success).toBe(true);
      const { catalog } = body;

      expect(catalog.profiles.map((p) => p.id)).toEqual([
        'personal',
        'creator',
        'developer',
        'business',
        'power',
      ]);

      const providerIds = catalog.providers.map((p) => p.id);
      expect(providerIds).toContain('liteLLM');
      expect(providerIds).toContain('llama.cpp');
      expect(providerIds).toContain('openai');
      expect(providerIds).toContain('anthropic');

      for (const provider of catalog.providers) {
        const serialized = JSON.stringify(provider);
        expect(serialized).not.toContain('envKey');
        expect(serialized).not.toContain('envKeys');
        expect(serialized).not.toContain('OPENAI_API_KEY');
      }

      const openAiProvider = catalog.providers.find((p) => p.id === 'openai');
      expect(openAiProvider?.models.length).toBeGreaterThan(0);

      expect(catalog.securityPresets.map((s) => s.id)).toEqual([
        'personal',
        'professional',
        'enterprise',
      ]);

      expect(catalog.channels).toHaveLength(PLATFORM_KEYS.length);
      expect(catalog.channels).toHaveLength(34);
      for (const channel of catalog.channels) {
        expect(Object.prototype.hasOwnProperty.call(channel, 'requirements')).toBe(false);
        expect(JSON.stringify(channel)).not.toContain('BOT_TOKEN');
      }

      expect(catalog.missionTemplates).toHaveLength(5);
      expect(catalog.modelCatalog.usingStaticFallback).toBe(!catalog.modelCatalog.dynamicAvailable);
      const channelIds = new Set<string>(catalog.channels.map((channel) => channel.id));
      const missionTemplateIds = new Set<string>(catalog.missionTemplates.map((template) => template.id));
      for (const profile of catalog.profiles) {
        expect(profile.suggestedChannels.every((id) => channelIds.has(id))).toBe(true);
        expect(profile.firstMissionIds.every((id) => missionTemplateIds.has(id))).toBe(true);
      }
      expect(catalog.providers.find((provider) => provider.id === 'openai')?.models).toContainEqual(
        expect.objectContaining({ id: 'gpt-4o', name: 'GPT-4o' }),
      );
      expect(catalog.locales.supported).toHaveLength(37);
      expect(catalog.locales.catalogBacked).toEqual(catalog.locales.supported);
      expect(catalog.locales.rtl).toEqual(['ar', 'he', 'fa']);

      const arRes = await getCatalogRoute(
        new Request('http://localhost/api/onboarding/unified/catalog?locale=ar'),
      );
      expect(arRes.status).toBe(200);
      const arBody = (await arRes.json()) as {
        success: boolean;
        catalog: { channels: Array<{ id: string; summary: string; requirementLabels: string[] }> };
      };
      const arTelegram = arBody.catalog.channels.find((channel) => channel.id === 'telegram');
      expect(arTelegram?.summary).toMatch(/[\u0600-\u06FF]/);
      expect(arTelegram?.requirementLabels[0]).toMatch(/[\u0600-\u06FF]/);
    });
  });

  describe('2. 37-locale i18n registry & request negotiation', () => {
    it('resolves all 37 canonical locales, regional aliases, RTL flags, and honest fallback notice', () => {
      expect(SUPPORTED_LOCALES).toHaveLength(37);

      for (const locale of SUPPORTED_LOCALES) {
        expect(resolveOnboardingLocale(locale)).toBe(locale);
        expect(resolveSupportedLocale(locale)).toBe(locale);
      }

      expect(resolveOnboardingLocale('pt-BR')).toBe('pt');
      expect(resolveOnboardingLocale('en-US')).toBe('en');
      expect(resolveOnboardingLocale('zh-TW')).toBe('zh-hant');
      expect(resolveOnboardingLocale('fil')).toBe('phi');
      expect(resolveOnboardingLocale('tl')).toBe('phi');

      expect(resolveSupportedLocale('pt-BR')).toBe('pt');
      expect(resolveSupportedLocale('en-US')).toBe('en');
      expect(resolveSupportedLocale('zh-TW')).toBe('zh-hant');
      expect(resolveSupportedLocale('fil')).toBe('phi');
      expect(resolveSupportedLocale('tl')).toBe('phi');
      expect(resolveSupportedLocale('ar')).toBe('ar');
      expect(resolveSupportedLocale('he')).toBe('he');
      expect(resolveSupportedLocale('fa')).toBe('fa');
      expect(resolveSupportedLocale('zz-ZZ')).toBe('');
      expect(parseAcceptLanguage('pt;q=0, en;q=0.8')).toBe('en');
      expect(parseAcceptLanguage('pt;q=0')).toBe('');
      expect(parseAcceptLanguage('pt;q=2, en;q=0.8')).toBe('en');

      expect(isRtlOnboardingLocale('ar')).toBe(true);
      expect(isRtlOnboardingLocale('he')).toBe(true);
      expect(isRtlOnboardingLocale('fa')).toBe(true);
      expect(isRtlOnboardingLocale('en')).toBe(false);
      expect(isRtlOnboardingLocale('pt')).toBe(false);

      for (const locale of SUPPORTED_LOCALES) {
        const resolvedCopy = getOnboardingCopy(locale);
        expect(resolvedCopy.locale).toBe(locale);
        expect(resolvedCopy.effectiveCopyLocale).toBe(locale);
        expect(resolvedCopy.isFallbackTranslation).toBe(false);
        // 16 personalization answers plus the assistant avatar field.
        expect(Object.keys(resolvedCopy.steps.personalization.fields)).toHaveLength(17);
      }

      const arCopy = getOnboardingCopy('ar');
      expect(arCopy.locale).toBe('ar');
      expect(arCopy.isRtl).toBe(true);
      expect(arCopy.effectiveCopyLocale).toBe('ar');
      expect(arCopy.isFallbackTranslation).toBe(false);
      expect(arCopy.steps.installation.title).toMatch(/[\u0600-\u06FF]/);
    });
  });

  describe('3. onboardingClient.ts — credentials, merge, actionId, error normalization', () => {
    it('generates distinct stable action IDs and extracts profile IDs from evidence', () => {
      const a = createStableActionId();
      const b = createStableActionId();
      expect(a).toBeTruthy();
      expect(b).toBeTruthy();
      expect(a).not.toBe(b);

      const snapshot = createBaseSnapshot({
        steps: [
          { id: 'installation', status: 'done', required: true, evidenceRefs: [] },
          { id: 'profile', status: 'done', required: true, evidenceRefs: ['profile:developer'] },
        ],
      });
      expect(extractSelectedProfileId(snapshot)).toBe('developer');
      expect(extractSelectedProfileId(null)).toBeNull();
    });

    it('rejects credential-shaped strings without leaking the secret value in error messages', () => {
      const secrets = [
        'sk-proj-secret1234567890abcdef',
        'Bearer mySecretTokenValue123456',
        'apiKey=superSecretKey987654',
      ];

      for (const secret of secrets) {
        expect(findOnboardingCredentialField({ draft: { modelId: secret } })).toBe(
          'payload.draft.modelId',
        );

        let caught: unknown = null;
        try {
          assertNoOnboardingCredentialMaterial({ draft: { modelId: secret } });
        } catch (err) {
          caught = err;
        }
        expect(caught).toBeInstanceOf(UnifiedOnboardingRequestError);
        const clientErr = toUnifiedOnboardingClientError(caught);
        expect(clientErr.kind).toBe('validation');
        expect(clientErr.status).toBe(400);
        expect(clientErr.code).toBe('ONBOARDING_CREDENTIAL_REJECTED');
        expect(clientErr.message).not.toContain(secret);
      }
    });

    it('merges personalization answers preserving prior values and clearing only on null', () => {
      const merged = mergePersonalizationAnswers(
        { agentName: 'Zavorth', userName: 'Alex', timezone: 'UTC' },
        { preferredTone: 'direct', userName: null, domain: '  ' },
      );

      expect(merged).toEqual({
        agentName: 'Zavorth',
        timezone: 'UTC',
        preferredTone: 'direct',
      });
    });

    it('carries the assistant avatar across a merge without widening the answer keys', () => {
      const merged = mergePersonalizationAnswers(
        { agentName: 'Zavorth', avatar: 'emoji:🦊' },
        { preferredTone: 'direct' },
      );

      expect(merged).toEqual({
        agentName: 'Zavorth',
        avatar: 'emoji:🦊',
        preferredTone: 'direct',
      });
    });

    it('clears the assistant avatar only when it is explicitly passed null', () => {
      const merged = mergePersonalizationAnswers(
        { agentName: 'Zavorth', avatar: 'preset:aurora' },
        { avatar: null },
      );

      expect(merged).toEqual({ agentName: 'Zavorth' });
    });

    it('normalizes 400, 401, 403, 409, 500, and network errors and preserves replayed: true', async () => {
      const cases: Array<{ status: number; expectedKind: string }> = [
        { status: 400, expectedKind: 'validation' },
        { status: 401, expectedKind: 'auth' },
        { status: 403, expectedKind: 'auth' },
        { status: 409, expectedKind: 'conflict' },
        { status: 500, expectedKind: 'internal' },
      ];

      for (const item of cases) {
        const mockFetch = jest.fn(async () =>
          new Response(
            JSON.stringify({
              success: false,
              error: { code: `ERR_${item.status}`, message: `Status ${item.status}` },
            }),
            { status: item.status, headers: { 'content-type': 'application/json' } },
          ),
        ) as unknown as typeof fetch;

        await expect(
          fetchUnifiedOnboardingSnapshot({}, { fetchImpl: mockFetch }),
        ).rejects.toMatchObject({
          kind: item.expectedKind,
          status: item.status,
        });
      }

      const networkFetch = jest.fn(async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch;

      await expect(
        postUnifiedOnboardingAction(
          { actionId: 'act-net', expectedRevision: 0, action: 'start' },
          { fetchImpl: networkFetch },
        ),
      ).rejects.toMatchObject({
        kind: 'network',
        status: 0,
      });

      const replaySnapshot = createBaseSnapshot({ revision: 2 });
      const replayFetch = jest.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            snapshot: replaySnapshot,
            receipt: {
              actionId: 'act-1',
              action: 'start',
              requestHash: 'a'.repeat(64),
              resultingRevision: 2,
              occurredAt: '2026-11-22T02:00:00.000Z',
              outcome: 'applied',
              evidenceRefs: [],
            },
            replayed: true,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ) as unknown as typeof fetch;

      const result = await postUnifiedOnboardingAction(
        { actionId: 'act-1', expectedRevision: 1, action: 'start' },
        { fetchImpl: replayFetch },
      );
      expect(result.replayed).toBe(true);
      expect(result.snapshot.revision).toBe(2);
    });
  });

  describe('4. SSR component rendering & static boundary invariants', () => {
    it('renders all 7 step components + StatusBadge with honest wording, defer/skip boundaries, a transient credential control, and no receipt input', async () => {
      const catalog = await loadRealCatalog();
      const copy = getOnboardingCopy('en');
      const snapshot = createBaseSnapshot({
        drafts: {
          provider: { providerId: 'openai', modelId: 'gpt-4o' },
          security: { preset: 'professional' },
          channels: { channelIds: ['telegram', 'slack'] },
          personalization: { answers: { agentName: 'Zavorth' } },
          firstMission: { templateId: 'dev-repo-review' },
        },
      });

      const badgeHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(StatusBadge, { variant: 'provider', status: 'missing_auth', copy }),
        ),
      );
      expect(badgeHtml).toContain('Missing Auth');
      expect(badgeHtml).toContain('<svg');

      const installHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(InstallationStep, {
            snapshot,
            step: snapshot.steps[0],
            scope: snapshot.scope,
            copy,
            mutating: false,
            onStartJourney: async () => null,
            onContinue: () => {},
          }),
        ),
      );
      expect(installHtml).toContain(copy.steps.installation.title);
      expect(installHtml).not.toContain(copy.shell.skipStepButton);
      expect(installHtml).not.toContain(copy.shell.deferStepButton);

      const profileHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(ProfileStep, {
            profiles: catalog.profiles,
            selectedProfileId: 'developer',
            step: snapshot.steps[1],
            copy,
            mutating: false,
            onSelectProfile: async () => null,
            onContinue: () => {},
          }),
        ),
      );
      for (const profile of catalog.profiles) {
        expect(profileHtml).toContain(profile.id);
      }
      expect(profileHtml).not.toContain(copy.shell.skipStepButton);

      const providerHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(ProviderStep, {
            providers: catalog.providers,
            snapshot,
            step: snapshot.steps[2],
            modelPicker: {
              picker: {
                routes: { routes: [{ id: 'route-1' }, { id: 'route-2' }] },
                selected: { modelName: 'gpt-4o' },
              },
            },
            modelCatalog: { dynamicAvailable: false, usingStaticFallback: true },
            copy,
            mutating: false,
            onSaveProviderDraft: async () => null,
            onDefer: async () => null,
            onContinue: () => {},
          }),
        ),
      );
      expect(providerHtml).toContain('liteLLM');
      expect(providerHtml).toContain('llama.cpp');
      expect(providerHtml).toContain(copy.steps.provider.stateDraftTitle);
      expect(providerHtml).toContain(copy.steps.provider.stateAuthTitle);
      expect(providerHtml).toContain(copy.steps.provider.stateProbeTitle);
      expect(providerHtml).toContain(copy.steps.provider.stateReadyTitle);
      expect(providerHtml).toContain(copy.steps.provider.dynamicCatalogFallbackNotice);
      expect(providerHtml).toContain(copy.steps.provider.modelPickerRoutesLabel);
      expect(providerHtml).toContain(copy.steps.provider.modelPickerSelectedModelLabel);
      expect(providerHtml).toContain(copy.shell.deferStepButton);
      expect(providerHtml).not.toContain(copy.shell.skipStepButton);
      expect(providerHtml).toContain('id="onboarding-provider-credential"');
      expect(providerHtml).toContain('type="password"');
      expect(providerHtml).toContain('new-password');
      expect(providerHtml).not.toContain('value="sk-');

      const securityHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(SecurityStep, {
            presets: catalog.securityPresets,
            snapshot,
            step: snapshot.steps[3],
            copy,
            mutating: false,
            onSaveSecurityDraft: async () => null,
            onContinue: () => {},
          }),
        ),
      );
      expect(securityHtml).toContain('personal');
      expect(securityHtml).toContain('professional');
      expect(securityHtml).toContain('enterprise');
      expect(securityHtml).toContain(copy.steps.security.draftIntentNotice);
      expect(securityHtml).not.toContain(copy.shell.skipStepButton);

      const channelsHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(ChannelsStep, {
            channels: catalog.channels,
            selectedProfile: catalog.profiles[2],
            snapshot,
            step: snapshot.steps[4],
            copy,
            mutating: false,
            onSaveChannelsDraft: async () => null,
            onDefer: async () => null,
            onSkip: async () => null,
            onContinue: () => {},
          }),
        ),
      );
      expect(channelsHtml).toContain('2 / 32');
      expect(channelsHtml).toContain(copy.shell.deferStepButton);
      expect(channelsHtml).toContain(copy.shell.skipStepButton);
      expect(channelsHtml).toContain(copy.steps.channels.draftNotConnectedNotice);

      const personalizationHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(PersonalizationChatStep, {
            snapshot: {
              ...snapshot,
              personalization: {
                ready: false,
                identityName: null,
                missingFields: ['Name', 'Primary language'],
                evidenceRefs: ['personalization:pending'],
              },
            },
            step: snapshot.steps[5],
            copy,
            mutating: false,
            onSavePersonalizationDraft: async () => null,
            onContinue: () => {},
          }),
        ),
      );
      expect(PERSONALIZATION_FIELDS_ORDER).toHaveLength(16);
      for (const fieldKey of PERSONALIZATION_FIELDS_ORDER) {
        expect(personalizationHtml).toContain(copy.steps.personalization.fields[fieldKey].label);
      }
      expect(personalizationHtml).toContain(copy.steps.personalization.draftSavedNotReadyNotice);
      expect(personalizationHtml).toContain('Your Name, Primary Language');
      expect(personalizationHtml).toContain(copy.steps.personalization.chatMemoryNotice);
      expect(personalizationHtml).not.toContain(copy.shell.skipStepButton);

      const awaitingMissionHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(FirstMissionStep, {
            templates: catalog.missionTemplates,
            selectedProfile: catalog.profiles[2],
            snapshot,
            step: snapshot.steps[6],
            copy,
            mutating: false,
            refreshing: false,
            onSaveFirstMissionDraft: async () => null,
            onRefresh: async () => null,
          }),
        ),
      );
      expect(awaitingMissionHtml).toContain(copy.steps['first-mission'].awaitingReceiptTitle);
      expect(awaitingMissionHtml).toContain(copy.steps['first-mission'].awaitingReceiptDescription);
      expect(awaitingMissionHtml).toContain(copy.steps['first-mission'].draftNotExecutedNotice);
      expect(awaitingMissionHtml).not.toContain('placeholder="receipt');
      expect(awaitingMissionHtml).not.toContain(copy.shell.skipStepButton);

      const doneMissionSnapshot = createBaseSnapshot({
        steps: snapshot.steps.map((s) =>
          s.id === 'first-mission' ? { ...s, status: 'done' } : s,
        ),
        firstMissionReceipt: {
          missionId: 'dev-repo-review',
          receiptId: 'rcpt-verified-001',
          recordedAt: '2026-11-22T02:05:00.000Z',
        },
      });
      const doneMissionHtml = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(FirstMissionStep, {
            templates: catalog.missionTemplates,
            selectedProfile: catalog.profiles[2],
            snapshot: doneMissionSnapshot,
            step: doneMissionSnapshot.steps[6],
            copy,
            mutating: false,
            refreshing: false,
            onSaveFirstMissionDraft: async () => null,
            onRefresh: async () => null,
          }),
        ),
      );
      expect(doneMissionHtml).toContain('rcpt-verified-001');
      expect(doneMissionHtml).toContain(copy.steps['first-mission'].recordedReceiptTitle);
      expect(doneMissionHtml).toContain(copy.steps['first-mission'].receiptReferenceNotice);
      expect(doneMissionHtml).toContain(copy.steps['first-mission'].recordedAtLabel);
    });

    it('keeps fallback sentences bidi-isolated inside the RTL layout', async () => {
      const copy = getOnboardingCopy('ar');
      const snapshot = createBaseSnapshot();
      const html = renderToStaticMarkup(
        React.createElement(PersonalizationChatStep, {
          snapshot,
          step: snapshot.steps[5],
          copy,
          mutating: false,
          onSavePersonalizationDraft: async () => null,
          onContinue: () => {},
        }),
      );
      const rtlDocument = new JSDOM(`<main dir="rtl" lang="en">${html}</main>`).window.document;
      const prompt = rtlDocument.querySelector('label[for="personalization-chat-input"] + p');
      const help = prompt?.nextElementSibling;

      expect(prompt?.getAttribute('dir')).toBe('auto');
      expect(prompt?.textContent).toBe(copy.steps.personalization.fields.agentName.prompt);
      expect(help?.getAttribute('dir')).toBe('auto');
      expect(help?.textContent).toBe(copy.steps.personalization.fields.agentName.help);

      for (const text of [
        copy.steps.personalization.description,
        copy.steps.personalization.draftSavedNotReadyNotice,
        copy.steps.personalization.chatMemoryNotice,
      ]) {
        const paragraph = Array.from(rtlDocument.querySelectorAll('p'))
          .find((element) => element.textContent === text);
        expect(paragraph?.getAttribute('dir')).toBe('auto');
      }

      const catalog = await loadRealCatalog();
      const missionHtml = renderToStaticMarkup(
        React.createElement(FirstMissionStep, {
          templates: catalog.missionTemplates,
          selectedProfile: null,
          snapshot,
          step: snapshot.steps[6],
          copy,
          mutating: false,
          refreshing: false,
          onSaveFirstMissionDraft: async () => null,
          onRefresh: async () => null,
        }),
      );
      const missionDocument = new JSDOM(`<main dir="rtl" lang="en">${missionHtml}</main>`).window.document;
      const summaries = Array.from(missionDocument.querySelectorAll('article p'));

      expect(summaries).toHaveLength(catalog.missionTemplates.length);
      for (const summary of summaries) {
        expect(summary.getAttribute('dir')).toBe('auto');
        expect(summary.textContent?.trim().endsWith('.')).toBe(true);
      }
      const draftNotice = Array.from(missionDocument.querySelectorAll('p'))
        .find((element) => element.textContent?.endsWith(copy.steps['first-mission'].draftNotExecutedNotice));
      expect(draftNotice?.getAttribute('dir')).toBe('auto');
    });

    it('keeps recommendation badge text at AA contrast on selected and unselected surfaces', () => {
      const css = fs.readFileSync(
        path.join(
          'src',
          'ai-gateway',
          'app',
          '(zavorthControl)',
          'control',
          'onboarding',
          'onboarding.css',
        ),
        'utf8',
      );
      const text = readRootColor(css, 'zv-alias-text-accent');
      const accentSoft = readRootColor(css, 'zv-alias-accent-soft');

      for (const surfaceToken of [
        'zv-alias-surface-selected',
        'zv-alias-surface-canvas',
        'zv-alias-surface-raised',
      ]) {
        const surface = readRootColor(css, surfaceToken);
        const badgeBackground = compositeOverOpaqueBackground(accentSoft, surface);
        expect(contrastRatio(text, badgeBackground)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('keeps /api/onboarding/model-picker in page.tsx and uses zero localStorage/sessionStorage/any in Phase 2 files', () => {
      const pageEl = OnboardingPage();
      expect(pageEl).toBeTruthy();

      const pageSource = fs.readFileSync(
        path.join('src', 'ai-gateway', 'app', '(zavorthControl)', 'control', 'onboarding', 'page.tsx'),
        'utf8',
      );
      expect(pageSource).toContain('/api/onboarding/model-picker');

      const onboardingDir = path.join(
        'src',
        'ai-gateway',
        'app',
        '(zavorthControl)',
        'control',
        'onboarding',
      );
      const files = [
        path.join(onboardingDir, 'onboardingTypes.ts'),
        path.join(onboardingDir, 'onboardingI18n.ts'),
        path.join(onboardingDir, 'onboardingClient.ts'),
        path.join(onboardingDir, 'useUnifiedOnboarding.ts'),
        path.join(onboardingDir, 'page.tsx'),
        ...fs
          .readdirSync(path.join(onboardingDir, 'components'))
          .filter((f) => f.endsWith('.tsx'))
          .map((f) => path.join(onboardingDir, 'components', f)),
      ];

      for (const filePath of files) {
        const content = fs.readFileSync(filePath, 'utf8');
        expect(content).not.toMatch(/\blocalStorage\b/);
        expect(content).not.toMatch(/\bsessionStorage\b/);
        expect(content).not.toMatch(/:\s*any\b/);
        expect(content).not.toMatch(/\bas\s+any\b/);
      }
    });
  });

  describe('5. JSDOM interactive behaviors — retry, replay, 409, RTL, reset dialog, and step state integrity', () => {
    it('starts a new journey from installation before continuing to the projected profile step', async () => {
      const catalog = await loadRealCatalog();
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        let currentSnapshot = createBaseSnapshot({
          revision: 0,
          startedAt: null,
          currentStep: 'profile',
        });
        const postedPayloads: OnboardingUnifiedActionInput[] = [];
        const mockFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/api/onboarding/unified/catalog')) {
            return new Response(JSON.stringify({ success: true, catalog }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/model-picker')) {
            return new Response(JSON.stringify({ success: false }), { status: 404 });
          }
          if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
            return new Response(JSON.stringify({ success: true, snapshot: currentSnapshot }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/unified') && init?.method === 'POST') {
            const payload = JSON.parse(String(init.body)) as OnboardingUnifiedActionInput;
            postedPayloads.push(payload);
            currentSnapshot = createBaseSnapshot({
              revision: 1,
              startedAt: '2026-11-22T02:01:00.000Z',
              currentStep: 'profile',
            });
            return new Response(JSON.stringify({
              success: true,
              snapshot: currentSnapshot,
              receipt: {
                actionId: payload.actionId,
                action: payload.action,
                requestHash: 'c'.repeat(64),
                resultingRevision: 1,
                occurredAt: '2026-11-22T02:01:00.000Z',
                outcome: 'applied',
                evidenceRefs: [],
              },
              replayed: false,
            }), { status: 200, headers: { 'content-type': 'application/json' } });
          }
          return new Response('{}', { status: 404 });
        }) as unknown as typeof fetch;
        globalThis.fetch = mockFetch;

        await act(async () => {
          root = createRoot(container);
          root.render(React.createElement(UnifiedOnboardingExperience));
        });
        await flushMicrotasks();

        const installationRailButton = container.querySelector<HTMLButtonElement>(
          'button[aria-current="step"]',
        );
        expect(installationRailButton?.textContent).toContain('Installation');

        const railButtons = Array.from(
          container.querySelectorAll<HTMLButtonElement>('nav[aria-label] button'),
        );
        expect(railButtons).toHaveLength(7);
        expect(railButtons.slice(1).every((button) => button.disabled)).toBe(true);
        await act(async () => {
          railButtons[1]?.click();
          installationRailButton?.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
          );
          installationRailButton?.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
          );
        });
        await flushMicrotasks();
        expect(container.querySelector('button[aria-current="step"]')?.textContent).toContain(
          'Installation',
        );
        expect(postedPayloads).toHaveLength(0);

        const continueButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === getOnboardingCopy('en').steps.installation.startActionLabel,
        );
        expect(continueButton).toBeDefined();
        await act(async () => {
          continueButton!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(1);
        expect(postedPayloads[0]).toMatchObject({
          action: 'start',
          surface: 'web',
          locale: 'en',
          expectedRevision: 0,
        });
        expect(container.querySelector('button[aria-current="step"]')?.textContent).toContain(
          'Experience Profile',
        );
        expect(railButtons.slice(1).every((button) => !button.disabled)).toBe(true);
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });

    it('retries network failures with exact actionId+payload, handles replayed: true, reconciles 409, renders RTL & reset dialog', async () => {
      const catalog = await loadRealCatalog();
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        let currentSnapshot = createBaseSnapshot({ revision: 1, currentStep: 'provider' });
        const postedPayloads: OnboardingUnifiedActionInput[] = [];
        let postMode: 'network-fail' | 'replay' | 'conflict' | 'internal' | 'ok' = 'network-fail';

        const mockFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/api/onboarding/unified/catalog')) {
            return new Response(JSON.stringify({ success: true, catalog }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/model-picker')) {
            return new Response(JSON.stringify({ success: false }), { status: 404 });
          }
          if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
            return new Response(JSON.stringify({ success: true, snapshot: currentSnapshot }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/unified') && init?.method === 'POST') {
            const payload = JSON.parse(String(init.body)) as OnboardingUnifiedActionInput;
            postedPayloads.push(payload);

            if (postMode === 'network-fail') {
              throw new TypeError('Network unreachable');
            }
            if (postMode === 'conflict') {
              currentSnapshot = createBaseSnapshot({
                revision: 7,
                currentStep: 'provider',
                drafts: {
                  provider: { providerId: 'openai', modelId: null },
                  security: null,
                  channels: null,
                  personalization: null,
                  firstMission: null,
                },
              });
              return new Response(
                JSON.stringify({
                  success: false,
                  error: { code: 'ONBOARDING_REVISION_CONFLICT', message: 'Conflict' },
                }),
                { status: 409, headers: { 'content-type': 'application/json' } },
              );
            }
            if (postMode === 'internal') {
              return new Response(
                JSON.stringify({
                  success: false,
                  error: { code: 'ONBOARDING_INTERNAL_ERROR', message: 'Sensitive raw internals' },
                }),
                { status: 500, headers: { 'content-type': 'application/json' } },
              );
            }
            const replayed = postMode === 'replay';
            currentSnapshot = createBaseSnapshot({
              revision: replayed ? currentSnapshot.revision : currentSnapshot.revision + 1,
              currentStep: 'provider',
            });
            return new Response(
              JSON.stringify({
                success: true,
                snapshot: currentSnapshot,
                receipt: {
                  actionId: payload.actionId,
                  action: payload.action,
                  requestHash: 'b'.repeat(64),
                  resultingRevision: currentSnapshot.revision,
                  occurredAt: '2026-11-22T02:10:00.000Z',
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

        globalThis.fetch = mockFetch;

        await act(async () => {
          root = createRoot(container);
          root.render(React.createElement(UnifiedOnboardingExperience));
        });
        await flushMicrotasks();

        // Active step should have aria-current="step"
        const activeRailButton = container.querySelector('button[aria-current="step"]');
        expect(activeRailButton).not.toBeNull();
        expect(activeRailButton?.textContent).toContain('AI Provider');

        // Trigger Defer on provider -> fails with network error
        const deferBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Defer for Later'),
        );
        expect(deferBtn).toBeDefined();

        await act(async () => {
          deferBtn!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(1);
        const firstActionId = postedPayloads[0].actionId;
        expect(container.querySelector('[role="alert"]')?.textContent).toContain(
          'Network Unavailable',
        );
        expect(deferBtn!.disabled).toBe(true);
        expect(
          (container.querySelector('#onboarding-locale-select') as HTMLSelectElement).disabled,
        ).toBe(true);
        const optionsBtnForReset = Array.from(container.querySelectorAll('button')).find(
          (button) => button.getAttribute('aria-label') === 'Options',
        );
        expect(optionsBtnForReset).toBeDefined();
        await act(async () => {
          optionsBtnForReset!.click();
        });
        await flushMicrotasks();
        const blockedResetButton = Array.from(container.querySelectorAll('[role="menuitem"]')).find(
          (button) => button.textContent?.includes('Reset Journey'),
        ) as HTMLButtonElement | undefined;
        expect(blockedResetButton?.disabled).toBe(true);
        await act(async () => {
          optionsBtnForReset!.click();
        });
        await flushMicrotasks();

        // Retry with replay -> must reuse exact actionId and payload, and show single replay notice
        postMode = 'replay';
        const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Retry Request'),
        );
        expect(retryBtn).toBeDefined();

        await act(async () => {
          retryBtn!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(2);
        expect(postedPayloads[1].actionId).toBe(firstActionId);
        expect(postedPayloads[1]).toEqual(postedPayloads[0]);
        expect(container.textContent).toContain('Idempotent Replay');
        expect(container.textContent).not.toContain('State saved:');

        // Keep an unsaved provider edit when a 409 reconciliation installs a newer snapshot.
        const anthropicProviderButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes('Anthropic') && button.hasAttribute('aria-pressed'),
        );
        expect(anthropicProviderButton).toBeDefined();
        await act(async () => {
          anthropicProviderButton!.click();
        });
        await flushMicrotasks();

        postMode = 'conflict';
        const deferBtn2 = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Defer for Later'),
        );
        await act(async () => {
          deferBtn2!.click();
        });
        await flushMicrotasks();

        expect(container.textContent).toContain('Revision #7');
        expect(container.querySelector('[role="alert"]')?.textContent).toContain(
          'Revision Conflict (409)',
        );
        expect(anthropicProviderButton!.getAttribute('aria-pressed')).toBe('true');

        const conflictPayload = postedPayloads.at(-1)!;
        const postsBeforeConflictRetry = postedPayloads.length;
        postMode = 'ok';
        const conflictRetryButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === 'Reapply Pending Action',
        );
        expect(conflictRetryButton).toBeDefined();
        await act(async () => {
          conflictRetryButton!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(postsBeforeConflictRetry + 1);
        expect(postedPayloads.at(-1)).toEqual({
          ...conflictPayload,
          expectedRevision: 7,
        });
        expect(anthropicProviderButton!.getAttribute('aria-pressed')).toBe('true');

        // Switch locale only after the pending conflict is resolved.
        postMode = 'internal';
        const localeSelect = container.querySelector('#onboarding-locale-select') as HTMLSelectElement;
        expect(localeSelect).not.toBeNull();
        await act(async () => {
          localeSelect.value = 'ar';
          localeSelect.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
        });
        await flushMicrotasks();

        const arCopy = getOnboardingCopy('ar');
        const mainEl = container.querySelector('main#main-content');
        expect(mainEl?.getAttribute('dir')).toBe('rtl');
        expect(container.textContent).not.toContain('Curated English Fallback');
        expect(postedPayloads.at(-1)).toMatchObject({
          action: 'start',
          surface: 'web',
          locale: 'ar',
        });
        expect(container.querySelector('[role="alert"]')?.textContent).toContain(
          arCopy.errors.internal.title,
        );
        expect(container.textContent).not.toContain('Sensitive raw internals');

        const failedLocalePayload = postedPayloads.at(-1);
        const postedBeforeInternalRetry = postedPayloads.length;
        postMode = 'replay';
        const internalRetryButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === arCopy.errors.internal.actionLabel,
        );
        expect(internalRetryButton).toBeDefined();
        await act(async () => {
          internalRetryButton!.click();
        });
        await flushMicrotasks();
        expect(postedPayloads).toHaveLength(postedBeforeInternalRetry + 1);
        expect(postedPayloads.at(-1)).toEqual(failedLocalePayload);

        // Open Reset dialog -> verify accessible dialog & external config warning
        const optionsBtn = Array.from(container.querySelectorAll('button')).find(
          (button) => button.getAttribute('aria-label') === arCopy.shell.optionsMenuLabel,
        );
        expect(optionsBtn).toBeDefined();
        await act(async () => {
          optionsBtn!.click();
        });
        await flushMicrotasks();
        const resetBtn = Array.from(container.querySelectorAll('[role="menuitem"]')).find((b) =>
          b.textContent?.includes(arCopy.shell.resetButton),
        );
        expect(resetBtn).toBeDefined();
        await act(async () => {
          resetBtn!.click();
        });
        await flushMicrotasks();

        const dialog = document.body.querySelector('[role="dialog"]');
        expect(dialog).not.toBeNull();
        expect(dialog?.textContent).toContain(arCopy.resetDialog.description);
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });

    it('preserves typing in PersonalizationChatStep, screens credentials, and allows switching saved drafts in ProviderStep & FirstMissionStep', async () => {
      const catalog = await loadRealCatalog();
      const copy = getOnboardingCopy('en');
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        // A: PersonalizationChatStep before any personalization draft exists + credential rejection
        const onSavePersonalization = jest.fn(async () => ({ ok: true }));
        const emptySnapshot = createBaseSnapshot({
          drafts: {
            provider: { providerId: 'openai', modelId: 'gpt-4o' },
            security: null,
            channels: null,
            personalization: null,
            firstMission: { templateId: 'dev-repo-review' },
          },
        });

        await act(async () => {
          root = createRoot(container);
          root.render(
            React.createElement(PersonalizationChatStep, {
              snapshot: emptySnapshot,
              step: emptySnapshot.steps[5],
              copy,
              mutating: false,
              onSavePersonalizationDraft: onSavePersonalization,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();

        const textarea = container.querySelector(
          '#personalization-chat-input',
        ) as HTMLTextAreaElement;
        expect(textarea).not.toBeNull();

        await act(async () => {
          setReactInputValue(textarea, 'Nova');
        });
        await flushMicrotasks();
        expect(textarea.value).toBe('Nova');

        // Enter credential-like string -> blocked before calling onSavePersonalization
        await act(async () => {
          setReactInputValue(textarea, 'sk-proj-forbidden1234567890');
        });
        await flushMicrotasks();

        const submitBtn = container.querySelector('button[type="submit"]') as HTMLButtonElement;
        expect(submitBtn).not.toBeNull();
        expect(submitBtn.disabled).toBe(true);
        expect(onSavePersonalization).not.toHaveBeenCalled();
        expect(container.querySelector('[role="alert"]')?.textContent).toContain(
          copy.errors.validation.credentialRejectedMessage,
        );
        expect(textarea.value).toBe('');
        expect(container.textContent).not.toContain('sk-proj-forbidden1234567890');

        await act(async () => {
          setReactInputValue(textarea, 'Nova');
        });
        await flushMicrotasks();
        const refreshedPersonalizationSnapshot: OnboardingJourneySnapshot = {
          ...emptySnapshot,
          revision: 2,
          drafts: {
            ...emptySnapshot.drafts,
            personalization: { answers: { agentName: 'External', userName: 'Alex' } },
          },
        };
        await act(async () => {
          root!.render(
            React.createElement(PersonalizationChatStep, {
              snapshot: refreshedPersonalizationSnapshot,
              step: refreshedPersonalizationSnapshot.steps[5],
              copy,
              mutating: false,
              onSavePersonalizationDraft: onSavePersonalization,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();
        expect(textarea.value).toBe('Nova');

        // B: ProviderStep allows switching provider to llama.cpp even when savedDraft is openai
        const onSaveProvider = jest.fn(async () => null);
        await act(async () => {
          root!.render(
            React.createElement(ProviderStep, {
              providers: catalog.providers,
              snapshot: emptySnapshot,
              step: emptySnapshot.steps[2],
              modelPicker: null,
              modelCatalog: catalog.modelCatalog,
              copy,
              mutating: false,
              onSaveProviderDraft: onSaveProvider,
              onDefer: async () => null,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();

        const llamaBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('llama.cpp'),
        );
        expect(llamaBtn).toBeDefined();
        await act(async () => {
          llamaBtn!.click();
        });
        await flushMicrotasks();

        const saveProviderBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes(copy.steps.provider.saveProviderDraftLabel),
        );
        await act(async () => {
          saveProviderBtn!.click();
        });
        await flushMicrotasks();
        expect(onSaveProvider).toHaveBeenCalledWith('llama.cpp', null);

        const savedLlamaSnapshot = createBaseSnapshot({
          revision: 3,
          drafts: {
            ...emptySnapshot.drafts,
            provider: { providerId: 'llama.cpp', modelId: null },
          },
        });
        await act(async () => {
          root!.render(
            React.createElement(ProviderStep, {
              providers: catalog.providers,
              snapshot: savedLlamaSnapshot,
              step: savedLlamaSnapshot.steps[2],
              modelPicker: null,
              modelCatalog: catalog.modelCatalog,
              copy,
              mutating: false,
              onSaveProviderDraft: onSaveProvider,
              onDefer: async () => null,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();
        await act(async () => {
          root!.render(
            React.createElement(ProviderStep, {
              providers: catalog.providers,
              snapshot: emptySnapshot,
              step: emptySnapshot.steps[2],
              modelPicker: null,
              modelCatalog: catalog.modelCatalog,
              copy,
              mutating: false,
              onSaveProviderDraft: onSaveProvider,
              onDefer: async () => null,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();
        const openAiButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes('OpenAI') && button.hasAttribute('aria-pressed'),
        );
        expect(openAiButton?.getAttribute('aria-pressed')).toBe('true');

        // C: FirstMissionStep saves the selected intent, then executes it canonically.
        const onSaveMission = jest.fn(async () => ({ ok: true }));
        const onExecuteMission = jest.fn(async () => ({ ok: true }));
        await act(async () => {
          root!.render(
            React.createElement(FirstMissionStep, {
              templates: catalog.missionTemplates,
              selectedProfile: catalog.profiles[2],
              snapshot: emptySnapshot,
              step: emptySnapshot.steps[6],
              copy,
              mutating: false,
              refreshing: false,
              onSaveFirstMissionDraft: onSaveMission,
              onExecuteFirstMission: onExecuteMission,
              onRefresh: async () => null,
            }),
          );
        });
        await flushMicrotasks();

        const pdfArticle = Array.from(container.querySelectorAll('article')).find((a) =>
          a.textContent?.includes('pdf-summary'),
        );
        const selectPdfBtn = pdfArticle?.querySelector('button');
        expect(selectPdfBtn).toBeDefined();
        await act(async () => {
          selectPdfBtn!.click();
        });
        await flushMicrotasks();

        const saveMissionBtn = Array.from(container.querySelectorAll('button')).filter((b) =>
          b.textContent?.includes(copy.shell.finishSetupButton),
        ).pop();
        await act(async () => {
          saveMissionBtn!.click();
        });
        await flushMicrotasks();
        expect(onSaveMission).toHaveBeenCalledWith('pdf-summary');
        expect(onExecuteMission).toHaveBeenCalledWith('pdf-summary');

        // D: ChannelsStep enforces 32-channel cap
        await act(async () => {
          root!.render(
            React.createElement(ChannelsStep, {
              channels: catalog.channels,
              selectedProfile: catalog.profiles[2],
              snapshot: {
                ...emptySnapshot,
                drafts: {
                  ...emptySnapshot.drafts,
                  channels: { channelIds: [...PLATFORM_KEYS.slice(0, 32)] },
                },
              },
              step: emptySnapshot.steps[4],
              copy,
              mutating: false,
              onSaveChannelsDraft: async () => null,
              onDefer: async () => null,
              onSkip: async () => null,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();

        expect(container.textContent).toContain('32 / 32');
        const showAllChannelsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes(copy.steps.channels.showAllChannelsLabel),
        );
        if (showAllChannelsBtn) {
          await act(async () => {
            showAllChannelsBtn.click();
          });
          await flushMicrotasks();
        }
        const thirtyThirdChannelBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes(PLATFORM_KEYS[32]),
        );
        expect(thirtyThirdChannelBtn?.disabled).toBe(true);

        // E: Unsaved channel and security choices survive external snapshot refreshes.
        const onSaveChannels = jest.fn(async () => ({ ok: true }));
        const channelDraftSnapshot = createBaseSnapshot({
          drafts: {
            ...emptySnapshot.drafts,
            channels: { channelIds: ['telegram'] },
          },
        });
        await act(async () => {
          root!.render(
            React.createElement(ChannelsStep, {
              channels: catalog.channels,
              selectedProfile: catalog.profiles[2],
              snapshot: channelDraftSnapshot,
              step: channelDraftSnapshot.steps[4],
              copy,
              mutating: false,
              onSaveChannelsDraft: onSaveChannels,
              onDefer: async () => null,
              onSkip: async () => null,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();
        const slackButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes('Slack') && button.hasAttribute('aria-pressed'),
        );
        expect(slackButton).toBeDefined();
        await act(async () => {
          slackButton!.click();
        });
        await flushMicrotasks();
        const refreshedChannelSnapshot: OnboardingJourneySnapshot = {
          ...channelDraftSnapshot,
          revision: 3,
          drafts: {
            ...channelDraftSnapshot.drafts,
            channels: { channelIds: ['discord'] },
          },
        };
        await act(async () => {
          root!.render(
            React.createElement(ChannelsStep, {
              channels: catalog.channels,
              selectedProfile: catalog.profiles[2],
              snapshot: refreshedChannelSnapshot,
              step: refreshedChannelSnapshot.steps[4],
              copy,
              mutating: false,
              onSaveChannelsDraft: onSaveChannels,
              onDefer: async () => null,
              onSkip: async () => null,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();
        expect(slackButton!.getAttribute('aria-pressed')).toBe('true');
        const saveChannelsButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes(copy.steps.channels.saveChannelsDraftLabel),
        );
        await act(async () => {
          saveChannelsButton!.click();
        });
        await flushMicrotasks();
        expect(onSaveChannels).toHaveBeenCalledWith(['telegram', 'slack']);

        const onSaveSecurity = jest.fn(async () => ({ ok: true }));
        const onApplySecurity = jest.fn(async () => ({ ok: true }));
        const onContinueSecurity = jest.fn();
        const securitySnapshot = createBaseSnapshot({
          drafts: {
            ...emptySnapshot.drafts,
            security: { preset: 'personal' },
          },
        });
        await act(async () => {
          root!.render(
            React.createElement(SecurityStep, {
              presets: catalog.securityPresets,
              snapshot: securitySnapshot,
              step: securitySnapshot.steps[3],
              copy,
              mutating: false,
              onSaveSecurityDraft: onSaveSecurity,
              onApplyStep: onApplySecurity,
              onContinue: onContinueSecurity,
            }),
          );
        });
        await flushMicrotasks();
        const enterpriseButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes('enterprise') && button.hasAttribute('aria-pressed'),
        );
        expect(enterpriseButton).toBeDefined();
        await act(async () => {
          enterpriseButton!.click();
        });
        await flushMicrotasks();
        const refreshedSecuritySnapshot: OnboardingJourneySnapshot = {
          ...securitySnapshot,
          revision: 4,
          drafts: {
            ...securitySnapshot.drafts,
            security: { preset: 'professional' },
          },
        };
        await act(async () => {
          root!.render(
            React.createElement(SecurityStep, {
              presets: catalog.securityPresets,
              snapshot: refreshedSecuritySnapshot,
              step: refreshedSecuritySnapshot.steps[3],
              copy,
              mutating: false,
              onSaveSecurityDraft: onSaveSecurity,
              onApplyStep: onApplySecurity,
              onContinue: onContinueSecurity,
            }),
          );
        });
        await flushMicrotasks();
        expect(enterpriseButton!.getAttribute('aria-pressed')).toBe('true');
        const saveSecurityButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes(copy.shell.saveAndContinueButton),
        );
        await act(async () => {
          saveSecurityButton!.click();
        });
        await flushMicrotasks();
        expect(onSaveSecurity).toHaveBeenCalledWith('enterprise');
        expect(onApplySecurity).toHaveBeenCalledWith({ step: 'security', preset: 'enterprise' });
        expect(onContinueSecurity).toHaveBeenCalledTimes(1);
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });
    it('allows stored-secret channel retries and ignores stale completions after changing channels', async () => {
      const catalog = await loadRealCatalog();
      const copy = getOnboardingCopy('en');
      const telegram = catalog.channels.find((channel) => channel.id === 'telegram');
      const discord = catalog.channels.find((channel) => channel.id === 'discord');
      expect(telegram?.onboardingQuestions.some((question) => question.type === 'secret')).toBe(true);
      expect(discord).toBeDefined();
      const snapshot = createBaseSnapshot({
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
      const onApplyStep = jest.fn((_operation: OnboardingOperationalStep): Promise<unknown> => {
        applyCount += 1;
        return applyCount === 3 ? staleApply.promise : Promise.resolve(null);
      });
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        await act(async () => {
          root = createRoot(container);
          root.render(
            React.createElement(ChannelsStep, {
              channels: catalog.channels,
              selectedProfile: catalog.profiles[0],
              snapshot,
              step: snapshot.steps[4],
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
        await flushMicrotasks();

        const openTelegram = container.querySelector(
          `button[aria-label="${copy.steps.channels.inspectChannelAriaLabel}: ${telegram!.label}"]`,
        ) as HTMLButtonElement;
        await act(async () => {
          openTelegram.click();
        });
        await flushMicrotasks();

        const publicInput = document.body.querySelector(
          '#onboarding-channel-question-1',
        ) as HTMLInputElement;
        const secretInput = document.body.querySelector(
          '#onboarding-channel-question-0',
        ) as HTMLInputElement;
        expect(secretInput.type).toBe('password');
        await act(async () => {
          setReactInputValue(publicInput, '123,456');
        });
        await flushMicrotasks();
        expect(publicInput.value).toBe('123,456');

        let dialog = document.body.querySelector('[role="dialog"]')!;
        const applyButton = Array.from(dialog.querySelectorAll('button')).find(
          (button) => button.textContent?.includes(copy.shell.continueButton),
        ) as HTMLButtonElement;
        expect(applyButton.disabled).toBe(false);
        const initialSecret = 'telegram-initial-test-secret';
        await act(async () => {
          setReactInputValue(secretInput, initialSecret);
        });
        await flushMicrotasks();
        expect(applyButton.disabled).toBe(false);
        await act(async () => {
          applyButton.click();
        });
        await flushMicrotasks();

        expect(onApplyStep).toHaveBeenNthCalledWith(1, {
          step: 'channels',
          channelId: 'telegram',
          mode: telegram!.defaultMode,
          answers: { telegram_allowed_user_ids: '123,456' },
          credentials: { telegram_bot_token: initialSecret },
        });
        expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();

        const transientSecret = 'telegram-transient-test-secret';
        await act(async () => {
          setReactInputValue(secretInput, transientSecret);
        });
        await flushMicrotasks();
        await act(async () => {
          applyButton.click();
        });
        await flushMicrotasks();
        expect(onApplyStep).toHaveBeenNthCalledWith(2, expect.objectContaining({
          credentials: { telegram_bot_token: transientSecret },
        }));

        await act(async () => {
          setReactInputValue(secretInput, '');
        });
        await flushMicrotasks();
        await act(async () => {
          applyButton.click();
        });
        await flushMicrotasks();
        expect(onApplyStep).toHaveBeenNthCalledWith(3, expect.objectContaining({
          credentials: {},
        }));

        const closeButton = dialog.querySelector(
          `button[aria-label="${copy.shell.dismissLabel}"]`,
        ) as HTMLButtonElement;
        await act(async () => {
          closeButton.click();
        });
        await flushMicrotasks();
        const openDiscord = container.querySelector(
          `button[aria-label="${copy.steps.channels.inspectChannelAriaLabel}: ${discord!.label}"]`,
        ) as HTMLButtonElement;
        await act(async () => {
          openDiscord.click();
        });
        await flushMicrotasks();

        await act(async () => {
          staleApply.resolve({ ok: true });
          await staleApply.promise;
        });
        await flushMicrotasks();

        dialog = document.body.querySelector('[role="dialog"]')!;
        expect(dialog.getAttribute('aria-label')).toBe(
          `${copy.steps.channels.channelDetailsTitle}: ${discord!.label}`,
        );
        expect(document.body.querySelector('#onboarding-channel-question-0')?.getAttribute('value'))
          .not.toBe(transientSecret);
        expect(window.localStorage.length).toBe(0);
        expect(window.sessionStorage.length).toBe(0);
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });
  });

  describe('6. Phase 2 regressions — stale writes, conflicts, locale semantics, and hydration', () => {
    it('does not preselect or advance from the provider step, then saves and applies after an explicit choice', async () => {
      const catalog = await loadRealCatalog();
      const copy = getOnboardingCopy('en');
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        let currentSnapshot = createBaseSnapshot({
          revision: 2,
          currentStep: 'provider',
        });
        const postedPayloads: OnboardingUnifiedActionInput[] = [];

        const mockFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/api/onboarding/unified/catalog')) {
            return new Response(JSON.stringify({ success: true, catalog }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/model-picker')) {
            return new Response(JSON.stringify({ success: false }), { status: 404 });
          }
          if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
            return new Response(JSON.stringify({ success: true, snapshot: currentSnapshot }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/unified') && init?.method === 'POST') {
            const payload = JSON.parse(String(init.body)) as OnboardingUnifiedActionInput;
            postedPayloads.push(payload);
            currentSnapshot = createBaseSnapshot({
              revision: currentSnapshot.revision + 1,
              currentStep: 'provider',
              drafts: {
                provider: { providerId: 'openai', modelId: null },
                security: null,
                channels: null,
                personalization: null,
                firstMission: null,
              },
            });
            return new Response(
              JSON.stringify({
                success: true,
                snapshot: currentSnapshot,
                receipt: {
                  actionId: payload.actionId,
                  action: payload.action,
                  requestHash: 'f'.repeat(64),
                  resultingRevision: currentSnapshot.revision,
                  occurredAt: '2026-11-22T03:05:00.000Z',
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
        globalThis.fetch = mockFetch;

        await act(async () => {
          root = createRoot(container);
          root.render(React.createElement(UnifiedOnboardingExperience));
        });
        await flushMicrotasks();

        const providerButtons = Array.from(
          container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'),
        );
        const selectableCount = catalog.providers.filter((p) => p.selectableInDraft !== false).length;
        expect(providerButtons).toHaveLength(selectableCount);
        expect(
          providerButtons.every((button) => button.getAttribute('aria-pressed') === 'false'),
        ).toBe(true);
        expect(container.querySelector('button[aria-pressed="true"]')).toBeNull();

        const continueButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === copy.shell.continueButton,
        );
        expect(continueButton).toBeDefined();
        await act(async () => {
          continueButton!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(0);
        expect(container.querySelector('button[aria-current="step"]')?.textContent).toContain(
          copy.steps.provider.title,
        );

        const providerRailButton = Array.from(
          container.querySelectorAll<HTMLButtonElement>('nav[aria-label] button'),
        ).find((button) => button.textContent?.includes(copy.steps.provider.title));
        expect(providerRailButton).toBeDefined();
        await act(async () => {
          providerRailButton!.click();
        });
        await flushMicrotasks();

        const openAiProvider = catalog.providers.find((provider) => provider.id === 'openai');
        expect(openAiProvider).toBeDefined();
        const openAiButton = Array.from(
          container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'),
        ).find((button) => button.textContent?.includes(openAiProvider!.name));
        expect(openAiButton).toBeDefined();
        expect(openAiButton?.getAttribute('aria-pressed')).toBe('false');
        await act(async () => {
          openAiButton!.click();
        });
        await flushMicrotasks();

        expect(openAiButton?.getAttribute('aria-pressed')).toBe('true');
        expect(postedPayloads).toHaveLength(0);
        const transientCredential = 'sk-test-transient-provider-credential';
        const credentialInput = container.querySelector(
          '#onboarding-provider-credential',
        ) as HTMLInputElement;
        expect(credentialInput.type).toBe('password');
        await act(async () => {
          setReactInputValue(credentialInput, transientCredential);
        });
        await flushMicrotasks();
        expect(postedPayloads).toHaveLength(0);

        const providerContinueButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === copy.shell.continueButton,
        );
        expect(providerContinueButton).toBeDefined();
        await act(async () => {
          providerContinueButton!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(2);
        expect(postedPayloads[0]).toMatchObject({
          action: 'save_draft',
          expectedRevision: 2,
          draft: {
            step: 'provider',
            providerId: 'openai',
            modelId: null,
          },
        });
        expect(postedPayloads[1]).toMatchObject({
          action: 'apply_step',
          expectedRevision: 3,
          operation: {
            step: 'provider',
            providerId: 'openai',
            modelId: null,
            credential: transientCredential,
          },
        });
        expect(JSON.stringify(postedPayloads[0])).not.toContain(transientCredential);
        expect(container.querySelector('#onboarding-provider-credential')).toBeNull();
        expect(container.querySelector('button[aria-current="step"]')?.textContent).toContain(
          copy.steps.security.title,
        );
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });

    it('keeps a provider edit made during an in-flight save when a stale snapshot arrives', async () => {
      const catalog = await loadRealCatalog();
      const copy = getOnboardingCopy('en');
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        const initialSnapshot = createBaseSnapshot({
          revision: 2,
          drafts: {
            provider: { providerId: 'openai', modelId: 'gpt-4o' },
            security: null,
            channels: null,
            personalization: null,
            firstMission: null,
          },
        });
        const deferredSave = createDeferred<boolean>();
        const onSaveProvider = jest.fn(() => deferredSave.promise);

        await act(async () => {
          root = createRoot(container);
          root.render(
            React.createElement(ProviderStep, {
              providers: catalog.providers,
              snapshot: initialSnapshot,
              step: initialSnapshot.steps[2],
              modelPicker: null,
              modelCatalog: catalog.modelCatalog,
              copy,
              mutating: false,
              onSaveProviderDraft: onSaveProvider,
              onDefer: async () => null,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();

        const openAiButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes('OpenAI') && button.hasAttribute('aria-pressed'),
        );
        const anthropicButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes('Anthropic') && button.hasAttribute('aria-pressed'),
        );
        const saveButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === copy.steps.provider.saveProviderDraftLabel,
        );
        expect(openAiButton).toBeDefined();
        expect(anthropicButton).toBeDefined();
        expect(saveButton).toBeDefined();

        await act(async () => {
          saveButton!.click();
        });
        await flushMicrotasks();
        expect(onSaveProvider).toHaveBeenCalledWith('openai', 'gpt-4o');

        await act(async () => {
          anthropicButton!.click();
        });
        await flushMicrotasks();
        expect(anthropicButton!.getAttribute('aria-pressed')).toBe('true');

        await act(async () => {
          deferredSave.resolve(true);
          await deferredSave.promise;
        });
        await flushMicrotasks();

        const staleSnapshot = createBaseSnapshot({
          revision: 1,
          drafts: {
            provider: { providerId: 'openai', modelId: 'gpt-4o' },
            security: null,
            channels: null,
            personalization: null,
            firstMission: null,
          },
        });
        await act(async () => {
          root!.render(
            React.createElement(ProviderStep, {
              providers: catalog.providers,
              snapshot: staleSnapshot,
              step: staleSnapshot.steps[2],
              modelPicker: null,
              modelCatalog: catalog.modelCatalog,
              copy,
              mutating: false,
              onSaveProviderDraft: onSaveProvider,
              onDefer: async () => null,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();

        expect(anthropicButton!.getAttribute('aria-pressed')).toBe('true');
        expect(openAiButton!.getAttribute('aria-pressed')).toBe('false');
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });

    it('keeps a personalization edit made during an in-flight save when a stale snapshot arrives', async () => {
      const copy = getOnboardingCopy('en');
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        const initialSnapshot = createBaseSnapshot({
          revision: 2,
          drafts: {
            provider: null,
            security: null,
            channels: null,
            personalization: { answers: { agentName: 'Original Agent' } },
            firstMission: null,
          },
        });
        const deferredSave = createDeferred<boolean>();
        const onSavePersonalization = jest.fn(() => deferredSave.promise);

        await act(async () => {
          root = createRoot(container);
          root.render(
            React.createElement(PersonalizationChatStep, {
              snapshot: initialSnapshot,
              step: initialSnapshot.steps[5],
              copy,
              mutating: false,
              onSavePersonalizationDraft: onSavePersonalization,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();

        const textarea = container.querySelector(
          '#personalization-chat-input',
        ) as HTMLTextAreaElement;
        const submitButton = container.querySelector('button[type="submit"]') as HTMLButtonElement;
        expect(textarea).not.toBeNull();
        expect(submitButton).not.toBeNull();

        await act(async () => {
          setReactInputValue(textarea, 'Submitted Agent');
        });
        await flushMicrotasks();
        await act(async () => {
          submitButton.click();
        });
        await flushMicrotasks();
        expect(onSavePersonalization).toHaveBeenCalledWith({ agentName: 'Submitted Agent' });

        await act(async () => {
          setReactInputValue(textarea, 'Newer Agent');
        });
        await flushMicrotasks();
        await act(async () => {
          deferredSave.resolve(true);
          await deferredSave.promise;
        });
        await flushMicrotasks();

        const staleSnapshot = createBaseSnapshot({
          revision: 1,
          drafts: {
            provider: null,
            security: null,
            channels: null,
            personalization: { answers: { agentName: 'Oldest Agent' } },
            firstMission: null,
          },
        });
        await act(async () => {
          root!.render(
            React.createElement(PersonalizationChatStep, {
              snapshot: staleSnapshot,
              step: staleSnapshot.steps[5],
              copy,
              mutating: false,
              onSavePersonalizationDraft: onSavePersonalization,
              onContinue: () => {},
            }),
          );
        });
        await flushMicrotasks();

        expect(container.querySelector('#personalization-chat-input')).toBe(textarea);
        expect(textarea.value).toBe('Newer Agent');
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });

    it('shows only the partial static-catalog notice for a selected provider with static models', async () => {
      const catalog = await loadRealCatalog();
      const copy = getOnboardingCopy('en');
      const staticProvider = catalog.providers.find((provider) =>
        provider.models.some((model) => model.source === 'static'),
      );
      if (!staticProvider) {
        throw new Error('Expected the real catalog to contain a provider with static models.');
      }

      const snapshot = createBaseSnapshot({
        drafts: {
          provider: { providerId: staticProvider.id, modelId: null },
          security: null,
          channels: null,
          personalization: null,
          firstMission: null,
        },
      });
      const html = decodeHtmlEntities(
        renderToStaticMarkup(
          React.createElement(ProviderStep, {
            providers: catalog.providers,
            snapshot,
            step: snapshot.steps[2],
            modelPicker: null,
            modelCatalog: { dynamicAvailable: true, usingStaticFallback: false },
            copy,
            mutating: false,
            onSaveProviderDraft: async () => null,
            onDefer: async () => null,
            onContinue: () => {},
          }),
        ),
      );

      expect(html).toContain(copy.steps.provider.partialDynamicCatalogFallbackNotice);
      expect(html).not.toContain(copy.steps.provider.dynamicCatalogFallbackNotice);
    });

    it('reapplies a conflicted personalization null patch against the latest saved answers without changing the action id', async () => {
      const catalog = await loadRealCatalog();
      const copy = getOnboardingCopy('en');
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        const initialSnapshot = createBaseSnapshot({
          revision: 7,
          currentStep: 'personalization',
          drafts: {
            provider: null,
            security: null,
            channels: null,
            personalization: {
              answers: {
                agentName: 'Initial Agent',
                userName: 'Initial User',
                preferredAddress: 'Captain',
              },
            },
            firstMission: null,
          },
        });
        const latestSnapshot = createBaseSnapshot({
          revision: 8,
          currentStep: 'channels',
          drafts: {
            provider: null,
            security: null,
            channels: null,
            personalization: {
              answers: {
                agentName: 'Shared Agent',
                userName: 'External User',
                preferredAddress: 'Captain',
                timezone: 'UTC',
              },
            },
            firstMission: null,
          },
        });
        const expectedMergedAnswers = {
          agentName: 'Shared Agent',
          preferredAddress: 'Captain',
          timezone: 'UTC',
        };
        const appliedSnapshot = createBaseSnapshot({
          revision: 9,
          currentStep: 'personalization',
          drafts: {
            provider: null,
            security: null,
            channels: null,
            personalization: { answers: expectedMergedAnswers },
            firstMission: null,
          },
        });
        const refreshedSnapshot = createBaseSnapshot({
          revision: 10,
          currentStep: 'first-mission',
          drafts: {
            provider: null,
            security: null,
            channels: null,
            personalization: { answers: expectedMergedAnswers },
            firstMission: null,
          },
        });
        const postedPayloads: OnboardingUnifiedActionInput[] = [];
        let unifiedGetCount = 0;

        const mockFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/api/onboarding/unified/catalog')) {
            return new Response(JSON.stringify({ success: true, catalog }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/model-picker')) {
            return new Response(JSON.stringify({ success: false }), { status: 404 });
          }
          if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
            unifiedGetCount += 1;
            const snapshot = unifiedGetCount === 1
              ? initialSnapshot
              : unifiedGetCount === 2
                ? latestSnapshot
                : refreshedSnapshot;
            return new Response(JSON.stringify({ success: true, snapshot }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/unified') && init?.method === 'POST') {
            const payload = JSON.parse(String(init.body)) as OnboardingUnifiedActionInput;
            postedPayloads.push(payload);
            if (postedPayloads.length === 1) {
              return new Response(
                JSON.stringify({
                  success: false,
                  error: {
                    code: 'ONBOARDING_REVISION_CONFLICT',
                    message: 'Revision conflict',
                  },
                }),
                { status: 409, headers: { 'content-type': 'application/json' } },
              );
            }
            return new Response(
              JSON.stringify({
                success: true,
                snapshot: appliedSnapshot,
                receipt: {
                  actionId: payload.actionId,
                  action: payload.action,
                  requestHash: 'd'.repeat(64),
                  resultingRevision: appliedSnapshot.revision,
                  occurredAt: '2026-11-22T03:00:00.000Z',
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
        globalThis.fetch = mockFetch;

        await act(async () => {
          root = createRoot(container);
          root.render(React.createElement(UnifiedOnboardingExperience));
        });
        await flushMicrotasks();

        const userNameFieldButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes(copy.steps.personalization.fields.userName.label),
        );
        expect(userNameFieldButton).toBeDefined();
        await act(async () => {
          userNameFieldButton!.click();
        });
        await flushMicrotasks();

        const textarea = container.querySelector(
          '#personalization-chat-input',
        ) as HTMLTextAreaElement;
        const clearButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === copy.steps.personalization.clearFieldLabel,
        );
        expect(textarea).not.toBeNull();
        expect(clearButton).toBeDefined();
        await act(async () => {
          clearButton!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(1);
        expect(container.querySelector('[role="alert"]')?.textContent).toContain(
          copy.errors.conflict.title,
        );
        expect(container.querySelector('button[aria-current="step"]')?.textContent).toContain(
          copy.steps.personalization.title,
        );
        expect(container.querySelector('#personalization-chat-input')).toBe(textarea);
        expect(textarea.value).toBe('');
        expect(container.textContent).toContain(`#${latestSnapshot.revision}`);

        const reapplyButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === copy.errors.conflict.actionLabel,
        );
        expect(reapplyButton).toBeDefined();
        await act(async () => {
          reapplyButton!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(2);
        const firstPayload = postedPayloads[0];
        const reappliedPayload = postedPayloads[1];
        expect(reappliedPayload.actionId).toBe(firstPayload.actionId);
        expect(reappliedPayload).toEqual({
          ...firstPayload,
          expectedRevision: latestSnapshot.revision,
          draft: {
            step: 'personalization',
            answers: expectedMergedAnswers,
          },
        });

        const optionsBtnForRefresh = Array.from(container.querySelectorAll('button')).find(
          (button) => button.getAttribute('aria-label') === copy.shell.optionsMenuLabel,
        );
        expect(optionsBtnForRefresh).toBeDefined();
        await act(async () => {
          optionsBtnForRefresh!.click();
        });
        await flushMicrotasks();
        const refreshButton = Array.from(container.querySelectorAll('[role="menuitem"]')).find(
          (button) => button.textContent?.includes(copy.shell.refreshButton),
        ) as HTMLButtonElement | undefined;
        expect(refreshButton).toBeDefined();
        await act(async () => {
          refreshButton!.click();
        });
        await flushMicrotasks();

        expect(unifiedGetCount).toBe(3);
        expect(container.querySelector('button[aria-current="step"]')?.textContent).toContain(
          copy.steps.personalization.title,
        );
        expect(container.querySelector('#personalization-chat-input')).toBe(textarea);
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });

    it('treats an idempotency conflict as terminal and leaves onboarding controls usable', async () => {
      const catalog = await loadRealCatalog();
      const copy = getOnboardingCopy('en');
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        const initialSnapshot = createBaseSnapshot({ revision: 4, currentStep: 'provider' });
        const postedPayloads: OnboardingUnifiedActionInput[] = [];
        const mockFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/api/onboarding/unified/catalog')) {
            return new Response(JSON.stringify({ success: true, catalog }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/model-picker')) {
            return new Response(JSON.stringify({ success: false }), { status: 404 });
          }
          if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
            return new Response(JSON.stringify({ success: true, snapshot: initialSnapshot }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/unified') && init?.method === 'POST') {
            const payload = JSON.parse(String(init.body)) as OnboardingUnifiedActionInput;
            postedPayloads.push(payload);
            return new Response(
              JSON.stringify({
                success: false,
                error: {
                  code: 'ONBOARDING_IDEMPOTENCY_CONFLICT',
                  message: 'Action id was reused for different content',
                },
              }),
              { status: 409, headers: { 'content-type': 'application/json' } },
            );
          }
          return new Response('{}', { status: 404 });
        }) as unknown as typeof fetch;
        globalThis.fetch = mockFetch;

        await act(async () => {
          root = createRoot(container);
          root.render(React.createElement(UnifiedOnboardingExperience));
        });
        await flushMicrotasks();

        const deferButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.includes(copy.shell.deferStepButton),
        );
        expect(deferButton).toBeDefined();
        await act(async () => {
          deferButton!.click();
        });
        await flushMicrotasks();

        const alert = container.querySelector('[role="alert"]');
        expect(alert?.textContent).toContain(copy.errors.conflict.idempotencyTitle);
        expect(alert?.textContent).toContain(copy.errors.conflict.idempotencyMessage);
        expect(container.textContent).not.toContain(copy.errors.conflict.actionLabel);
        expect(postedPayloads).toHaveLength(1);

        const localeSelect = container.querySelector(
          '#onboarding-locale-select',
        ) as HTMLSelectElement;
        const optionsBtnAfterConflict = Array.from(container.querySelectorAll('button')).find(
          (button) => button.getAttribute('aria-label') === copy.shell.optionsMenuLabel,
        );
        expect(optionsBtnAfterConflict).toBeDefined();
        await act(async () => {
          optionsBtnAfterConflict!.click();
        });
        await flushMicrotasks();
        const resetButton = Array.from(container.querySelectorAll('[role="menuitem"]')).find(
          (button) => button.textContent?.includes(copy.shell.resetButton),
        ) as HTMLButtonElement | undefined;
        expect(localeSelect.disabled).toBe(false);
        expect(resetButton?.disabled).toBe(false);
        expect(deferButton!.disabled).toBe(false);
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });

    it('defers locale activation until start and preserves the selected locale with semantic RTL fallback', async () => {
      const catalog = await loadRealCatalog();
      const { container, cleanup, createRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;

      try {
        const initialSnapshot = createBaseSnapshot({
          revision: 0,
          startedAt: null,
          currentStep: 'profile',
        });
        const postedPayloads: OnboardingUnifiedActionInput[] = [];
        const mockFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/api/onboarding/unified/catalog')) {
            return new Response(JSON.stringify({ success: true, catalog }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/model-picker')) {
            return new Response(JSON.stringify({ success: false }), { status: 404 });
          }
          if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
            return new Response(JSON.stringify({ success: true, snapshot: initialSnapshot }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/unified') && init?.method === 'POST') {
            const payload = JSON.parse(String(init.body)) as OnboardingUnifiedActionInput;
            postedPayloads.push(payload);
            const startedSnapshot = createBaseSnapshot({
              revision: 1,
              startedAt: '2026-11-22T03:00:00.000Z',
              currentStep: 'profile',
              locale: 'ar',
            });
            return new Response(
              JSON.stringify({
                success: true,
                snapshot: startedSnapshot,
                receipt: {
                  actionId: payload.actionId,
                  action: payload.action,
                  requestHash: 'e'.repeat(64),
                  resultingRevision: 1,
                  occurredAt: '2026-11-22T03:00:00.000Z',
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
        globalThis.fetch = mockFetch;

        await act(async () => {
          root = createRoot(container);
          root.render(React.createElement(UnifiedOnboardingExperience));
        });
        await flushMicrotasks();

        const localeSelect = container.querySelector(
          '#onboarding-locale-select',
        ) as HTMLSelectElement;
        expect(localeSelect).not.toBeNull();
        await act(async () => {
          localeSelect.value = 'ar';
          localeSelect.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
        });
        await flushMicrotasks();

        const arCopy = getOnboardingCopy('ar');
        expect(postedPayloads).toHaveLength(0);
        expect(localeSelect.value).toBe('ar');
        expect(container.querySelector('main#main-content')?.getAttribute('lang')).toBe('ar');
        expect(container.querySelector('main#main-content')?.getAttribute('dir')).toBe('rtl');
        expect(document.documentElement.lang).toBe('ar');
        expect(document.documentElement.dir).toBe('rtl');
        expect(document.cookie).toContain('NEXT_LOCALE=ar');

        const startButton = Array.from(container.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === arCopy.steps.installation.startActionLabel,
        );
        expect(startButton).toBeDefined();
        await act(async () => {
          startButton!.click();
        });
        await flushMicrotasks();

        expect(postedPayloads).toHaveLength(1);
        expect(postedPayloads[0]).toMatchObject({
          action: 'start',
          surface: 'web',
          locale: 'ar',
          expectedRevision: 0,
        });
        expect(document.cookie).toContain('NEXT_LOCALE=ar');
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
      }
    });

    it.each(['en', 'ar'] as const)('hydrates the real onboarding shell without mismatch for %s', async (locale) => {
      const catalog = await loadRealCatalog();
      const { container, cleanup, hydrateRoot } = await setupJsdomEnvironment();
      let root: DomRoot | null = null;
      const recoverableErrors: unknown[] = [];
      const consoleErrors: string[] = [];
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(
        (...args: Array<unknown>) => {
          consoleErrors.push(
            args
              .map((argument) => argument instanceof Error
                ? `${argument.name}: ${argument.message}`
                : String(argument))
              .join(' '),
          );
        },
      );

      try {
        document.documentElement.lang = locale;
        if (locale === 'ar') {
          document.cookie = 'NEXT_LOCALE=ar; path=/';
        }

        const snapshot = createBaseSnapshot({
          revision: 0,
          startedAt: null,
          currentStep: 'installation',
          locale,
        });
        const mockFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/api/onboarding/unified/catalog')) {
            return new Response(JSON.stringify({ success: true, catalog }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (url.includes('/api/onboarding/model-picker')) {
            return new Response(JSON.stringify({ success: false }), { status: 404 });
          }
          if (url.includes('/api/onboarding/unified') && (!init?.method || init.method === 'GET')) {
            return new Response(JSON.stringify({ success: true, snapshot }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          return new Response('{}', { status: 404 });
        }) as unknown as typeof fetch;
        globalThis.fetch = mockFetch;

        const experience = React.createElement(UnifiedOnboardingExperience);
        const serverHtml = renderToString(experience);
        expect(serverHtml).toContain('id="main-content"');
        container.innerHTML = serverHtml;

        await act(async () => {
          root = hydrateRoot(container, experience, {
            onRecoverableError: (error) => recoverableErrors.push(error),
          });
        });
        await flushMicrotasks();

        expect(recoverableErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
        expect(container.querySelector('main#main-content')?.getAttribute('lang')).toBe(locale);
        expect(container.querySelector('main#main-content')?.getAttribute('dir')).toBe(
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        expect(document.documentElement.lang).toBe(locale);
        expect(document.documentElement.dir).toBe(locale === 'ar' ? 'rtl' : 'ltr');
        if (locale === 'ar') {
          expect(document.cookie).toContain('NEXT_LOCALE=ar');
        }
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
        }
        cleanup();
        consoleErrorSpy.mockRestore();
      }
    });
  });
});
