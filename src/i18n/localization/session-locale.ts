/**
 * Session-scoped locale overrides.
 *
 * A session locale is the highest ambient override in the user-facing
 * resolution ladders: it wins over request cookies, environment detection,
 * and stored preferences for the duration of the session, and it never
 * touches the persisted user preference store (~/.zavorth/locales/
 * user-locales.json) or any saved configuration.
 *
 * Semantics:
 * - Ephemeral and per-session: entries disappear with the session (web: the
 *   tab session via sessionStorage; Node: the process) or after the
 *   inactivity window.
 * - Keyed by a session id (default "default"), so concurrent sessions never
 *   bleed into each other — switching the language in one session cannot
 *   affect other users or the global configuration.
 * - Expiry is sliding: every read refreshes the deadline, so active sessions
 *   survive and idle ones are cleaned up lazily on read or by the explicit
 *   prune sweep. The store holds no timers.
 */

import { resolveLocaleTag } from './localeContracts.js';
import { logger } from '../../logger.js';

export const DEFAULT_SESSION_LOCALE_ID = 'default';
export const DEFAULT_SESSION_LOCALE_TTL_MS = 30 * 60 * 1000;

/** Storage contract for session locale overrides. */
export interface SessionLocaleStore {
  get(sessionId: string): string | null;
  set(sessionId: string, locale: string): void;
  clear(sessionId: string): void;
  /** Remove expired entries; returns the number pruned. */
  pruneExpired(): number;
  activeSessionIds(): readonly string[];
}

export interface SessionLocaleStoreOptions {
  /** Inactivity window in ms; null disables expiry (session-lifetime only). */
  readonly ttlMs?: number | null;
  /** Clock injection for deterministic tests. */
  readonly now?: () => number;
}

interface SessionEnvelope {
  readonly locale: string;
  expiresAt: number | null;
}

function envelopeExpires(envelope: SessionEnvelope, now: number): boolean {
  return envelope.expiresAt !== null && envelope.expiresAt <= now;
}

/** Process-local store for Node surfaces (CLI, gateway, agent shell). */
export class InMemorySessionLocaleStore implements SessionLocaleStore {
  private readonly entries: Map<string, SessionEnvelope>;
  private readonly ttlMs: number | null;
  private readonly now: () => number;

  public constructor(options: SessionLocaleStoreOptions = {}) {
    this.entries = new Map();
    this.ttlMs = options.ttlMs === undefined ? DEFAULT_SESSION_LOCALE_TTL_MS : options.ttlMs;
    this.now = options.now ?? (() => Date.now());
  }

  public get(sessionId: string): string | null {
    const envelope = this.entries.get(sessionId);
    if (!envelope) return null;
    const now = this.now();
    if (envelopeExpires(envelope, now)) {
      this.entries.delete(sessionId);
      return null;
    }
    // Sliding expiry: reading keeps an active session alive.
    envelope.expiresAt = this.ttlMs === null ? null : now + this.ttlMs;
    return envelope.locale;
  }

  public set(sessionId: string, locale: string): void {
    const trimmed = locale.trim();
    if (!trimmed) return;
    const now = this.now();
    this.entries.set(sessionId, {
      locale: trimmed,
      expiresAt: this.ttlMs === null ? null : now + this.ttlMs,
    });
  }

  public clear(sessionId: string): void {
    this.entries.delete(sessionId);
  }

  public pruneExpired(): number {
    const now = this.now();
    let pruned = 0;
    for (const [sessionId, envelope] of this.entries) {
      if (envelopeExpires(envelope, now)) {
        this.entries.delete(sessionId);
        pruned += 1;
      }
    }
    return pruned;
  }

  public activeSessionIds(): readonly string[] {
    const now = this.now();
    return [...this.entries]
      .filter(([, envelope]) => !envelopeExpires(envelope, now))
      .map(([sessionId]) => sessionId)
      .sort();
  }
}

/** Tab-session store for web surfaces (sessionStorage-backed). */
export class WebSessionLocaleStore implements SessionLocaleStore {
  private readonly ttlMs: number | null;
  private readonly now: () => number;

  public constructor(options: SessionLocaleStoreOptions = {}) {
    this.ttlMs = options.ttlMs === undefined ? DEFAULT_SESSION_LOCALE_TTL_MS : options.ttlMs;
    this.now = options.now ?? (() => Date.now());
  }

  private keyOf(sessionId: string): string {
    return `zavorth.session.locale.${sessionId}`;
  }

  private readEnvelope(sessionId: string): SessionEnvelope | null {
    try {
      const raw = globalThis.sessionStorage?.getItem(this.keyOf(sessionId));
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const record = parsed as Record<string, unknown>;
      if (typeof record.locale !== 'string' || !record.locale.trim()) return null;
      return {
        locale: record.locale,
        expiresAt: typeof record.expiresAt === 'number' ? record.expiresAt : null,
      };
    } catch {
      return null;
    }
  }

  public get(sessionId: string): string | null {
    const envelope = this.readEnvelope(sessionId);
    if (!envelope) return null;
    const now = this.now();
    if (envelopeExpires(envelope, now)) {
      try {
        globalThis.sessionStorage?.removeItem(this.keyOf(sessionId));
      } catch (error) { logger.debug('Storage unavailable: the entry simply reads as absent.', error); }
      return null;
    }
    envelope.expiresAt = this.ttlMs === null ? null : now + this.ttlMs;
    try {
      globalThis.sessionStorage?.setItem(this.keyOf(sessionId), JSON.stringify(envelope));
    } catch (error) { logger.debug('Quota or privacy mode: the session keeps working in-memory elsewhere.', error); }
    return envelope.locale;
  }

  public set(sessionId: string, locale: string): void {
    const trimmed = locale.trim();
    if (!trimmed) return;
    const now = this.now();
    const envelope: SessionEnvelope = {
      locale: trimmed,
      expiresAt: this.ttlMs === null ? null : now + this.ttlMs,
    };
    try {
      globalThis.sessionStorage?.setItem(this.keyOf(sessionId), JSON.stringify(envelope));
    } catch (error) { logger.debug('Quota or privacy mode: ignore, the override is simply not remembered.', error); }
  }

  public clear(sessionId: string): void {
    try {
      globalThis.sessionStorage?.removeItem(this.keyOf(sessionId));
    } catch (error) { logger.debug('Storage unavailable: nothing to clear.', error); }
  }

  public pruneExpired(): number {
    // sessionStorage owns its own lifecycle; expired entries drop on read.
    return 0;
  }

  public activeSessionIds(): readonly string[] {
    const ids: string[] = [];
    const prefix = 'zavorth.session.locale.';
    try {
      const storage = globalThis.sessionStorage;
      if (!storage) return ids;
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key && key.startsWith(prefix)) {
          const sessionId = key.slice(prefix.length);
          if (this.readEnvelope(sessionId)) ids.push(sessionId);
        }
      }
    } catch (error) { logger.debug('Storage unavailable.', error); }
    return ids.sort();
  }
}

/** Pick the environment-appropriate store: sessionStorage when present, process-local otherwise. */
export function createSessionLocaleStore(options: SessionLocaleStoreOptions = {}): SessionLocaleStore {
  if (typeof globalThis.sessionStorage !== 'undefined') {
    return new WebSessionLocaleStore(options);
  }
  return new InMemorySessionLocaleStore(options);
}

let defaultStore: SessionLocaleStore | null = null;

/** Replace the process-wide default store (mainly for tests and explicit wiring). */
export function configureSessionLocaleStore(store: SessionLocaleStore): void {
  defaultStore = store;
}

function getDefaultStore(): SessionLocaleStore {
  if (!defaultStore) {
    defaultStore = createSessionLocaleStore();
  }
  return defaultStore;
}

/** Read the session override for a session; null when unset or expired. */
export function getSessionLocale(sessionId: string = DEFAULT_SESSION_LOCALE_ID): string | null {
  return getDefaultStore().get(sessionId);
}

/** Set the session override for a session (empty input is ignored). */
export function setSessionLocale(
  locale: string,
  sessionId: string = DEFAULT_SESSION_LOCALE_ID,
): void {
  getDefaultStore().set(sessionId, locale);
}

/** Clear the session override for a session (logout / explicit reset). */
export function clearSessionLocale(sessionId: string = DEFAULT_SESSION_LOCALE_ID): void {
  getDefaultStore().clear(sessionId);
}

/** Explicit maintenance sweep over the default store; returns the number pruned. */
export function pruneExpiredSessionLocales(): number {
  return getDefaultStore().pruneExpired();
}

/** Detect shell locale tag from session override, falling back to English. */
export function detectShellLocaleTag(): string {
  const sessionOverride = getSessionLocale(DEFAULT_SESSION_LOCALE_ID);
  if (sessionOverride) return sessionOverride;
  return 'en';
}

/** Set shell session locale tag after validating through the registry. */
export function setShellSessionLocale(localeTag: string): void {
  const normalized = resolveLocaleTag(localeTag);
  if (normalized) {
    setSessionLocale(normalized, DEFAULT_SESSION_LOCALE_ID);
  }
}

/** Clear shell session locale tag. */
export function clearShellSessionLocale(): void {
  clearSessionLocale(DEFAULT_SESSION_LOCALE_ID);
}
