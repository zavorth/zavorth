/**
 * Central surface-locale binding.
 *
 * Single entry point every ingress surface (CLI bridges, chat channels, and
 * future adapters) uses to resolve the effective user locale before command
 * handling:
 *
 *   explicit override > active session locale > stored user preference >
 *   detected message language (script-first, AI-cached fallback) > system/env.
 *
 * The resolved locale is recorded as the ephemeral session override so the rest
 * of the conversation stays localized, and callers thread it into command
 * execution contexts so deterministic renderers localize without depending on
 * a process-global locale (multi-user safe).
 */
import { getI18nService } from '../../i18n/ZavorthI18nService.js';
import { detectMessageLocale, type MessageLocaleOptions } from './messageLocaleDetector.js';
import { getSessionLocale, setSessionLocale } from './session-locale.js';
import { ZavorthUserLocalePreferenceService } from './ZavorthUserLocalePreferenceService.js';
import { ZavorthLlmTranslationBridge } from './ZavorthLlmTranslationBridge.js';
import { logger } from '../../logger.js';

export interface SurfaceLocaleResolutionInput {
  readonly userId?: string | null;
  readonly text?: string | null;
  readonly surface?: string | null;
  readonly explicitLocale?: string | null;
}

type PreferenceServiceLike = Pick<
  ZavorthUserLocalePreferenceService,
  'getStoredLocale' | 'resolveUserLocale'
>;

export interface SurfaceLocaleRuntimeDeps {
  /** Injectable for tests; defaults to the canonical preference service. */
  readonly preferenceService?: PreferenceServiceLike;
  /** Injectable for tests; defaults to `detectMessageLocale`. */
  readonly detect?: (text: string, options?: MessageLocaleOptions) => Promise<string | null>;
}

let sharedPreferenceService: PreferenceServiceLike | null = null;

function getPreferenceService(): PreferenceServiceLike {
  if (!sharedPreferenceService) {
    sharedPreferenceService = new ZavorthUserLocalePreferenceService();
  }
  return sharedPreferenceService;
}

let detectionBridge: ZavorthLlmTranslationBridge | null = null;
let detectionBridgeUnavailable = false;

function getDetectionBridge(): ZavorthLlmTranslationBridge | null {
  // Hermetic tests: deterministic script detection only, no governed-runtime calls.
  if (process.env.NODE_ENV === 'test') {
    return null;
  }
  if (detectionBridge || detectionBridgeUnavailable) {
    return detectionBridge;
  }
  try {
    detectionBridge = new ZavorthLlmTranslationBridge();
  } catch {
    detectionBridgeUnavailable = true;
    return null;
  }
  return detectionBridge;
}

function normalizeSurfaceLocale(locale: string): string | null {
  const trimmed = String(locale || '').trim();
  if (!trimmed) {
    return null;
  }
  const localization = getI18nService().getLocalizationService();
  return localization.normalizeLocaleTag(trimmed) ?? trimmed.toLowerCase();
}

/**
 * Resolve the effective locale for an inbound surface message. Always resolves
 * safely: detection and preference failures degrade to the next ladder step and
 * never throw into the ingress path.
 */
export async function resolveSurfaceLocale(
  input: SurfaceLocaleResolutionInput,
  deps: SurfaceLocaleRuntimeDeps = {},
): Promise<string | null> {
  const sessionKey = String(input.userId || '').trim();

  const explicit = input.explicitLocale ? normalizeSurfaceLocale(input.explicitLocale) : null;
  if (explicit) {
    if (sessionKey) {
      setSessionLocale(explicit, sessionKey);
    }
    return explicit;
  }

  if (sessionKey) {
    const session = getSessionLocale(sessionKey);
    const normalizedSession = session ? normalizeSurfaceLocale(session) : null;
    if (normalizedSession) {
      return normalizedSession;
    }
  }

  if (sessionKey) {
    try {
      const stored = await (deps.preferenceService ?? getPreferenceService()).getStoredLocale(sessionKey);
      const normalizedStored = stored ? normalizeSurfaceLocale(stored) : null;
      if (normalizedStored) {
        setSessionLocale(normalizedStored, sessionKey);
        return normalizedStored;
      }
    } catch (error) { logger.debug('Preference storage is best-effort; fall through to detection.', error); }
  }

  const text = String(input.text || '').trim();
  if (text) {
    try {
      const detect = deps.detect ?? detectMessageLocale;
      const bridge = getDetectionBridge();
      const detected = await detect(text, bridge ? { bridge } : {});
      const normalizedDetected = detected ? normalizeSurfaceLocale(detected) : null;
      if (normalizedDetected) {
        if (sessionKey) {
          setSessionLocale(normalizedDetected, sessionKey);
        }
        return normalizedDetected;
      }
    } catch (error) { logger.debug('Detection is best-effort; fall through to system/env resolution.', error); }
  }

  if (sessionKey) {
    try {
      const resolved = await (deps.preferenceService ?? getPreferenceService()).resolveUserLocale(
        sessionKey,
        null,
      );
      return resolved ? normalizeSurfaceLocale(resolved) : null;
    } catch (error) { logger.debug('System/env resolution is best-effort; null lets callers keep defaults.', error); }
  }

  return null;
}
