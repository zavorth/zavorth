// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import {
  ERROR_CODE_KEYS,
  ERROR_SURFACE_LAYERS,
  errorCardKey,
  errorRecoveryPlan,
  formatErrorDiagnostics,
  parseErrorSurface,
  type ErrorCardKey,
  type ErrorCodeKey,
  type ErrorRecoveryPlan,
  type ErrorSurface,
  type ErrorSurfaceLayer,
} from '@zavorth/core';
import {
  FailureCard,
  ErrorBoundary,
  RootErrorBoundary,
  OverlayErrorBoundary,
  ExtensionErrorBoundary,
} from '../src/primitives';
import { click, render } from './harness';
import { ZAVORTH_LOCALES, type ZavorthLocale } from '../src/i18n/locales';
import { DICTIONARIES } from '../src/i18n/dictionaries';
import { EN_MESSAGES } from '../src/i18n/catalog';

describe('Failure Domain & Error Surface (F0 / Lote D)', () => {
  describe('Layer and Code Constants', () => {
    it('defines exactly 8 architectural stack layers', () => {
      expect(ERROR_SURFACE_LAYERS).toHaveLength(8);
      expect(ERROR_SURFACE_LAYERS).toContain('provider');
      expect(ERROR_SURFACE_LAYERS).toContain('endpoint');
      expect(ERROR_SURFACE_LAYERS).toContain('streaming');
      expect(ERROR_SURFACE_LAYERS).toContain('auth');
      expect(ERROR_SURFACE_LAYERS).toContain('billing');
      expect(ERROR_SURFACE_LAYERS).toContain('gateway');
      expect(ERROR_SURFACE_LAYERS).toContain('runtime');
      expect(ERROR_SURFACE_LAYERS).toContain('disk');
    });

    it('defines exactly 31 classifier failure codes', () => {
      expect(ERROR_CODE_KEYS).toHaveLength(31);
      expect(ERROR_CODE_KEYS).toContain('SESSION_NOT_OWNED');
      expect(ERROR_CODE_KEYS).toContain('free_tier_disabled');
      expect(ERROR_CODE_KEYS).toContain('free_tier_rate_limited');
      expect(ERROR_CODE_KEYS).toContain('free_tier_at_capacity');
      expect(ERROR_CODE_KEYS).toContain('free_tier_model_not_free');
      expect(ERROR_CODE_KEYS).toContain('free_tier_route');
      expect(ERROR_CODE_KEYS).toContain('free_tier_outage');
      expect(ERROR_CODE_KEYS).toContain('free_tier_refused');
      expect(ERROR_CODE_KEYS).toContain('network_error');
      expect(ERROR_CODE_KEYS).toContain('unknown');
    });
  });

  describe('Wire Payload Parsing & Resilience', () => {
    it('returns null for null, undefined, primitive, or empty object inputs', () => {
      expect(parseErrorSurface(null)).toBeNull();
      expect(parseErrorSurface(undefined)).toBeNull();
      expect(parseErrorSurface('error')).toBeNull();
      expect(parseErrorSurface(404)).toBeNull();
      expect(parseErrorSurface({})).toBeNull();
    });

    it('returns null when layer is missing or unknown', () => {
      expect(parseErrorSurface({ code: 'timeout' })).toBeNull();
      expect(parseErrorSurface({ layer: 'unsupported_layer', code: 'timeout' })).toBeNull();
    });

    it('parses valid camelCase payloads correctly', () => {
      const parsed = parseErrorSurface({
        layer: 'auth',
        code: 'auth_permanent',
        retryable: false,
        provider: 'anthropic',
        model: 'claude-3-opus',
        authKind: 'api_key',
        providerLabel: 'Anthropic Claude',
        apiKeyEnv: 'ANTHROPIC_API_KEY',
        message: 'Invalid key format',
      });

      expect(parsed).toEqual({
        layer: 'auth',
        code: 'auth_permanent',
        retryable: false,
        provider: 'anthropic',
        model: 'claude-3-opus',
        authKind: 'api_key',
        providerLabel: 'Anthropic Claude',
        apiKeyEnv: 'ANTHROPIC_API_KEY',
        message: 'Invalid key format',
      });
    });

    it('parses snake_case backend payloads cleanly into typed properties', () => {
      const parsed = parseErrorSurface({
        layer: 'provider',
        code: 'overloaded',
        retryable: true,
        auth_kind: 'oauth',
        provider_label: 'Google Vertex',
        api_key_env: 'VERTEX_CREDENTIALS',
      });

      expect(parsed).toEqual({
        layer: 'provider',
        code: 'overloaded',
        retryable: true,
        authKind: 'oauth',
        providerLabel: 'Google Vertex',
        apiKeyEnv: 'VERTEX_CREDENTIALS',
      });
    });
  });

  describe('Single Resolvers: errorCardKey & errorRecoveryPlan', () => {
    it('resolves generic layer for absent or null surface', () => {
      expect(errorCardKey(null)).toEqual({ layer: 'generic' });
      expect(errorCardKey(undefined)).toEqual({ layer: 'generic' });
    });

    it('resolves dedicated code key when code is in ERROR_CODE_KEYS', () => {
      for (const code of ERROR_CODE_KEYS) {
        const surface: ErrorSurface = { layer: 'provider', code, retryable: true };
        expect(errorCardKey(surface)).toEqual({ code });
      }
    });

    it('falls back to layer key when code is unlisted', () => {
      const surface: ErrorSurface = { layer: 'disk', code: 'custom_unrecognized_code', retryable: false };
      expect(errorCardKey(surface)).toEqual({ layer: 'disk' });
    });

    it('derives recovery plan with code-specific overrides', () => {
      // SESSION_NOT_OWNED
      const sessionSurface: ErrorSurface = { layer: 'gateway', code: 'SESSION_NOT_OWNED', retryable: false };
      const sessionPlan = errorRecoveryPlan(sessionSurface);
      expect(sessionPlan.retry).toBe(false);
      expect(sessionPlan.startNewSession).toBe(true);

      // context_overflow
      const contextSurface: ErrorSurface = { layer: 'provider', code: 'context_overflow', retryable: false };
      const contextPlan = errorRecoveryPlan(contextSurface);
      expect(contextPlan.compress).toBe(true);
      expect(contextPlan.startNewSession).toBe(true);
      expect(contextPlan.retry).toBe(false);

      // disk_full
      const diskSurface: ErrorSurface = { layer: 'disk', code: 'disk_full', retryable: true };
      const diskPlan = errorRecoveryPlan(diskSurface);
      expect(diskPlan.openZavorthFolder).toBe(true);
      expect(diskPlan.retry).toBe(true);

      // model_not_found
      const modelSurface: ErrorSurface = { layer: 'provider', code: 'model_not_found', retryable: false };
      const modelPlan = errorRecoveryPlan(modelSurface);
      expect(modelPlan.chooseModel).toBe(true);
      expect(modelPlan.retry).toBe(false);

      // free_tier_* refusal
      const freeSurface: ErrorSurface = { layer: 'gateway', code: 'free_tier_at_capacity', retryable: false };
      const freePlan = errorRecoveryPlan(freeSurface);
      expect(freePlan.signInFreeTier).toBe(true);
      expect(freePlan.retry).toBe(false);
    });
  });

  describe('Diagnostics Formatter', () => {
    it('formats plain text diagnostics with timestamp and metadata', () => {
      const surface: ErrorSurface = {
        layer: 'provider',
        code: 'rate_limit',
        retryable: true,
        provider: 'OpenAI',
        model: 'gpt-4o',
      };

      const diagnostics = formatErrorDiagnostics({
        appVersion: '2.1.0',
        errorText: 'Rate limit 429',
        surface,
      });

      expect(diagnostics).toContain('=== Zavorth Error Diagnostic Report ===');
      expect(diagnostics).toContain('Stack Layer: provider');
      expect(diagnostics).toContain('Classifier Code: rate_limit');
      expect(diagnostics).toContain('Target Provider: OpenAI');
      expect(diagnostics).toContain('Model Identifier: gpt-4o');
      expect(diagnostics).toContain('Application Version: 2.1.0');
      expect(diagnostics).toContain('Error Message: Rate limit 429');
    });
  });

  describe('Table Test: 8 Layers x 31 Codes x 37 Locales', () => {
    it('guarantees valid non-empty copy in all 37 shipped locales', () => {
      expect(ZAVORTH_LOCALES).toHaveLength(37);

      for (const locale of ZAVORTH_LOCALES) {
        const dict = DICTIONARIES[locale] || EN_MESSAGES;

        // Verify all 8 layers have title and body
        for (const layer of ERROR_SURFACE_LAYERS) {
          const titleKey = `error.layer.${layer}.title`;
          const bodyKey = `error.layer.${layer}.body`;
          const title = dict[titleKey as keyof typeof dict] || EN_MESSAGES[titleKey as keyof typeof EN_MESSAGES];
          const body = dict[bodyKey as keyof typeof dict] || EN_MESSAGES[bodyKey as keyof typeof EN_MESSAGES];

          expect(title, `Missing layer title for ${layer} in ${locale}`).toBeDefined();
          expect(title.length, `Empty layer title for ${layer} in ${locale}`).toBeGreaterThan(0);
          expect(body, `Missing layer body for ${layer} in ${locale}`).toBeDefined();
          expect(body.length, `Empty layer body for ${layer} in ${locale}`).toBeGreaterThan(0);
        }

        // Verify all 31 codes have title and body
        for (const code of ERROR_CODE_KEYS) {
          const titleKey = `error.code.${code}.title`;
          const bodyKey = `error.code.${code}.body`;
          const title = dict[titleKey as keyof typeof dict] || EN_MESSAGES[titleKey as keyof typeof EN_MESSAGES];
          const body = dict[bodyKey as keyof typeof dict] || EN_MESSAGES[bodyKey as keyof typeof EN_MESSAGES];

          expect(title, `Missing code title for ${code} in ${locale}`).toBeDefined();
          expect(title.length, `Empty code title for ${code} in ${locale}`).toBeGreaterThan(0);
          expect(body, `Missing code body for ${code} in ${locale}`).toBeDefined();
          expect(body.length, `Empty code body for ${code} in ${locale}`).toBeGreaterThan(0);
        }

        // Verify all 10 recovery action buttons have localized labels
        const actionKeys = [
          'error.action.retry',
          'error.action.chooseModel',
          'error.action.compress',
          'error.action.startNewSession',
          'error.action.editMessage',
          'error.action.openZavorthFolder',
          'error.action.updateApiKey',
          'error.action.signInAgain',
          'error.action.signInFreeTier',
          'error.action.switchProvider',
        ];

        for (const actKey of actionKeys) {
          const actionText = dict[actKey as keyof typeof dict] || EN_MESSAGES[actKey as keyof typeof EN_MESSAGES];
          expect(actionText, `Missing action copy ${actKey} in ${locale}`).toBeDefined();
          expect(actionText.length, `Empty action copy ${actKey} in ${locale}`).toBeGreaterThan(0);
        }
      }
    });
  });

  describe('FailureCard Primitive', () => {
    it('renders inline failure card with buttons and diagnostic copy', async () => {
      const handleAction = vi.fn();
      const handleDismiss = vi.fn();

      const surface: ErrorSurface = {
        layer: 'provider',
        code: 'rate_limit',
        retryable: true,
      };

      const view = await render(
        <FailureCard
          surface={surface}
          onAction={handleAction}
          onDismiss={handleDismiss}
        />
      );

      expect(view.container.querySelector('[role="alert"]')).not.toBeNull();
      expect(view.container.textContent).toContain('Rate limit exceeded');
      expect(view.container.textContent).toContain('Retry');

      const buttons = Array.from(view.container.querySelectorAll('button'));
      const retryBtn = buttons.find((b) => b.textContent?.includes('Retry'));
      expect(retryBtn).toBeDefined();
      if (retryBtn) {
        await click(retryBtn);
      }
      expect(handleAction).toHaveBeenCalledWith('retry');

      const dismissBtn = view.container.querySelector('button[aria-label="Dismiss"]');
      expect(dismissBtn).not.toBeNull();
      if (dismissBtn) {
        await click(dismissBtn);
      }
      expect(handleDismiss).toHaveBeenCalled();
      view.unmount();
    });

    it('renders modal variant for crash scenarios', async () => {
      const surface: ErrorSurface = {
        layer: 'runtime',
        code: 'loop_error',
        retryable: false,
      };

      const view = await render(
        <FailureCard surface={surface} variant="modal" />
      );

      expect(view.container.querySelector('.zv-failure-card--modal')).not.toBeNull();
      expect(view.container.textContent).toContain('Repetition loop detected');
      expect(view.container.textContent).toContain('Start new session');
      view.unmount();
    });
  });

  describe('ErrorBoundary Unified Primitives', () => {
    it('catches render errors and renders inline FailureCard fallback', async () => {
      const ThrowingChild = () => {
        throw new Error('Test render crash');
      };

      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const view = await render(
        <ErrorBoundary>
          <ThrowingChild />
        </ErrorBoundary>
      );

      expect(view.container.querySelector('[role="alert"]')).not.toBeNull();
      expect(view.container.textContent).toContain('Test render crash');

      spy.mockRestore();
      view.unmount();
    });

    it('resets error state when reset() is invoked', async () => {
      let shouldThrow = true;
      const FallibleChild = () => {
        if (shouldThrow) {
          throw new Error('Transient error');
        }
        return <div>Recovered cleanly</div>;
      };

      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const view = await render(
        <ErrorBoundary>
          <FallibleChild />
        </ErrorBoundary>
      );

      expect(view.container.textContent).toContain('Transient error');

      shouldThrow = false;
      const retryBtn = Array.from(view.container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Retry')
      );
      expect(retryBtn).toBeDefined();
      if (retryBtn) {
        await click(retryBtn);
      }

      await act(async () => {
        view.root.render(
          <ErrorBoundary>
            <FallibleChild />
          </ErrorBoundary>
        );
      });

      expect(view.container.textContent).toContain('Recovered cleanly');
      spy.mockRestore();
      view.unmount();
    });

    it('OverlayErrorBoundary renders null on crash', async () => {
      const CrashOverlay = () => {
        throw new Error('Overlay window failure');
      };
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const view = await render(
        <OverlayErrorBoundary boundaryName="floating-pill">
          <CrashOverlay />
        </OverlayErrorBoundary>
      );

      expect(view.container.firstElementChild).toBeNull();
      spy.mockRestore();
      view.unmount();
    });

    it('ExtensionErrorBoundary catches extension failure and renders scoped fallback', async () => {
      const CrashExtension = () => {
        throw new Error('Syntax error in custom widget');
      };
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const view = await render(
        <ExtensionErrorBoundary extensionId="community.widget.calendar">
          <CrashExtension />
        </ExtensionErrorBoundary>
      );

      expect(view.container.textContent).toContain('Extension error: community.widget.calendar');
      expect(view.container.textContent).toContain('Syntax error in custom widget');
      spy.mockRestore();
      view.unmount();
    });
  });

  describe('Exhaustive 8x31x10 Recovery Plan Parity Matrix (Legacy Exact)', () => {
    const SWITCH_LAYERS = new Set<ErrorSurfaceLayer>(['auth', 'billing', 'endpoint', 'provider']);
    const LEGACY_CODE_OVERRIDES: Partial<Record<ErrorCodeKey, Partial<ErrorRecoveryPlan>>> = {
      SESSION_NOT_OWNED: { retry: false, startNewSession: true },
      content_policy_blocked: { editMessage: true, retry: false },
      context_overflow: { compress: true, retry: false, startNewSession: true },
      disk_full: { openZavorthFolder: true, retry: true },
      loop_error: { startNewSession: true },
      model_not_found: { chooseModel: true, retry: false },
      payload_too_large: { compress: true, retry: false, startNewSession: true },
    };

    it('matches legacy 10 recovery flags for all 8 layers x 31 codes x retryable states', () => {
      for (const layer of ERROR_SURFACE_LAYERS) {
        for (const code of ERROR_CODE_KEYS) {
          for (const retryable of [true, false]) {
            const surface: ErrorSurface = { layer, code, retryable };
            const plan = errorRecoveryPlan(surface);
            const expectedBase: ErrorRecoveryPlan = {
              retry: retryable,
              chooseModel: false,
              compress: false,
              startNewSession: false,
              editMessage: false,
              openZavorthFolder: false,
              updateApiKey: false,
              signInAgain: false,
              signInFreeTier: code.startsWith('free_tier_'),
              switchProvider: SWITCH_LAYERS.has(layer),
            };
            const expected = { ...expectedBase, ...LEGACY_CODE_OVERRIDES[code] };
            expect(plan, `Mismatch for ${layer}/${code}/retryable=${retryable}`).toEqual(expected);
          }
        }
      }
    });

    it('preserves retry=true for loop_error and free_tier_* when classifier marks retryable=true', () => {
      const loopPlan = errorRecoveryPlan({ layer: 'runtime', code: 'loop_error', retryable: true });
      expect(loopPlan.retry).toBe(true);
      expect(loopPlan.startNewSession).toBe(true);

      const freePlan = errorRecoveryPlan({ layer: 'billing', code: 'free_tier_rate_limited', retryable: true });
      expect(freePlan.retry).toBe(true);
      expect(freePlan.signInFreeTier).toBe(true);
      expect(freePlan.switchProvider).toBe(true);
    });
  });
});
