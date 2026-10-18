import type { DeclarativeCapabilityManifest } from '../../../src/domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';

/**
 * Deterministic synthetic capability generator for the P6 federation
 * benchmarks. Zero randomness: every manifest is a pure function of its
 * index, so the 10k corpus, the golden set and every measured latency are
 * reproducible run after run.
 */

const DOMAIN_VOCABULARY: ReadonlyArray<{ readonly domain: string; readonly phrases: readonly string[] }> = [
  {
    domain: 'invoice',
    phrases: [
      'reconciles quarterly invoice statements',
      'audits payable invoice ledgers',
      'matches invoice line items',
      'files invoice reconciliation reports',
    ],
  },
  {
    domain: 'kube',
    phrases: [
      'deploys kube cluster workloads',
      'rolls back kube deployment revisions',
      'scales kube pods under load',
      'inspects kube deployment logs',
    ],
  },
  {
    domain: 'websearch',
    phrases: [
      'searches the web for current facts',
      'summarizes web search results',
      'fetches web pages for citations',
      'verifies claims with web search',
    ],
  },
  {
    domain: 'sql',
    phrases: [
      'runs parameterized sql queries',
      'optimizes slow sql query plans',
      'exports sql query results',
      'migrates sql query schemas',
    ],
  },
  {
    domain: 'fileedit',
    phrases: [
      'edits source files with surgical patches',
      'renames symbols across files',
      'formats files per style guide',
      'reviews file edit diffs',
    ],
  },
  {
    domain: 'httpfetch',
    phrases: [
      'fetches http endpoints with retries',
      'polls http endpoints for health',
      'parses http endpoint payloads',
      'signs http endpoint requests',
    ],
  },
  {
    domain: 'translate',
    phrases: [
      'translates documents between locales',
      'reviews translation glossaries',
      'adapts translations for tone',
      'aligns translation memory segments',
    ],
  },
  {
    domain: 'testing',
    phrases: [
      'runs regression test suites',
      'writes unit test scaffolds',
      'triages failing test reports',
      'measures test coverage gaps',
    ],
  },
  {
    domain: 'monitoring',
    phrases: [
      'collects latency monitoring metrics',
      'alerts on monitoring threshold breaches',
      'dashboards monitoring time series',
      'correlates monitoring incidents',
    ],
  },
  {
    domain: 'docs',
    phrases: [
      'writes api reference documentation',
      'reviews documentation pull requests',
      'indexes documentation corpora',
      'checks documentation links',
    ],
  },
];

/** Builds `count` deterministic synthetic capability manifests. */
export function syntheticManifests(count: number): DeclarativeCapabilityManifest[] {
  const manifests: DeclarativeCapabilityManifest[] = [];
  for (let i = 0; i < count; i += 1) {
    const domain = DOMAIN_VOCABULARY[i % DOMAIN_VOCABULARY.length];
    if (!domain) {
      break;
    }
    // Phrase index cycles per domain block so every (domain, phrase) pair
    // exists in the corpus — selecting it by `i % 4` would starve half the
    // pairs whenever domain index and phrase index share a parity.
    const phrase = domain.phrases[Math.floor(i / DOMAIN_VOCABULARY.length) % domain.phrases.length]
      ?? domain.phrases[0]
      ?? '';
    manifests.push({
      capabilityId: `bench.${domain.domain}.tool-${i}`,
      description: `${phrase} for synthetic benchmark ${i}`,
    });
  }
  return manifests;
}

/** 30 deterministic benchmark queries (3 per domain vocabulary). */
export const BENCH_QUERIES: readonly string[] = DOMAIN_VOCABULARY.flatMap((domain) => [
  domain.phrases[0] ?? '',
  domain.phrases[1] ?? '',
  `${domain.domain} ${domain.phrases[2] ?? ''}`,
]);

/** Known needles used to prove correctness survives at scale. */
export const SCALE_NEEDLES: ReadonlyArray<{ readonly query: string; readonly expectedId: string }> = [
  { query: 'correlates monitoring incidents synthetic benchmark 38', expectedId: 'bench.monitoring.tool-38' },
  { query: 'rolls back kube deployment revisions synthetic benchmark 51', expectedId: 'bench.kube.tool-51' },
  { query: 'files invoice reconciliation reports synthetic benchmark 30', expectedId: 'bench.invoice.tool-30' },
  { query: 'searches the web for current facts synthetic benchmark 5002', expectedId: 'bench.websearch.tool-5002' },
];

/** Nearest-rank percentile over a pre-sorted sample list. */
export function percentile(sortedSamples: readonly number[], fraction: number): number {
  if (sortedSamples.length === 0) {
    return 0;
  }
  const index = Math.min(
    sortedSamples.length - 1,
    Math.max(0, Math.ceil(fraction * sortedSamples.length) - 1),
  );
  return sortedSamples[index] ?? 0;
}

export interface GoldenQuery {
  readonly query: string;
  readonly expectedTop: string;
}

/**
 * Golden set corpus + classic task queries. Every needle owns distinctive
 * vocabulary so the deterministic hybrid retrieval must return it first —
 * this is the precision@k regression anchor for the whole retrieval stack.
 */
export function goldenCorpus(): {
  readonly manifests: readonly DeclarativeCapabilityManifest[];
  readonly queries: readonly GoldenQuery[];
} {
  const manifests: DeclarativeCapabilityManifest[] = [
    // External specialists (arsenal-style ids)
    { capabilityId: 'external:finance-bot:invoice.reconcile', description: 'reconciles quarterly invoice statements and audits payable invoice ledgers for the finance team' },
    { capabilityId: 'external:devops-agent:kube.rollback', description: 'rolls back kube deployment revisions and inspects kube deployment logs during incidents' },
    { capabilityId: 'external:research-agent:web.search', description: 'searches the web for current facts and summarizes web search results with citations' },
    { capabilityId: 'external:data-agent:sql.query', description: 'runs parameterized sql queries and optimizes slow sql query plans on customer databases' },
    { capabilityId: 'external:code-agent:file.edit', description: 'edits source files with surgical patches and renames symbols across files safely' },
    // Internal skills (skill-style ids)
    { capabilityId: 'skill.translate.documents', description: 'translates documents between locales and adapts translations for tone and glossaries' },
    { capabilityId: 'skill.testing.regression', description: 'runs regression test suites and triages failing test reports before every release' },
    { capabilityId: 'skill.monitoring.alerts', description: 'alerts on monitoring threshold breaches and correlates monitoring incidents dashboards' },
    { capabilityId: 'skill.docs.reference', description: 'writes api reference documentation and reviews documentation pull requests' },
    { capabilityId: 'skill.http.endpoint.health', description: 'polls http endpoints for health and fetches http endpoints with retries and backoff' },
  ];
  const queries: GoldenQuery[] = [
    { query: 'reconcile the unpaid invoice statements from last quarter', expectedTop: 'external:finance-bot:invoice.reconcile' },
    { query: 'roll back the kube deployment revision that broke staging', expectedTop: 'external:devops-agent:kube.rollback' },
    { query: 'search the web for current facts about the merger and summarize', expectedTop: 'external:research-agent:web.search' },
    { query: 'run a parameterized sql query and optimize the slow query plan', expectedTop: 'external:data-agent:sql.query' },
    { query: 'edit the source files with surgical patches and rename the symbol', expectedTop: 'external:code-agent:file.edit' },
    { query: 'translate the documents between locales adapting the tone', expectedTop: 'skill.translate.documents' },
    { query: 'run the regression test suite and triage the failing test reports', expectedTop: 'skill.testing.regression' },
    { query: 'alert me when the monitoring threshold breaches and correlate incidents', expectedTop: 'skill.monitoring.alerts' },
    { query: 'write the api reference documentation and review the pull request', expectedTop: 'skill.docs.reference' },
    { query: 'poll the http endpoints for health with retries', expectedTop: 'skill.http.endpoint.health' },
  ];
  return { manifests, queries };
}
