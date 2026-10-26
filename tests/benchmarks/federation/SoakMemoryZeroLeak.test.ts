import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import {
  getSharedExternalAgentDiscoveryComposition,
  resetSharedExternalAgentDiscoveryCompositionForTests,
} from '../../../src/domain/execution/application/ExternalAgentDiscoveryCompositionRoot.js';
import {
  getSharedComposedCapabilitySearchAdapter,
  resetSharedComposedCapabilitySearchAdapterForTests,
} from '../../../src/domain/ecosystem/infrastructure/retrieval/SharedComposedCapabilitySearchAdapter.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

/**
 * P6 — memory soak: repeated arsenal refresh cycles racing concurrent
 * searches through the REAL composition root. The primary zero-leak proof
 * is STRUCTURAL: the arsenal catalog, the composed adapter corpus and the
 * live source list must stay at their steady-state sizes across every
 * cycle (refresh REPLACES, never appends). The heap budget is the
 * secondary signal — generous, because lazy GC makes absolute heap
 * assertions flaky by nature.
 */
jest.setTimeout(120_000);

const PROFILE_COUNT = 20;
const CYCLE_COUNT = 30;

describe('Federation memory soak (P6: zero leak under refresh + concurrent search)', () => {
  let tempDir: string;
  let registryFile: string;
  let gateway: ZavorthExternalAgentGatewayService;
  let closeHandles: Array<{ close(): void }>;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p6-soak-test-'));
    registryFile = path.join(tempDir, 'data', 'runtime', 'external-agent-profiles.json');
    fs.mkdirSync(path.dirname(registryFile), { recursive: true });
    resetSharedComposedCapabilitySearchAdapterForTests();
    resetSharedExternalAgentDiscoveryCompositionForTests();
    gateway = new ZavorthExternalAgentGatewayService({ projectRoot: tempDir, registryFile });
    closeHandles = [gateway];
  });

  afterEach(() => {
    for (const handle of closeHandles.splice(0)) {
      try {
        handle.close();
      } catch {
        // ignore
      }
    }
    resetSharedComposedCapabilitySearchAdapterForTests();
    resetSharedExternalAgentDiscoveryCompositionForTests();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('stabilizes the footprint across repeated refresh and concurrent search cycles', async () => {
    const composition = getSharedExternalAgentDiscoveryComposition({
      projectRoot: tempDir,
      registryFile,
      gateway,
    });
    closeHandles.push(composition.cacheStore);

    for (let i = 0; i < PROFILE_COUNT; i += 1) {
      gateway.registerProfile({
        id: `soak-agent-${i}`,
        label: `Soak Agent ${i}`,
        adapter: 'cli',
        command: `soak-agent-${i}`,
        approvalGranted: true,
        allowedCapabilities: [`tool.cycle.${i}`, `tool.report.${i}`, `tool.audit.${i}`],
      });
    }
    await composition.refreshDelegatedArsenal();

    const composed = getSharedComposedCapabilitySearchAdapter();
    const corpusSize = PROFILE_COUNT * 3;
    expect(composition.arsenal.list()).toHaveLength(corpusSize);

    // Warm-up so the heap baseline sees the steady state, not cold starts.
    await Promise.all(
      Array.from({ length: 4 }, (_, k) => composition.arsenal.search(`cycle report audit tool ${k}`)),
    );
    const baselineHeap = process.memoryUsage().heapUsed;

    const cycleTimes: number[] = [];
    for (let cycle = 0; cycle < CYCLE_COUNT; cycle += 1) {
      const start = performance.now();
      await Promise.all([
        composition.refreshDelegatedArsenal(),
        ...Array.from({ length: 8 }, (_, k) =>
          composition.arsenal.search(`cycle report audit tool ${(cycle * 8 + k) % PROFILE_COUNT}`),
        ),
      ]);
      cycleTimes.push(performance.now() - start);

      // Structural zero-leak proof: steady-state sizes, cycle after cycle.
      expect(composition.arsenal.list()).toHaveLength(corpusSize);
      expect(composed.corpusOf('delegated-arsenal')).toHaveLength(corpusSize);
    }

    const finalHeap = process.memoryUsage().heapUsed;
    const growthBytes = finalHeap - baselineHeap;
    const average = (from: number, to: number) =>
      cycleTimes.slice(from, to).reduce((acc, value) => acc + value, 0) / Math.max(1, to - from);
    console.info(
      `[P6-soak] cycles=${CYCLE_COUNT} corpus=${corpusSize} ` +
        `heapGrowth=${Math.max(0, Math.round(growthBytes / 1024))}KB ` +
        `cycleAvgFirst5=${average(0, 5).toFixed(1)}ms cycleAvgLast5=${average(CYCLE_COUNT - 5, CYCLE_COUNT).toFixed(1)}ms`,
    );

    // Secondary signal: generous heap budget (lazy GC never gets a chance
    // to make tight absolute assertions honest).
    expect(growthBytes).toBeLessThan(64 * 1024 * 1024);

    // Structural: repeated refreshes never append a second live source.
    expect(composed.listSources()).toEqual(['delegated-arsenal']);

    // Correctness survives the soak: the arsenal still answers.
    const hits = await composition.arsenal.search('cycle report audit tool');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0]?.manifest.provenance).toMatch(/^external:soak-agent-/);
  });
});
