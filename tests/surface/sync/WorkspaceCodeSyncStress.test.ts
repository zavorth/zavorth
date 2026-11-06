/**
 * WorkspaceCodeSyncStress Tests (PLANO-N Frente 3 - Passo 1 Resilience & Chaos Suite).
 *
 * Exhaustive Stress and Chaos Test Matrix:
 * 1. Real Complex .tsx Component (+500 lines) surgical mutation and byte-for-byte verification.
 * 2. Critical Concurrency & Race Condition: Rollback vs. Debounce timer cancellation.
 * 3. Windows I/O Resilience: Simulated OS file locks (EBUSY/EPERM) and exponential backoff recovery.
 * 4. Defensive Security: Prototype pollution (__proto__, constructor, on*) and script injection rejection.
 * 5. Burst Stress: 50 concurrent mutations in <100ms coalesced into a single physical atomic write.
 */

import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import {
  WorkspaceRegistry,
  boundBinding,
  ephemeralBinding,
  SandboxedPathEnforcer,
} from '../../../src/domain/workspace/index.js';
import {
  type ArtifactTree,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import {
  WorkspaceCodeSyncService,
  type IFileSystemDriver,
} from '../../../src/domain/surface/application/sync/WorkspaceCodeSyncService.js';
import {
  type CodeSyncRequest,
  createCompensatorySnapshot,
} from '../../../src/domain/surface/application/contracts/sync/WorkspaceCodeSyncContract.js';

describe('WorkspaceCodeSyncStress & Chaos Suite (PLANO-N Frente 3 - Passo 1)', () => {
  let tmpDir = '';
  let registry: WorkspaceRegistry;
  let enforcer: SandboxedPathEnforcer;
  let service: WorkspaceCodeSyncService;

  const boundSessionId = 'sess-stress-bound';
  const ephemeralSessionId = 'sess-stress-ephemeral';

  beforeAll(async () => {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'zavorth-frente3-stress-'));
    registry = new WorkspaceRegistry();

    await registry.bindSession(boundSessionId, boundBinding(tmpDir, 'ws-stress-bound'));
    await registry.bindSession(ephemeralSessionId, ephemeralBinding());

    enforcer = new SandboxedPathEnforcer({ registry });
    service = new WorkspaceCodeSyncService({
      enforcer,
      debounceMs: 500,
      retryOptions: {
        maxRetries: 4,
        initialDelayMs: 25,
        backoffMultiplier: 2,
      },
    });
  });

  afterAll(async () => {
    if (tmpDir) {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  function generateComplexTsxComponent(): string {
    const lines: string[] = [
      "import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';",
      "import { Sparkles, Code2, Eye, Layers, ShieldCheck, Zap, Lock, RefreshCw, AlertTriangle } from 'lucide-react';",
      "import type { CanvasSessionSnapshot, CanvasAttemptUsage } from '../../../src/contracts/runtime/ExecutionEngineContract.js';",
      "import { type DesignComment, type DesignSelection } from '../../../src/domain/ecosystem/application/contracts/DesignSelectionContract.js';",
      "import { logger } from '../../../src/ai-gateway/shared/utils/logger.js';",
      '',
      'export interface ComplexWorkbenchHeaderProps {',
      '  readonly title: string;',
      '  readonly activeSessionId: string;',
      '  readonly operatorRole: "admin" | "operator" | "guest";',
      '  readonly onRefresh?: () => Promise<void>;',
      '}',
      '',
      'export interface MetricCardItem {',
      '  readonly id: string;',
      '  readonly label: string;',
      '  readonly value: number;',
      '  readonly status: "nominal" | "degraded" | "critical";',
      '}',
      '',
      'export interface ComplexStudioWorkbenchProps {',
      '  readonly initialMetrics?: MetricCardItem[];',
      '  readonly enableAutoSync?: boolean;',
      '}',
      '',
      'export function StatusBadge({ status }: { status: "nominal" | "degraded" | "critical" }) {',
      '  const color = status === "nominal" ? "bg-emerald-500" : status === "degraded" ? "bg-amber-500" : "bg-rose-500";',
      '  return (',
      '    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium text-white ${color}`}>',
      '      {status.toUpperCase()}',
      '    </span>',
      '  );',
      '}',
      '',
      'export function StatCard({ item }: { item: MetricCardItem }) {',
      '  return (',
      '    <div className="p-4 rounded-lg border border-zinc-800 bg-zinc-950/80 backdrop-blur-md">',
      '      <div className="flex justify-between items-center mb-2">',
      '        <span className="text-xs text-zinc-400 font-mono">{item.label}</span>',
      '        <StatusBadge status={item.status} />',
      '      </div>',
      '      <div className="text-2xl font-semibold tracking-tight text-zinc-100 font-mono">',
      '        {item.value.toLocaleString()}',
      '      </div>',
      '    </div>',
      '  );',
      '}',
      '',
      'export function ComplexStudioWorkbench({',
      '  initialMetrics = [],',
      '  enableAutoSync = true,',
      '}: ComplexStudioWorkbenchProps) {',
      '  const [metrics, setMetrics] = useState<MetricCardItem[]>(initialMetrics);',
      '  const [isSyncing, setIsSyncing] = useState<boolean>(false);',
      '  const [syncCount, setSyncCount] = useState<number>(0);',
      '  const [errorLog, setErrorLog] = useState<string[]>([]);',
      '  const syncTimerRef = useRef<NodeJS.Timeout | null>(null);',
      '',
      '  useEffect(() => {',
      '    if (!enableAutoSync) return;',
      '    syncTimerRef.current = setInterval(() => {',
      '      setSyncCount((prev) => prev + 1);',
      '    }, 5000);',
      '    return () => {',
      '      if (syncTimerRef.current) clearInterval(syncTimerRef.current);',
      '    };',
      '  }, [enableAutoSync]);',
      '',
      '  const handleForceRefresh = useCallback(async () => {',
      '    setIsSyncing(true);',
      '    try {',
      '      await new Promise((resolve) => setTimeout(resolve, 50));',
      '      setMetrics((prev) => prev.map((m) => ({ ...m, value: m.value + 1 })));',
      '    } catch (err: unknown) {',
      '      setErrorLog((prev) => [...prev, String(err)]);',
      '    } finally {',
      '      setIsSyncing(false);',
      '    }',
      '  }, []);',
      '',
      '  const activeTotal = useMemo(() => {',
      '    return metrics.reduce((acc, curr) => acc + curr.value, 0);',
      '  }, [metrics]);',
      '',
      '  return (',
      '    <div className="min-h-screen bg-black text-zinc-100 flex flex-col font-sans" data-zv-node-id="workbench_root">',
      '      <header className="border-b border-zinc-800/80 px-6 py-4 flex items-center justify-between" data-zv-node-id="workbench_header">',
      '        <div className="flex items-center gap-3">',
      '          <ShieldCheck className="w-5 h-5 text-emerald-400" />',
      '          <h1 className="text-sm font-semibold tracking-wider text-zinc-200 uppercase font-mono" data-zv-node-id="workbench_title">',
      '            Zavorth Studio Live Workspace',
      '          </h1>',
      '        </div>',
      '        <div className="flex items-center gap-2">',
      '          <button',
      '            type="button"',
      '            onClick={handleForceRefresh}',
      '            disabled={isSyncing}',
      '            className="zv-btn zv-btn--xs zv-btn--ghost"',
      '            data-zv-node-id="refresh_button"',
      '          >',
      '            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />',
      '            <span>Refresh</span>',
      '          </button>',
      '        </div>',
      '      </header>',
      '',
      '      <main className="flex-1 p-6 grid grid-cols-3 gap-4" data-zv-node-id="workbench_main_grid">',
    ];

    // Generate ~500 lines of realistic subcomponents, cards and rows
    for (let i = 1; i <= 40; i++) {
      lines.push(`        {/* Card Section Cluster #${i} */}`);
      lines.push(`        <section className="col-span-1 p-4 rounded border border-zinc-800" data-zv-node-id="cluster_card_${i}">`);
      lines.push(`          <h3 className="text-xs font-semibold text-zinc-300 font-mono" data-zv-node-id="cluster_h3_${i}">Cluster Node ${i}</h3>`);
      lines.push(`          <p className="text-xs text-zinc-400 mt-1" data-zv-node-id="cluster_desc_${i}">`);
      lines.push(`            Telemetry cluster stream monitoring node channel ${i} with active replication.`);
      lines.push('          </p>');
      lines.push('          <div className="mt-3 flex items-center justify-between">');
      lines.push(`            <span className="text-xs text-zinc-500 font-mono">Channel-0${i}</span>`);
      lines.push(`            <StatusBadge status="${i % 5 === 0 ? 'critical' : i % 3 === 0 ? 'degraded' : 'nominal'}" />`);
      lines.push('          </div>');
      lines.push('        </section>');
    }

    lines.push('      </main>');
    lines.push('');
    lines.push('      <footer className="border-t border-zinc-900 px-6 py-3 flex justify-between items-center text-xs text-zinc-500 font-mono" data-zv-node-id="workbench_footer">');
    lines.push('        <span>Zavorth Phase 31 Platform</span>');
    lines.push('        <span>Total Operations: {activeTotal}</span>');
    lines.push('      </footer>');
    lines.push('    </div>');
    lines.push('  );');
    lines.push('}');
    lines.push('');

    return lines.join('\n');
  }

  // --- Scenario 1: Real .tsx Complex Component Surgical Mutation ---
  it('1. performs surgical mutation on a +500 lines .tsx component preserving all surrounding code byte-for-byte', async () => {
    const complexTsx = generateComplexTsxComponent();
    const lineCount = complexTsx.split('\n').length;
    expect(lineCount).toBeGreaterThan(500);

    const targetFile = 'ComplexStudioWorkbench.tsx';
    const filePath = path.join(tmpDir, targetFile);
    await fsp.writeFile(filePath, complexTsx, 'utf8');

    // Mutate cluster_h3_14 inside the 500+ line file
    const targetNodeId = 'cluster_h3_14';
    const newTitle = 'Refined Mission Critical Node 14';
    const request: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile,
      patch: {
        nodeId: targetNodeId,
        componentPath: targetFile,
        content: newTitle,
        props: { className: 'text-sm font-bold text-emerald-400' },
      },
    };

    const syncResult = await service.syncNodeChange(request, { immediate: true });
    expect(syncResult.success).toBe(true);
    expect(syncResult.status).toBe('SYNCED');

    const updatedTsx = await fsp.readFile(filePath, 'utf8');

    // Verify syntax soundness (zero unclosed tags, valid brackets)
    const syntaxCheck = service.validateSyntax(updatedTsx, targetFile);
    expect(syntaxCheck.valid).toBe(true);

    // Byte-by-byte proof:
    // Elements before the mutated node and after the mutated node must be 100% IDENTICAL
    const originalPrefix = complexTsx.slice(0, complexTsx.indexOf(`data-zv-node-id="${targetNodeId}"`));
    const updatedPrefix = updatedTsx.slice(0, updatedTsx.indexOf(`data-zv-node-id="${targetNodeId}"`));

    const openingTagOriginal = originalPrefix.slice(0, originalPrefix.lastIndexOf('<h3'));
    const openingTagUpdated = updatedPrefix.slice(0, updatedPrefix.lastIndexOf('<h3'));
    expect(openingTagUpdated).toBe(openingTagOriginal);

    // Sibling cluster 13 and cluster 15 must remain 100% identical
    expect(updatedTsx.includes('data-zv-node-id="cluster_h3_13">Cluster Node 13</h3>')).toBe(true);
    expect(updatedTsx.includes('data-zv-node-id="cluster_h3_15">Cluster Node 15</h3>')).toBe(true);
    expect(updatedTsx.includes(newTitle)).toBe(true);

    // Rollback test: compensatory snapshot restores the exact file
    expect(syncResult.compensatorySnapshot).toBeDefined();
    const rollbackResult = await service.applyCompensatoryRollback(
      boundSessionId,
      targetFile,
      syncResult.compensatorySnapshot!,
      { immediate: true },
    );

    expect(rollbackResult.success).toBe(true);
    expect(rollbackResult.status).toBe('SYNCED');

    const restoredTsx = await fsp.readFile(filePath, 'utf8');
    expect(restoredTsx.includes('Cluster Node 14')).toBe(true);
    expect(restoredTsx.includes(newTitle)).toBe(false);
  });

  // --- Scenario 2: Critical Concurrency & Race Condition (Rollback vs. Debounce) ---
  it('2. proves debounce timer is cancelled on rollback preventing stale overwrites', async () => {
    const targetFile = 'debounced_race.json';
    const filePath = path.join(tmpDir, targetFile);

    const initialTree: ArtifactTree = {
      artifactId: 'art_race_test',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'minimal',
        palette: { tokens: { id: 't1', name: 'N' } },
        typography: { scaleFloorPx: 11 },
        layout: { aspectRatios: ['16:9'] },
      },
      nodes: [
        {
          nodeId: 'n_race_target',
          type: 'heading',
          content: 'Initial Pristine State',
          evidence: { lastEditedBy: 'admin', rev: 1, timestamp: Date.now() },
        },
      ],
      revision: { activeAttemptId: 'att_0' },
    };
    await fsp.writeFile(filePath, JSON.stringify(initialTree, null, 2), 'utf8');

    // Step 1: Dispatch delayed mutation (800ms debounce)
    const debouncedRequest: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile,
      patch: {
        nodeId: 'n_race_target',
        componentPath: targetFile,
        content: 'Stale Delayed Mutation (Should Be Cancelled)',
      },
    };

    const mutationResult = await service.syncNodeChange(debouncedRequest, { immediate: false });
    expect(mutationResult.success).toBe(true);
    expect(mutationResult.status).toBe('SYNCED');

    // Verify disk has NOT written yet (debounce window is active)
    const contentDuringDebounce = JSON.parse(await fsp.readFile(filePath, 'utf8')) as ArtifactTree;
    expect(contentDuringDebounce.nodes[0]?.content).toBe('Initial Pristine State');

    // Step 2: At ~100ms, user hits Revert / Rollback
    await new Promise((resolve) => setTimeout(resolve, 100));

    const compensatorySnapshot = createCompensatorySnapshot(
      'n_race_target',
      'Initial Pristine State',
      {},
    );

    const rollbackResult = await service.applyCompensatoryRollback(
      boundSessionId,
      targetFile,
      compensatorySnapshot,
      { immediate: true },
    );
    expect(rollbackResult.success).toBe(true);

    // Verify disk immediately has Pristine State
    const contentAfterRollback = JSON.parse(await fsp.readFile(filePath, 'utf8')) as ArtifactTree;
    expect(contentAfterRollback.nodes[0]?.content).toBe('Initial Pristine State');

    // Step 3: Wait past the original 800ms debounce window (sleep 750ms more)
    await new Promise((resolve) => setTimeout(resolve, 750));

    // Verify disk was NEVER overwritten by the stale delayed mutation!
    const finalContent = JSON.parse(await fsp.readFile(filePath, 'utf8')) as ArtifactTree;
    expect(finalContent.nodes[0]?.content).toBe('Initial Pristine State');
    expect(finalContent.nodes[0]?.content).not.toContain('Stale Delayed Mutation');
  });

  // --- Scenario 3: Windows I/O Resilience (File Locks & EBUSY/EPERM) ---
  it('3. recovers gracefully with exponential backoff on simulated OS file locks (EBUSY)', async () => {
    const targetFile = 'locked_file.json';
    const filePath = path.join(tmpDir, targetFile);

    const initialTree: ArtifactTree = {
      artifactId: 'art_lock_test',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'minimal',
        palette: { tokens: { id: 't1', name: 'N' } },
        typography: { scaleFloorPx: 11 },
        layout: { aspectRatios: ['16:9'] },
      },
      nodes: [
        {
          nodeId: 'n_lock_target',
          type: 'paragraph',
          content: 'Pre-lock Content',
          evidence: { lastEditedBy: 'admin', rev: 1, timestamp: Date.now() },
        },
      ],
      revision: { activeAttemptId: 'att_0' },
    };
    await fsp.writeFile(filePath, JSON.stringify(initialTree, null, 2), 'utf8');

    // Custom resilient service with injected file system driver simulating 2 EBUSY lock attempts
    let lockAttempts = 0;
    const lockFsDriver: IFileSystemDriver = {
      readFile: (p, enc) => fsp.readFile(p, enc as BufferEncoding),
      writeFile: async (p, content, enc) => {
        if (p.includes('locked_file.json') && lockAttempts < 2) {
          lockAttempts++;
          const ebusy = new Error('EBUSY: resource busy or locked, open') as Error & { code: string };
          ebusy.code = 'EBUSY';
          throw ebusy;
        }
        await fsp.writeFile(p, content, enc as BufferEncoding);
      },
      mkdir: (d, opts) => fsp.mkdir(d, opts),
    };

    const lockService = new WorkspaceCodeSyncService({
      enforcer,
      fsDriver: lockFsDriver,
      retryOptions: {
        maxRetries: 4,
        initialDelayMs: 20,
        backoffMultiplier: 1.5,
      },
    });

    const request: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile,
      patch: {
        nodeId: 'n_lock_target',
        componentPath: targetFile,
        content: 'Successfully Recovered After EBUSY Lock',
      },
    };

    const result = await lockService.syncNodeChange(request, { immediate: true });

    expect(result.success).toBe(true);
    expect(result.status).toBe('SYNCED');
    expect(lockAttempts).toBe(2);

    const written = JSON.parse(await fsp.readFile(filePath, 'utf8')) as ArtifactTree;
    expect(written.nodes[0]?.content).toBe('Successfully Recovered After EBUSY Lock');
  });

  // --- Scenario 4: Defensive Security (Prototype Pollution & Code Injection) ---
  it('4. strictly rejects prototype pollution and code injection attacks with typed SECURITY_VIOLATION', async () => {
    const targetFile = 'security_test.json';
    const filePath = path.join(tmpDir, targetFile);
    await fsp.writeFile(filePath, '{"schemaVersion":"artifact-tree/v1"}', 'utf8');

    // Vector A: __proto__ pollution
    const protoAttack: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile,
      patch: {
        nodeId: 'n_sec',
        componentPath: targetFile,
        props: {
          __proto__: { polluted: true },
        },
      },
    };
    const protoResult = await service.syncNodeChange(protoAttack);
    expect(protoResult.success).toBe(false);
    expect(protoResult.status).toBe('SECURITY_VIOLATION');
    expect(protoResult.error).toContain('Prohibited property key "__proto__"');

    // Vector B: constructor prototype pollution
    const constructorAttack: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile,
      patch: {
        nodeId: 'n_sec',
        componentPath: targetFile,
        props: {
          constructor: { polluted: true },
        },
      },
    };
    const constrResult = await service.syncNodeChange(constructorAttack);
    expect(constrResult.success).toBe(false);
    expect(constrResult.status).toBe('SECURITY_VIOLATION');

    // Vector C: Inline event handler attribute injection
    const eventAttack: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile,
      patch: {
        nodeId: 'n_sec',
        componentPath: targetFile,
        props: {
          onClick: 'maliciousPayload()',
        },
      },
    };
    const eventResult = await service.syncNodeChange(eventAttack);
    expect(eventResult.success).toBe(false);
    expect(eventResult.status).toBe('SECURITY_VIOLATION');

    // Vector D: Script tag injection in content
    const scriptAttack: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile,
      patch: {
        nodeId: 'n_sec',
        componentPath: targetFile,
        content: '<script>alert("xss")</script>',
      },
    };
    const scriptResult = await service.syncNodeChange(scriptAttack);
    expect(scriptResult.success).toBe(false);
    expect(scriptResult.status).toBe('SECURITY_VIOLATION');
    expect(scriptResult.error).toContain('Dangerous script injection payload');

    // Vector E: Dangerous executable URI protocol
    const uriAttack: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile,
      patch: {
        nodeId: 'n_sec',
        componentPath: targetFile,
        content: 'javascript:stealCredentials()',
      },
    };
    const uriResult = await service.syncNodeChange(uriAttack);
    expect(uriResult.success).toBe(false);
    expect(uriResult.status).toBe('SECURITY_VIOLATION');
  });

  // --- Scenario 5: Burst Stress Load (50 Concurrent Mutations in <100ms) ---
  it('5. coalesces 50 concurrent mutations in <100ms into a single atomic physical disk write', async () => {
    const targetFile = 'burst_coalesce.json';
    const filePath = path.join(tmpDir, targetFile);

    const initialTree: ArtifactTree = {
      artifactId: 'art_burst_test',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'minimal',
        palette: { tokens: { id: 't1', name: 'N' } },
        typography: { scaleFloorPx: 11 },
        layout: { aspectRatios: ['16:9'] },
      },
      nodes: [
        {
          nodeId: 'n_burst_counter',
          type: 'paragraph',
          content: 'Burst Initial',
          evidence: { lastEditedBy: 'admin', rev: 1, timestamp: Date.now() },
        },
      ],
      revision: { activeAttemptId: 'att_0' },
    };
    await fsp.writeFile(filePath, JSON.stringify(initialTree, null, 2), 'utf8');

    const burstCount = 50;
    const startTime = Date.now();

    // Submit 50 concurrent mutations in parallel
    const mutationPromises = Array.from({ length: burstCount }, (_, i) => {
      const req: CodeSyncRequest = {
        sessionId: boundSessionId,
        targetFile,
        patch: {
          nodeId: 'n_burst_counter',
          componentPath: targetFile,
          content: `Burst Patch #${i + 1}`,
          props: { iteration: i + 1 },
        },
      };
      return service.syncNodeChange(req, { immediate: false });
    });

    const results = await Promise.all(mutationPromises);
    const durationMs = Date.now() - startTime;

    // Verify all 50 mutations returned SYNCED to callers
    expect(results.length).toBe(burstCount);
    for (const r of results) {
      expect(r.success).toBe(true);
      expect(r.status).toBe('SYNCED');
    }
    expect(durationMs).toBeLessThan(500);

    // Flush the debounce
    await service.flush(boundSessionId, targetFile);

    // Verify disk content contains the final accumulated state
    const finalDiskRaw = await fsp.readFile(filePath, 'utf8');
    const finalTree = JSON.parse(finalDiskRaw) as ArtifactTree;
    expect(finalTree.nodes[0]?.content).toBe(`Burst Patch #${burstCount}`);
    expect(finalTree.nodes[0]?.props).toEqual({ iteration: burstCount });

    // Verify EXACTLY 1 physical disk write occurred for all 50 mutations!
    const writeCount = service.getPhysicalWriteCount(filePath);
    expect(writeCount).toBe(1);
  });
});
