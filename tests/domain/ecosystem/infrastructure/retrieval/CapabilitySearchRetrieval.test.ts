import fs from 'fs';
import path from 'path';
import {
  computeManifestHash,
  type DeclarativeCapabilityManifest,
} from '../../../../../src/domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';
import { RRF_K, fuseRankingsWithRrf } from '../../../../../src/domain/ecosystem/infrastructure/retrieval/rrf.js';
import { LocalDeterministicSearchAdapter } from '../../../../../src/domain/ecosystem/infrastructure/retrieval/LocalDeterministicSearchAdapter.js';
import {
  RemoteProviderSearchAdapter,
  type RemoteEmbeddingFn,
} from '../../../../../src/domain/ecosystem/infrastructure/retrieval/RemoteProviderSearchAdapter.js';

const MANIFESTS: DeclarativeCapabilityManifest[] = [
  {
    capabilityId: 'git-status',
    name: 'git status',
    description: 'Show working tree status, staged changes and git diffs for the repository.',
    category: 'git-versioning',
    tags: ['git', 'versioning', 'diff'],
  },
  {
    capabilityId: 'docker-build',
    name: 'docker build',
    description: 'Build container images from a Dockerfile with docker compose support.',
    category: 'containers',
    tags: ['docker', 'containers'],
  },
  {
    capabilityId: 'http-probe',
    name: 'http probe',
    description: 'Send curl HTTP requests and measure latency of endpoints.',
    category: 'network',
    tags: ['http', 'curl', 'latency'],
  },
  {
    capabilityId: 'system-design',
    name: 'system design',
    description: 'Architect software systems, modules and component boundaries.',
    category: 'architecture',
    tags: ['architecture', 'design'],
  },
];

describe('RRF fusion (Frente Retrieval — pure combiner)', () => {
  it('uses the canonical k=60 and fuses best-first rankings deterministically', () => {
    const fused = fuseRankingsWithRrf([
      ['a', 'b', 'c'],
      ['a', 'b'],
    ]);
    expect(RRF_K).toBe(60);
    expect(fused[0]?.capabilityId).toBe('a');
    expect(fused[1]?.capabilityId).toBe('b');
    // Leader ranked first in BOTH legs: strictly stronger fused evidence.
    expect(fused[0]?.fusedScore).toBeGreaterThan(fused[1]?.fusedScore ?? 0);
    expect(fused[0]?.fusedScore).toBeLessThanOrEqual(1);
  });
});

describe('LocalDeterministicSearchAdapter (offline default)', () => {
  it('ranks exact technical sigils at Top-1 through the hybrid fusion', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const git = await adapter.search('run git status and show the diff');
    expect(git.length).toBeGreaterThan(0);
    expect(git[0]?.capabilityId).toBe('git-status');
    expect(git[0]?.score).toBeGreaterThanOrEqual(0);
    expect(git[0]?.score).toBeLessThanOrEqual(1);

    const docker = await adapter.search('docker build the container image');
    expect(docker[0]?.capabilityId).toBe('docker-build');
  });

  it('captures abstract semantic queries without exact keyword overlap', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const matches = await adapter.search('version control history of changes');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.map((match) => match.capabilityId)).toContain('git-status');
  });

  it('returns EMPTY for pure-noise queries (relative cutoff, zero arbitrary thresholds)', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const noise = await adapter.search('zzz qqq xyzzy nothing matches this');
    expect(noise).toEqual([]);
  });

  it('is deterministic: identical queries produce identical scores', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const first = await adapter.search('git diff');
    const second = await adapter.search('git diff');
    expect(first).toEqual(second);
  });

  it('invalidates the cache granularly: only changed manifests re-index', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const gitHashBefore = adapter.manifestHashOf('git-status');
    const dockerHashBefore = adapter.manifestHashOf('docker-build');

    await adapter.indexCapabilities([
      ...MANIFESTS.filter((manifest) => manifest.capabilityId !== 'docker-build'),
      { ...MANIFESTS.find((manifest) => manifest.capabilityId === 'docker-build')!, description: 'Build OCI container images with docker and compose v2 networking.' },
    ]);

    expect(adapter.manifestHashOf('git-status')).toBe(gitHashBefore);
    expect(adapter.manifestHashOf('docker-build')).not.toBe(dockerHashBefore);
    expect(adapter.indexSize()).toBe(MANIFESTS.length);
  });

  it('keeps atomic consistency under 50-way parallel search + reindex pressure', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const queries = Array.from({ length: 50 }, (_, index) =>
      index % 2 === 0 ? 'git status diff' : 'docker container build');
    const settled = await Promise.allSettled([
      ...queries.map((query) => adapter.search(query, { limit: 3 })),
      adapter.indexCapabilities(MANIFESTS),
    ]);

    expect(settled.every((result) => result.status === 'fulfilled')).toBe(true);
    expect(adapter.indexSize()).toBe(MANIFESTS.length);

    const searches = settled
      .slice(0, 50)
      .map((result) => (result as PromiseFulfilledResult<readonly { score: number }[]>).value);
    for (const results of searches) {
      expect(results.length).toBeGreaterThan(0);
      for (const match of results) {
        expect(match.score).toBeGreaterThanOrEqual(0);
        expect(match.score).toBeLessThanOrEqual(1);
      }
    }
  }, 30_000);
});

describe('RemoteProviderSearchAdapter (online / enterprise)', () => {
  it('fuses the remote dense leg with the local lexical leg (healthy path)', async () => {
    const inner = new LocalDeterministicSearchAdapter();
    const remoteEmbed: RemoteEmbeddingFn = async (texts) =>
      texts.map((text) => {
        const vector = new Array<number>(16).fill(0);
        const lower = text.toLowerCase();
        if (lower.includes('git')) vector[0] = 1;
        if (lower.includes('docker')) vector[1] = 1;
        if (lower.includes('http') || lower.includes('curl')) vector[2] = 1;
        if (lower.includes('architecture') || lower.includes('design')) vector[3] = 1;
        return vector;
      });
    const adapter = new RemoteProviderSearchAdapter({ inner, remoteEmbed });
    await adapter.indexCapabilities(MANIFESTS);

    const matches = await adapter.search('git diff working tree');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]?.capabilityId).toBe('git-status');
    expect(matches.every((match) => match.provenance === 'remote-embedding')).toBe(true);
  });

  it('degrades silently on remote 500s — local hybrid answers, zero exceptions', async () => {
    const inner = new LocalDeterministicSearchAdapter();
    const failing: RemoteEmbeddingFn = async () => {
      throw new Error('HTTP 500 from the embedding provider');
    };
    const adapter = new RemoteProviderSearchAdapter({ inner, remoteEmbed: failing, failureThreshold: 3 });
    await adapter.indexCapabilities(MANIFESTS);

    const matches = await adapter.search('git status');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]?.capabilityId).toBe('git-status');
    expect(matches.every((match) => match.provenance === 'local-deterministic')).toBe(true);
    expect(adapter.consecutiveFailureCount()).toBe(1);
  });

  it('trips the circuit breaker after consecutive failures and cools down local-only', async () => {
    const inner = new LocalDeterministicSearchAdapter();
    const failing: RemoteEmbeddingFn = async () => {
      throw new Error('timeout');
    };
    const adapter = new RemoteProviderSearchAdapter({
      inner,
      remoteEmbed: failing,
      failureThreshold: 2,
      cooldownMs: 60_000,
    });
    await adapter.indexCapabilities(MANIFESTS);

    await adapter.search('docker');
    await adapter.search('docker');
    expect(adapter.isBreakerOpen()).toBe(true);

    // Breaker open: pure local path, no remote attempts, results intact.
    const matches = await adapter.search('docker build');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]?.capabilityId).toBe('docker-build');
  });

  it('treats a hanging provider as a timeout and falls back without exceptions', async () => {
    const inner = new LocalDeterministicSearchAdapter();
    const hanging: RemoteEmbeddingFn = () => new Promise(() => undefined);
    const adapter = new RemoteProviderSearchAdapter({ inner, remoteEmbed: hanging, timeoutMs: 50 });
    await adapter.indexCapabilities(MANIFESTS);

    const matches = await adapter.search('http probe curl');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]?.capabilityId).toBe('http-probe');
  }, 10_000);
});

describe('Hexagonal rm - rf proof + threshold eradication (source invariants)', () => {
  const srcRoot = path.resolve('src');

  function walkTs(dir: string, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walkTs(full, out);
      else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
    }
    return out;
  }

  it('keeps the canonical contract free of ANY infrastructure dependency', () => {
    const contract = fs.readFileSync(
      path.join(srcRoot, 'domain', 'ecosystem', 'domain', 'contracts', 'ICapabilitySearchPort.ts'),
      'utf8',
    );
    expect(contract).not.toContain('LocalDeterministicSearchAdapter');
    expect(contract).not.toContain('RemoteProviderSearchAdapter');
    expect(contract).not.toContain('infrastructure/retrieval');
  });

  it('proves the remote adapter can be deleted (rm -rf) without breaking anything outside its home', () => {
    const files = walkTs(srcRoot);
    const remoteReferences = files.filter((file) => {
      const content = fs.readFileSync(file, 'utf8');
      return /RemoteProviderSearchAdapter|RemoteEmbeddingFn/.test(content)
        && !file.includes(path.join('domain', 'ecosystem', 'infrastructure', 'retrieval'));
    });
    expect(remoteReferences).toEqual([]);
  });

  it('contains ZERO arbitrary 0.04 thresholds in the retrieval plane', () => {
    const retrievalFiles = [
      path.join(srcRoot, 'domain', 'ecosystem', 'infrastructure', 'retrieval', 'rrf.ts'),
      path.join(srcRoot, 'domain', 'ecosystem', 'infrastructure', 'retrieval', 'LocalDeterministicSearchAdapter.ts'),
      path.join(srcRoot, 'domain', 'ecosystem', 'infrastructure', 'retrieval', 'RemoteProviderSearchAdapter.ts'),
      path.join(srcRoot, 'domain', 'ecosystem', 'domain', 'contracts', 'ICapabilitySearchPort.ts'),
    ];
    for (const file of retrievalFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('0.04');
    }
  });

  it('derives stable manifest hashes for incremental caching', () => {
    const manifest = MANIFESTS[0]!;
    expect(computeManifestHash(manifest)).toBe(computeManifestHash({ ...manifest }));
    expect(computeManifestHash(manifest)).not.toBe(
      computeManifestHash({ ...manifest, description: `${manifest.description} changed.` }),
    );
  });
});
