import fs from 'fs';
import path from 'path';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';

export interface ExaSearchResult {
  id: string;
  url: string;
  title: string;
  score: number;
  published_date: string | null;
  author: string | null;
  image: string | null;
  favicon: string | null;
  text: string;
  highlights: string[];
}

export interface ExaSearchOptions {
  query: string;
  num_results?: number;
  type?: 'neural' | 'keyword' | 'auto';
  category?: 'company' | 'research paper' | 'news' | 'linkedin profile' | 'github' | 'tweet' | 'movie' | 'song' | 'personal site' | 'pdf';
  use_autoprompt?: boolean;
  start_crawl_date?: string;
  end_crawl_date?: string;
  include_domains?: string[];
  exclude_domains?: string[];
  include_text?: boolean;
  text_max_characters?: number;
}

export class SearchExaService {
  private readonly baseUrl = 'https://api.exa.ai';
  private readonly cacheDir: string;

  constructor(options?: { cacheDir?: string }) {
    this.cacheDir = options?.cacheDir || path.join(process.cwd(), 'data', 'runtime', 'exa-cache');
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  public async search(options: ExaSearchOptions): Promise<string> {
    const apiKey = toolKeys.exa();
    if (!apiKey) return 'Error: EXA_API_KEY not configured. Get at https://exa.ai';

    if (!options.query) return 'Error: query is required.';

    try {
      const { execFileSync } = await import('child_process');
      const payload: Record<string, unknown> = {
        query: options.query,
        numResults: options.num_results || 10,
        type: options.type || 'auto',
        useAutoprompt: options.use_autoprompt !== false,
      };

      if (options.category) payload.category = options.category;
      if (options.start_crawl_date) payload.startCrawlDate = options.start_crawl_date;
      if (options.end_crawl_date) payload.endCrawlDate = options.end_crawl_date;
      if (options.include_domains) payload.includeDomains = options.include_domains;
      if (options.exclude_domains) payload.excludeDomains = options.exclude_domains;
      if (options.include_text) {
        payload.contents = {
          text: { maxCharacters: options.text_max_characters || 2000 },
        };
      }

      const tmpFile = path.join(this.cacheDir, `search_${Date.now()}.json`);
      fs.writeFileSync(tmpFile, JSON.stringify(payload));

      const result = execFileSync('curl', [
        '-s', '-X', 'POST',
        '-H', `x-api-key: ${apiKey}`,
        '-H', 'Content-Type: application/json',
        '-d', `@${tmpFile}`,
        `${this.baseUrl}/search`,
      ], { timeout: 30000, maxBuffer: 20 * 1024 * 1024 }).toString();

      try { fs.unlinkSync(tmpFile); } catch (error: unknown) {/* ignore */ logger.warn('[Search Exa] file cleanup failed', error); }

      const parsed = JSON.parse(result);
      if (parsed.error) return `Exa error: ${parsed.error.message || JSON.stringify(parsed.error)}`;

      const results: ExaSearchResult[] = (parsed.results || []).map((r: Record<string, unknown>) => ({
        id: String(r.id || ''),
        url: String(r.url || ''),
        title: String(r.title || ''),
        score: Number(r.score || 0),
        published_date: typeof r.publishedDate === 'string' ? r.publishedDate : null,
        author: typeof r.author === 'string' ? r.author : null,
        image: typeof r.image === 'string' ? r.image : null,
        favicon: typeof r.favicon === 'string' ? r.favicon : null,
        text: typeof r.text === 'string' ? r.text.slice(0, 500) : '',
        highlights: Array.isArray(r.highlights) ? r.highlights.map(String) : [],
      }));

      if (results.length === 0) return `No results para "${options.query}".`;

      const lines: string[] = [
        `Exa Search: "${options.query}" (${results.length} results, tipo: ${options.type || 'auto'})`,
        '',
      ];

      for (const r of results) {
        lines.push(`[${(r.score * 100).toFixed(0)}%] ${r.title}`);
        lines.push(`  ${r.url}`);
        if (r.published_date) lines.push(`  Data: ${r.published_date}`);
        if (r.text) lines.push(`  ${r.text.slice(0, 200)}...`);
        if (r.highlights.length > 0) {
          lines.push(`  Destaque: ${r.highlights[0].slice(0, 150)}`);
        }
        lines.push('');
      }

      return lines.join('\n');
    } catch (error: unknown) {logger.warn('[Search Exa] operation failed', error); return ''; }
  }

  public async findSimilar(url: string, options?: { num_results?: number }): Promise<string> {
    const apiKey = toolKeys.exa();
    if (!apiKey) return 'Error: EXA_API_KEY not configured.';

    try {
      const { execFileSync } = await import('child_process');
      const payload = JSON.stringify({
        url,
        numResults: options?.num_results || 5,
      });

      const tmpFile = path.join(this.cacheDir, `similar_${Date.now()}.json`);
      fs.writeFileSync(tmpFile, payload);

      const result = execFileSync('curl', [
        '-s', '-X', 'POST',
        '-H', `x-api-key: ${apiKey}`,
        '-H', 'Content-Type: application/json',
        '-d', `@${tmpFile}`,
        `${this.baseUrl}/findSimilar`,
      ], { timeout: 30000 }).toString();

      try { fs.unlinkSync(tmpFile); } catch (error: unknown) {/* ignore */ logger.warn('[Search Exa] file cleanup failed', error); }

      const parsed = JSON.parse(result);
      if (parsed.error) return `Exa error: ${parsed.error.message}`;

      const results = parsed.results || [];
      const lines: string[] = [`Paginas similares a ${url} (${results.length}):`];
      for (const r of results) {
        lines.push(`  - ${r.title}: ${r.url}`);
      }
      return lines.join('\n');
    } catch (error: unknown) {logger.warn('[Search Exa] JSON parse failed', error); return ''; }
  }

  public async getContents(urls: string[], options?: { max_characters?: number }): Promise<string> {
    const apiKey = toolKeys.exa();
    if (!apiKey) return 'Error: EXA_API_KEY not configured.';

    try {
      const { execFileSync } = await import('child_process');
      const payload = JSON.stringify({
        ids: urls,
        contents: {
          text: { maxCharacters: options?.max_characters || 2000 },
        },
      });

      const tmpFile = path.join(this.cacheDir, `contents_${Date.now()}.json`);
      fs.writeFileSync(tmpFile, payload);

      const result = execFileSync('curl', [
        '-s', '-X', 'POST',
        '-H', `x-api-key: ${apiKey}`,
        '-H', 'Content-Type: application/json',
        '-d', `@${tmpFile}`,
        `${this.baseUrl}/contents`,
      ], { timeout: 30000 }).toString();

      try { fs.unlinkSync(tmpFile); } catch (error: unknown) {/* ignore */ logger.warn('[Search Exa] file cleanup failed', error); }

      const parsed = JSON.parse(result);
      const results = parsed.results || [];
      const lines: string[] = [`Conteudos (${results.length}):`];
      for (const r of results) {
        lines.push(`\n--- ${r.title || r.url} ---`);
        lines.push((r.text || '').slice(0, 500));
      }
      return lines.join('\n');
    } catch (error: unknown) {logger.warn('[Search Exa] JSON parse failed', error); return ''; }
  }
}
