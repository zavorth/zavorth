import { z } from 'zod';
import { assertPublicHttpTargetAllowed } from '../../security/EgressGuard.js';

export const LinkInspectRequestSchema = z.object({
  url: z.string().url(),
  timeoutMs: z.number().int().min(500).max(15_000).optional(),
});

export interface CapturedHttpSummary {
  readonly url: string;
  readonly finalUrl: string;
  readonly statusCode: number;
  readonly contentType: string;
  readonly latencyMs: number;
  readonly capturedAt: string;
}

export interface LinkUnderstandingResult {
  readonly ok: boolean;
  readonly url: string;
  readonly title: string;
  readonly description: string;
  readonly siteName: string | null;
  readonly mediaType: 'article' | 'image' | 'video' | 'audio' | 'json' | 'unknown';
  readonly capture: CapturedHttpSummary;
  readonly error: string | null;
}

export type FetchLike = (
  input: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<{
  ok: boolean;
  status: number;
  url?: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

function extractTagContent(html: string, tagName: string): string {
  const lower = html.toLowerCase();
  const openIdx = lower.indexOf(`<${tagName}`);
  if (openIdx < 0) return '';
  const startContent = lower.indexOf('>', openIdx);
  if (startContent < 0) return '';
  const closeIdx = lower.indexOf(`</${tagName}>`, startContent + 1);
  if (closeIdx < 0) return '';
  return html.slice(startContent + 1, closeIdx).replace(/\s+/g, ' ').trim();
}

function extractMetaAttribute(html: string, targetName: string): string {
  const lower = html.toLowerCase();
  let cursor = 0;
  while (cursor < lower.length) {
    const idx = lower.indexOf('<meta', cursor);
    if (idx < 0) break;
    const end = lower.indexOf('>', idx);
    if (end < 0) break;
    const snippet = html.slice(idx, end + 1);
    const snippetLower = snippet.toLowerCase();
    if (
      snippetLower.includes(`name="${targetName}"`) ||
      snippetLower.includes(`name='${targetName}'`) ||
      snippetLower.includes(`property="${targetName}"`) ||
      snippetLower.includes(`property='${targetName}'`)
    ) {
      const contentIdx = snippetLower.indexOf('content=');
      if (contentIdx >= 0) {
        const quote = snippet[contentIdx + 8];
        if (quote === '"' || quote === "'") {
          const closeQuote = snippet.indexOf(quote, contentIdx + 9);
          if (closeQuote > contentIdx + 9) {
            return snippet.slice(contentIdx + 9, closeQuote).trim();
          }
        }
      }
    }
    cursor = end + 1;
  }
  return '';
}

function classifyMediaType(contentType: string): LinkUnderstandingResult['mediaType'] {
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html')) return 'article';
  if (ct.includes('application/json')) return 'json';
  if (ct.startsWith('image/')) return 'image';
  if (ct.startsWith('video/')) return 'video';
  if (ct.startsWith('audio/')) return 'audio';
  return 'unknown';
}

/**
 * Unified Link Understanding & Supervised Proxy Capture service.
 * Enforces SSRF egress guards before any outbound fetch and records
 * structured HTTP capture summaries for observability.
 */
export class LinkUnderstandingService {
  private readonly fetchImpl: FetchLike;
  private readonly recentCaptures: CapturedHttpSummary[] = [];

  constructor(options?: { fetchImpl?: FetchLike }) {
    this.fetchImpl = options?.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
  }

  public listRecentCaptures(): readonly CapturedHttpSummary[] {
    return [...this.recentCaptures];
  }

  public async inspect(rawInput: unknown): Promise<LinkUnderstandingResult> {
    const parsed = LinkInspectRequestSchema.parse(rawInput);
    const startedAt = Date.now();
    await assertPublicHttpTargetAllowed(parsed.url);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), parsed.timeoutMs ?? 6000);

    try {
      const response = await this.fetchImpl(parsed.url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Zavorth-LinkUnderstanding/1.0' },
      });
      const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
      const mediaType = classifyMediaType(contentType);
      const body = mediaType === 'article' ? (await response.text()).slice(0, 64_000) : '';
      const capture: CapturedHttpSummary = {
        url: parsed.url,
        finalUrl: response.url || parsed.url,
        statusCode: response.status,
        contentType,
        latencyMs: Date.now() - startedAt,
        capturedAt: new Date().toISOString(),
      };
      this.recentCaptures.unshift(capture);
      if (this.recentCaptures.length > 50) this.recentCaptures.length = 50;

      const title =
        extractMetaAttribute(body, 'og:title') ||
        extractTagContent(body, 'title') ||
        new URL(parsed.url).hostname;
      const description =
        extractMetaAttribute(body, 'og:description') ||
        extractMetaAttribute(body, 'description') ||
        '';
      const siteName = extractMetaAttribute(body, 'og:site_name') || new URL(parsed.url).hostname;

      return {
        ok: response.ok,
        url: parsed.url,
        title,
        description,
        siteName,
        mediaType,
        capture,
        error: response.ok ? null : `HTTP ${response.status}`,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const capture: CapturedHttpSummary = {
        url: parsed.url,
        finalUrl: parsed.url,
        statusCode: 0,
        contentType: 'error',
        latencyMs: Date.now() - startedAt,
        capturedAt: new Date().toISOString(),
      };
      return {
        ok: false,
        url: parsed.url,
        title: new URL(parsed.url).hostname,
        description: '',
        siteName: null,
        mediaType: 'unknown',
        capture,
        error: message,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
