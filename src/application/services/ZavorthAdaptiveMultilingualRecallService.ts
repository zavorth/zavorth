import type {
  ZavorthAdaptiveMultilingualRecallInput,
  ZavorthAdaptiveMultilingualRecallResult,
} from '../../contracts/native/ZavorthAdaptiveLearningOsContract.js';
import type { ZavorthMemoryLearningLoopService } from '../../domain/memory/application/ZavorthMemoryLearningLoopService.js';
import { collapseWhitespace } from '../../i18n/caseInsensitiveReplace.js';

type AdaptiveRecallRuntime = {
  now?: () => Date;
  memoryLearningLoop: Pick<ZavorthMemoryLearningLoopService, 'search'>;
};

const QUERY_ALIASES: Array<{ canonical: string; aliases: RegExp[] }> = [
  {
    canonical: 'direct',
    aliases: [/\bdirect(?:ly)?\b/i, /\bstraightforward\b/i, /\bdirect[ao]s?\b/i, /\bdirekt\w*\b/i],
  },
  {
    canonical: 'evidence',
    aliases: [/\bevidence\b/i, /\bproof\b/i, /\bevidencias?\b/i, /\bbeweis\w*\b/i],
  },
  {
    canonical: 'concise',
    aliases: [/\bconcise\b/i, /\bbrief\b/i, /\bshort\b/i, /\bconcis[ao]s?\b/i, /\bkurz\w*\b/i],
  },
  {
    canonical: 'response style',
    aliases: [/\banswers?\b/i, /\breplies?\b/i, /\brespuestas?\b/i, /\brespostas?\b/i, /\bantwort\w*\b/i],
  },
  {
    canonical: 'github pull request changed files test gaps',
    aliases: [/\bgithub\b/i, /\bpull\s+request\b/i, /\bpr\b/i, /\bchanged\s+files?\b/i],
  },
];

export class ZavorthAdaptiveMultilingualRecallService {
  private readonly now: () => Date;
  private readonly memoryLoop: Pick<ZavorthMemoryLearningLoopService, 'search'>;

  public constructor(runtime: AdaptiveRecallRuntime) {
    this.now = runtime.now || (() => new Date());
    this.memoryLoop = runtime.memoryLearningLoop;
  }

  public async search(input: ZavorthAdaptiveMultilingualRecallInput): Promise<ZavorthAdaptiveMultilingualRecallResult> {
    const query = this.clean(input.query);
    const queriesTried = this.expandQueries(query);
    const entries = new Map<string, ZavorthAdaptiveMultilingualRecallResult['entries'][number]>();
    for (const candidate of queriesTried) {
      const result = await this.memoryLoop.search({
        query: candidate,
        userId: input.userId || null,
        sessionId: input.sessionId || null,
        workspace: input.workspace || null,
        layers: input.layers,
        limit: input.limit,
      });
      for (const entry of result.entries) {
        if (!entries.has(entry.id)) {
          entries.set(entry.id, entry);
        }
      }
      if (entries.size >= Math.max(1, Math.min(input.limit || 8, 24))) break;
    }

    const rankedEntries = Array.from(entries.values())
      .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
      .slice(0, Math.max(1, Math.min(input.limit || 8, 24)));

    return {
      generatedAt: this.now().toISOString(),
      query,
      queriesTried,
      total: rankedEntries.length,
      entries: rankedEntries,
      safety: {
        localOnly: true,
        topKOnly: true,
        untrustedOnRecall: true,
        noExternalTranslationPerformed: true,
      },
    };
  }

  private expandQueries(query: string): string[] {
    const normalized = this.normalize(query);
    const expansions = new Set<string>();
    if (query) expansions.add(query);
    const canonicalTerms = new Set<string>();
    for (const group of QUERY_ALIASES) {
      if (group.aliases.some((pattern) => pattern.test(query) || pattern.test(normalized))) {
        for (const term of group.canonical.split(/\s+/)) {
          canonicalTerms.add(term);
        }
      }
    }
    if (canonicalTerms.size > 0) {
      if (!canonicalTerms.has('response')) canonicalTerms.add('response');
      if (!canonicalTerms.has('style')) canonicalTerms.add('style');
      if (!canonicalTerms.has('concise')) canonicalTerms.add('concise');
      const ordered = [
        'direct',
        'evidence',
        'concise',
        'response',
        'style',
        'github',
        'pull',
        'request',
        'changed',
        'files',
        'test',
        'gaps',
      ].filter((term) => canonicalTerms.has(term));
      expansions.add(ordered.join(' '));
    }
    return Array.from(expansions).filter(Boolean);
  }

  private normalize(value: unknown): string {
    return collapseWhitespace(String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[_-]+/g, ' ')
      .replace(/[^\p{L}\p{N}\s]+/gu, ' '))
      .trim()
      .toLowerCase();
  }

  private clean(value: unknown, maxChars = 600): string {
    return collapseWhitespace(String(value ?? ''))
      .trim()
      .slice(0, maxChars);
  }
}
