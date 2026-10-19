import fs from 'fs';
import path from 'path';
import {
  computeManifestHash,
  type DeclarativeCapabilityManifest,
} from '../../../../../src/domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';
import { LocalDeterministicSearchAdapter } from '../../../../../src/domain/ecosystem/infrastructure/retrieval/LocalDeterministicSearchAdapter.js';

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

describe('LocalDeterministicSearchAdapter (offline default — pure textual recall)', () => {
  it('ranks exact technical tokens at Top-1 through the lexical index', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const git = await adapter.search('run git status and show the diff');
    expect(git.length).toBeGreaterThan(0);
    expect(git[0]?.capabilityId).toBe('git-status');
    expect(git[0]?.matchKind).toBe('lexical');
    expect(git[0]?.score).toBeGreaterThanOrEqual(0);
    expect(git[0]?.score).toBeLessThanOrEqual(1);

    const docker = await adapter.search('docker build the container image');
    expect(docker[0]?.capabilityId).toBe('docker-build');
  });

  it('keeps whole-token recall for descriptive queries without exact id overlap', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const matches = await adapter.search('version control history of changes');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.map((match) => match.capabilityId)).toContain('git-status');
  });

  it('returns EMPTY for pure-noise queries (no textual signal, nothing injected)', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const noise = await adapter.search('zzz qqq xyzzy nothing matches this');
    expect(noise).toEqual([]);
  });

  it('keeps only matches within the relative keep-ratio of the leader (recall support, LLM decides)', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities([
      ...MANIFESTS,
      {
        capabilityId: 'image-note',
        name: 'image note',
        description: 'A single marginal image mention.',
        tags: ['image'],
      },
    ]);

    // docker-build leads strongly on docker/compose/build; image-note matches
    // only a marginal token and must be dropped by the relative keep-ratio.
    const matches = await adapter.search('docker compose build image');
    expect(matches[0]?.capabilityId).toBe('docker-build');
    expect(matches.map((match) => match.capabilityId)).not.toContain('image-note');
  });

  it('SURFACES lexical ties instead of suppressing them — the model inspects and decides', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities([
      {
        capabilityId: 'alpha-reader',
        name: 'alpha reader',
        description: 'Read governed alpha records with full history.',
        tags: ['alpha'],
      },
      {
        capabilityId: 'beta-reader',
        name: 'beta reader',
        description: 'Read governed beta records with full history.',
        tags: ['beta'],
      },
    ]);

    // Both match equally on the shared tokens; the old single-leg noise guard
    // would have suppressed the tie — recall support never gatekeeps now.
    const matches = await adapter.search('read governed records with full history');
    expect(matches.map((match) => match.capabilityId).sort()).toEqual(['alpha-reader', 'beta-reader']);
  });

  it('honors minConfidence as a caller-side floor over normalized scores', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    const all = await adapter.search('git status diff');
    const filtered = await adapter.search('git status diff', { minConfidence: 1 });
    expect(all.length).toBeGreaterThanOrEqual(filtered.length);
  });

  it('exposes the lexical rank as the ONLY ranking leg (no dense leg exists)', async () => {
    const adapter = new LocalDeterministicSearchAdapter();
    await adapter.indexCapabilities(MANIFESTS);

    expect(adapter.lexicalRank('git diff')).toEqual(['git-status']);
    expect(adapter.lexicalRank('zzz qqq')).toEqual([]);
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

describe('Dense-vector extirpation (source invariants — LLM = pilot, harness = armor)', () => {
  const srcRoot = path.resolve('src');
  const retrievalDir = path.join(srcRoot, 'domain', 'ecosystem', 'infrastructure', 'retrieval');

  function walkTs(dir: string, out: string[] = []): string[] {
    if (!fs.existsSync(dir)) return out;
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

  it('proves the remote dense-vector seam is deleted (rm -rf done, not deprecated)', () => {
    expect(fs.existsSync(path.join(retrievalDir, 'RemoteProviderSearchAdapter.ts'))).toBe(false);
    expect(fs.existsSync(path.join(retrievalDir, 'rrf.ts'))).toBe(false);
  });

  it('contains ZERO cosine/dense/vector legs in the offline retrieval engine', () => {
    const engine = fs.readFileSync(path.join(retrievalDir, 'LocalDeterministicSearchAdapter.ts'), 'utf8');
    expect(engine).not.toContain('cosineSimilarity');
    expect(engine).not.toContain('denseVector');
    expect(engine).not.toContain('deterministicDenseVector');
    expect(engine).not.toContain('embedSync');
    expect(engine).toContain('matchKind: \'lexical\'');
  });

  it('contains ZERO arbitrary 0.04 similarity thresholds in the retrieval plane', () => {
    const retrievalFiles = [
      path.join(retrievalDir, 'LocalDeterministicSearchAdapter.ts'),
      path.join(retrievalDir, 'ComposedCapabilitySearchAdapter.ts'),
      path.join(retrievalDir, 'SharedComposedCapabilitySearchAdapter.ts'),
      path.join(srcRoot, 'domain', 'ecosystem', 'domain', 'contracts', 'ICapabilitySearchPort.ts'),
    ];
    for (const file of retrievalFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('0.04');
    }
  });

  it('keeps every src import of the retrieval plane free of the deleted modules', () => {
    const offenders: string[] = [];
    for (const file of walkTs(srcRoot)) {
      const content = fs.readFileSync(file, 'utf8');
      if (/from ['"].*\/(rrf|RemoteProviderSearchAdapter)\.js['"]/.test(content)) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('derives stable manifest hashes for incremental caching', () => {
    const manifest = MANIFESTS[0]!;
    expect(computeManifestHash(manifest)).toBe(computeManifestHash({ ...manifest }));
    expect(computeManifestHash(manifest)).not.toBe(
      computeManifestHash({ ...manifest, description: `${manifest.description} changed.` }),
    );
  });
});
