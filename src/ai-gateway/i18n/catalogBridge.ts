/**
 * Server-side adapter between the next-intl request configuration and the
 * unified localization system (src/services/localization).
 *
 * Resolution order per request locale:
 * 1. Fast path — the curated canonical gateway messages
 *    (src/i18n/catalogs/gateway/messages/<locale>.json,
 *    moved under the canonical catalog) served as-is.
 * 2. Machine-local materialized caches (~/.zavorth/locales/gateway-messages/)
 *    from earlier on-demand resolutions — never written into the repository.
 * 3. Webpack-bundled catalog import as a fallback when the source tree is
 *    not reachable from process.cwd().
 * 4. Slow path — the unified localization service resolves the locale's
 *    message tree (AI-translating once and persisting it for locales without
 *    a seeded catalog); the result is materialized into the machine-local
 *    cache for subsequent fast-path hits.
 *
 * The localization-system import stays dynamic so Next bundles only this thin
 * file into the server graph until a cache miss actually occurs.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { logger } from "@/shared/utils/logger";
import type { Locale } from "./config";

type GatewayMessages = Record<string, unknown>;

export interface GatewayMessageSourceOptions {
  /** Directory holding the curated canonical gateway messages. */
  messagesDir?: string;
  /** Machine-local cache dir for materialized on-demand catalogs. Defaults to ~/.zavorth/locales/gateway-messages. */
  cacheDir?: string;
  /** Overridable localization-system resolver (injectable for tests). */
  resolveLocalizedMessages?: (locale: string) => Promise<GatewayMessages | null>;
}

const DEFAULT_MESSAGES_DIR = [
  path.resolve(process.cwd(), "src/i18n/catalogs/gateway/messages"),
  path.resolve(process.cwd(), "../../src/i18n/catalogs/gateway/messages"),
  path.resolve(process.cwd(), "catalogs/gateway/messages"),
].find((dir) => fs.existsSync(dir)) || path.resolve(process.cwd(), "src/i18n/catalogs/gateway/messages");

const DEFAULT_CACHE_DIR = path.join(os.homedir(), ".zavorth", "locales", "gateway-messages");

function isMessagesObject(value: unknown): value is GatewayMessages {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readJsonCatalog(dir: string, locale: Locale): GatewayMessages | null {
  try {
    const filePath = path.join(dir, `${locale}.json`);
    if (!fs.existsSync(filePath)) return null;
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return isMessagesObject(parsed) ? parsed : null;
  } catch (error: unknown) {
    logger.warn("[catalogBridge] failed to read gateway messages", { dir, locale, error });
    return null;
  }
}

async function readBundledMessages(locale: Locale): Promise<GatewayMessages | null> {
  try {
    const module = await import(
      `../../i18n/catalogs/gateway/messages/${locale}.json`
    );
    return isMessagesObject(module.default) ? module.default : null;
  } catch {
    return null;
  }
}

function materializeMessages(cacheDir: string, locale: Locale, messages: GatewayMessages): void {
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(
      path.join(cacheDir, `${locale}.json`),
      JSON.stringify(messages, null, 2),
      "utf8",
    );
  } catch (error: unknown) {
    logger.warn("[catalogBridge] failed to materialize gateway messages", { locale, error });
  }
}

async function resolveThroughLocalizationSystem(locale: Locale): Promise<GatewayMessages | null> {
  const { resolveGatewayMessages } = await import("../../i18n/localization/gatewaySupport.js");
  const section = await resolveGatewayMessages(locale);
  return (section as unknown as GatewayMessages) ?? null;
}

export async function loadGatewayMessages(
  locale: Locale,
  options: GatewayMessageSourceOptions = {},
): Promise<GatewayMessages> {
  const messagesDir = options.messagesDir ?? DEFAULT_MESSAGES_DIR;
  const cacheDir = options.cacheDir ?? DEFAULT_CACHE_DIR;

  const curated = readJsonCatalog(messagesDir, locale);
  if (curated) return curated;

  const cached = readJsonCatalog(cacheDir, locale);
  if (cached) return cached;

  const bundled = await readBundledMessages(locale);
  if (bundled) return bundled;

  const resolve = options.resolveLocalizedMessages ?? resolveThroughLocalizationSystem;
  const localized = await resolve(locale);
  if (!localized) {
    throw new Error(`No message catalog available for gateway locale "${locale}"`);
  }

  materializeMessages(cacheDir, locale, localized);
  return localized;
}
