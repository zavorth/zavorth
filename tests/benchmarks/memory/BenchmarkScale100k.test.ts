/**
 * Scale benchmark of the memory plane: 100k facts.
 *
 * The plane of the operator grows one fact at a time, and the only place the
 * growth is felt is the read: the scoped recall has to stay fast when the
 * profile holds a hundred thousand facts, and it has to stay isolated at the
 * same size. A leak that only appears with ten thousand facts is a leak.
 *
 * The facts are seeded the way the store writes them - the same columns, the
 * same encrypted values - but in one transaction: the receipts of a bulk
 * import are not the subject of this measurement, and the vectors only
 * reorder the candidates the lexical path already chose.
 *
 * The budgets are deliberately generous (the real measurements sit far below
 * them): the gate exists to catch SCALE REGRESSIONS, not to chase
 * milliseconds.
 */

import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import { SecureStorageService } from '../../../src/application/services/SecureStorageService.js';
import { MemoryRelevanceGateService } from '../../../src/domain/memory/application/scope/MemoryRelevanceGateService.js';
import { MemoryWriteScopeResolver } from '../../../src/domain/memory/application/scope/MemoryWriteScopeResolver.js';
import type { MemoryEvidencePort } from '../../../src/domain/memory/application/scope/MemoryWriteScopeResolver.js';
import { MemoryService } from '../../../src/domain/memory/infrastructure/persistence/MemoryService.js';
import { SqliteMemoryDatabase } from '../../../src/domain/memory/infrastructure/persistence/SqliteMemoryDatabase.js';
import { MemoryEvidenceService } from '../../../src/domain/memory/infrastructure/workspace/MemoryEvidenceService.js';
import { createMemoryCitation } from '../../../src/domain/memory/domain/MemoryCitation.js';

jest.setTimeout(600_000);

const TOTAL_FACTS = 100_000;
const FACTS_PER_PROJECT = 40_000;
const FACTS_IN_PROFILE = TOTAL_FACTS - FACTS_PER_PROJECT * 2;
const READ_LIMIT = 8;
/** The window the recall reads: the most recent facts of the scope. */
const RECALL_WINDOW = 80;

const PROFILE_ID = 'bench-profile';
const PROJECT_API = 'bench-api';
const PROJECT_WEB = 'bench-web';

const API_ROOT = path.join(os.tmpdir(), 'zavorth-memory-bench', 'api');
const WEB_ROOT = path.join(os.tmpdir(), 'zavorth-memory-bench', 'web');

const API_SCOPE = `project:${PROFILE_ID}/${PROJECT_API}@anchor`;
const WEB_SCOPE = `project:${PROFILE_ID}/${PROJECT_WEB}@anchor`;
const PROFILE_SCOPE = `profile:${PROFILE_ID}@profile`;

const USER_ID = 'bench-operator';

/** The percentile of a sorted sample. */
const percentile = (samples: readonly number[], ratio: number): number => {
  if (samples.length === 0) {
    return 0;
  }
  const index = Math.min(samples.length - 1, Math.max(0, Math.ceil(ratio * samples.length) - 1));
  return samples[index];
};

/**
 * The text of a fact. The facts of the shared profile name the project they
 * belong to, so the gate has something to prove at scale.
 */
const valueOf = (scope: string, index: number): string => {
  if (scope === PROFILE_SCOPE) {
    const owner = index % 2 === 0 ? API_ROOT : WEB_ROOT;
    return `The shared note ${index} of the operator lives in ${owner}\\src\\notes.md.`;
  }
  const project = scope === API_SCOPE ? PROJECT_API : PROJECT_WEB;
  const root = scope === API_SCOPE ? API_ROOT : WEB_ROOT;
  return `The release pipeline of ${project} runs step ${index} from ${root}\\src\\deploy.ts.`;
};

describe('Memory plane scale benchmark (100k facts)', () => {
  let db: SqliteMemoryDatabase;
  let memoryService: MemoryService;
  let evidence: MemoryEvidenceService;

  beforeAll(async () => {
    db = new SqliteMemoryDatabase();
    memoryService = new MemoryService({ db });
    await memoryService.init();
    evidence = new MemoryEvidenceService(async () => db);

    const secureStorage = new SecureStorageService();
    // Every fact has its own instant, so the recall window is the most recent
    // facts of the scope and not an arbitrary tie.
    const baseTime = Date.now() - TOTAL_FACTS;
    const insert = db.raw.prepare(
      `INSERT INTO user_memory
         (user_id, scope_id, scope_identity, scope_label, key, value, category, layer,
          expires_at, recall_count, last_recalled_at, embedding, metadata_json, citation_json, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, 'general', 'persistent', NULL, 0, NULL, NULL, NULL, ?, ?, ?, NULL)`,
    );

    const seed = db.raw.transaction(() => {
      const scopes: readonly { scopeId: string; identity: string; label: string; count: number }[] = [
        { scopeId: API_SCOPE, identity: `project:${PROFILE_ID}/${PROJECT_API}`, label: PROJECT_API, count: FACTS_PER_PROJECT },
        { scopeId: WEB_SCOPE, identity: `project:${PROFILE_ID}/${PROJECT_WEB}`, label: PROJECT_WEB, count: FACTS_PER_PROJECT },
        { scopeId: PROFILE_SCOPE, identity: `profile:${PROFILE_ID}`, label: PROFILE_ID, count: FACTS_IN_PROFILE },
      ];

      for (const scope of scopes) {
        // The citation is built once per scope, outside the measured loop:
        // the benchmark measures the plane, not the cost of proving it.
        const citationJson = JSON.stringify(
          createMemoryCitation({
            origin: 'system',
            eventIds: [`benchmark-scope:${scope.scopeId}`],
            references: [`benchmark:scope/${scope.label}`],
          }),
        );
        for (let index = 0; index < scope.count; index += 1) {
          const key = `fact_${scope.label}_${index}`;
          const value = secureStorage.encryptString(valueOf(scope.scopeId, index)) ?? '';
          const stamp = new Date(baseTime + index).toISOString();
          insert.run(
            USER_ID,
            scope.scopeId,
            scope.identity,
            scope.label,
            key,
            value,
            citationJson,
            stamp,
            stamp,
          );
        }
      }
    });

    const seedStart = performance.now();
    seed();
    const seedMs = performance.now() - seedStart;
    console.info(
      `[memory-bench] seeded ${TOTAL_FACTS} facts in ${Math.round(seedMs)}ms (three scopes, one operator)`,
    );
  });

  it('keeps the scoped recall within the regression budgets at p95 and p99', async () => {
    // The questions name the facts of the recall window, the way a question
    // about a recent decision names the decision it is about.
    const firstStep = FACTS_PER_PROJECT - RECALL_WINDOW;
    const queries = Array.from({ length: 40 }, (_, round) =>
      `release pipeline step ${firstStep + round}`,
    );

    // Warm-up so JIT noise does not pollute the measurement window.
    for (const query of queries.slice(0, 5)) {
      await memoryService.listRelevant(USER_ID, query, READ_LIMIT, {
        scopeIds: [API_SCOPE, PROFILE_SCOPE],
      });
    }

    const samples: number[] = [];
    for (let round = 0; round < 2; round += 1) {
      for (const query of queries) {
        const start = performance.now();
        const results = await memoryService.listRelevant(USER_ID, query, READ_LIMIT, {
          scopeIds: [API_SCOPE, PROFILE_SCOPE],
        });
        samples.push(performance.now() - start);
        expect(results.length).toBeGreaterThan(0);
      }
    }
    samples.sort((left, right) => left - right);

    const p50 = percentile(samples, 0.5);
    const p95 = percentile(samples, 0.95);
    const p99 = percentile(samples, 0.99);
    console.info(
      `[memory-bench] scoped recall over ${TOTAL_FACTS} facts: samples=${samples.length} ` +
        `p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms p99=${p99.toFixed(2)}ms`,
    );

    // Scale-regression budgets (far above the real measurements - flake-proof,
    // yet impossible to miss a real blow-up).
    expect(p95).toBeLessThan(100);
    expect(p99).toBeLessThan(400);
  });

  it('finds the known fact inside the haystack of a hundred thousand', async () => {
    const needle = FACTS_PER_PROJECT - 10;
    const results = await memoryService.listRelevant(
      USER_ID,
      `release pipeline step ${needle}`,
      READ_LIMIT,
      { scopeIds: [API_SCOPE, PROFILE_SCOPE] },
    );

    expect(results.map((entry) => entry.key)).toContain(`fact_${PROJECT_API}_${needle}`);
  });

  it('keeps the recall of one project free of the facts of the other', async () => {
    const needle = FACTS_PER_PROJECT - 10;
    const inApi = await memoryService.listRelevant(
      USER_ID,
      `release pipeline step ${needle}`,
      READ_LIMIT,
      { scopeIds: [API_SCOPE, PROFILE_SCOPE] },
    );
    const inWeb = await memoryService.listRelevant(
      USER_ID,
      `release pipeline step ${needle}`,
      READ_LIMIT,
      { scopeIds: [WEB_SCOPE, PROFILE_SCOPE] },
    );

    expect(inApi.length).toBeGreaterThan(0);
    expect(inWeb.length).toBeGreaterThan(0);
    // The fact of the API is in the API scope and in no other scope.
    expect(inWeb.some((entry) => entry.scope_id === API_SCOPE)).toBe(false);
    expect(inApi.some((entry) => entry.scope_id === WEB_SCOPE)).toBe(false);
  });

  it('keeps the relevance gate within the regression budgets at p95 and p99', async () => {
    const directory = {
      projectsForProfile: async () => [
        { projectId: PROJECT_API, rootPath: API_ROOT },
        { projectId: PROJECT_WEB, rootPath: WEB_ROOT },
      ],
    };
    const gate = new MemoryRelevanceGateService(directory, evidence);

    const candidates = Array.from({ length: 40 }, (_, index) => ({
      key: `fact_${PROFILE_ID}_${index}`,
      scopeId: PROFILE_SCOPE,
      text: valueOf(PROFILE_SCOPE, index),
    }));

    // Warm-up so JIT noise does not pollute the measurement window.
    for (let round = 0; round < 5; round += 1) {
      await gate.decide({ anchorScopeId: API_SCOPE, candidates });
    }

    const samples: number[] = [];
    for (let round = 0; round < 3; round += 1) {
      const start = performance.now();
      const decisions = await gate.decide({ anchorScopeId: API_SCOPE, candidates });
      samples.push(performance.now() - start);
      expect(decisions).toHaveLength(candidates.length);
    }
    samples.sort((left, right) => left - right);

    const p50 = percentile(samples, 0.5);
    const p95 = percentile(samples, 0.95);
    const p99 = percentile(samples, 0.99);
    console.info(
      `[memory-bench] relevance gate over ${candidates.length} shared facts: samples=${samples.length} ` +
        `p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms p99=${p99.toFixed(2)}ms`,
    );

    expect(p95).toBeLessThan(100);
    expect(p99).toBeLessThan(400);
  });

  it('keeps the fact of another project out of the shared facts of the anchor', async () => {
    const directory = {
      projectsForProfile: async () => [
        { projectId: PROJECT_API, rootPath: API_ROOT },
        { projectId: PROJECT_WEB, rootPath: WEB_ROOT },
      ],
    };
    const gate = new MemoryRelevanceGateService(directory, evidence);

    const candidates = [
      {
        key: 'fact_of_the_api',
        scopeId: PROFILE_SCOPE,
        text: valueOf(PROFILE_SCOPE, 0),
      },
      {
        key: 'fact_of_the_web',
        scopeId: PROFILE_SCOPE,
        text: valueOf(PROFILE_SCOPE, 1),
      },
    ];

    const inApi = await gate.decide({ anchorScopeId: API_SCOPE, candidates });
    const inWeb = await gate.decide({ anchorScopeId: WEB_SCOPE, candidates });

    // The fact of the API answers the API and not the web, and the other way
    // around. At a hundred thousand facts the proof still holds.
    expect(inApi.find((decision) => decision.key === 'fact_of_the_api')?.admitted).toBe(true);
    expect(inApi.find((decision) => decision.key === 'fact_of_the_web')?.admitted).toBe(false);
    expect(inWeb.find((decision) => decision.key === 'fact_of_the_web')?.admitted).toBe(true);
    expect(inWeb.find((decision) => decision.key === 'fact_of_the_api')?.admitted).toBe(false);
  });

  it('classifies a hundred thousand writes without falling behind', async () => {
    const port: MemoryEvidencePort = {
      boundEntitiesFor: async () => [],
      distinctAnchorsFor: async () => 0,
    };
    const resolver = new MemoryWriteScopeResolver(port);

    const samples: number[] = [];
    for (let index = 0; index < TOTAL_FACTS; index += 1) {
      const start = performance.now();
      const decision = await resolver.resolve({
        userId: USER_ID,
        key: `fact_${index}`,
        value: `The release pipeline runs step ${index}.`,
        category: 'general',
        anchorScopeId: API_SCOPE,
        profileScopeId: PROFILE_SCOPE,
        projectRoot: API_ROOT,
      });
      samples.push(performance.now() - start);
      expect(decision.scopeId).toBe(API_SCOPE);
    }
    samples.sort((left, right) => left - right);

    const p50 = percentile(samples, 0.5);
    const p95 = percentile(samples, 0.95);
    const p99 = percentile(samples, 0.99);
    console.info(
      `[memory-bench] write decision over ${TOTAL_FACTS} classifications: p50=${p50.toFixed(4)}ms ` +
        `p95=${p95.toFixed(4)}ms p99=${p99.toFixed(4)}ms`,
    );

    expect(p95).toBeLessThan(5);
    expect(p99).toBeLessThan(20);
  });
});
