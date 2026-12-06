import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import {
  PtcRpcWorkerRuntime,
  type InspectableValueSummary,
} from '../../src/domain/execution/infrastructure/PtcRpcWorkerRuntime.ts';
import { ShadowCheckpointStoreService } from '../../src/domain/workspace/snapshot/ShadowCheckpointStoreService.ts';
import { TurnDeliverablesService } from '../../src/domain/workspace/snapshot/TurnDeliverablesService.ts';
import {
  ZavorthLspBridgeService,
  type LspDiagnostic,
} from '../../src/domain/providers/lsp/ZavorthLspBridgeService.ts';
import { SessionCheckpointRecoveryService } from '../../src/shared/infrastructure/storage/SessionCheckpointRecoveryService.ts';
import {
  BoundedFreshLoopRunner,
  boundHandoffText,
} from '../../src/domain/execution/orchestrator/BoundedFreshLoopRunner.ts';

describe('Wave 5 — Agent Harness & Engineering Reliability', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('PtcRpcWorkerRuntime (Isolated Worker + RPC + Opaque Handles)', () => {
    it('executes code in an isolated worker, calls host tools via RPC, persists REPL state, and returns opaque handles for large payloads', async () => {
      const runtime = new PtcRpcWorkerRuntime({
        opaqueThresholdBytes: 128,
        toolCaller: {
          async callTool(toolName, args) {
            if (toolName === 'fetch_metrics') {
              return { count: Number(args.multiplier ?? 1) * 10, payload: 'X'.repeat(500) };
            }
            throw new Error(`Unknown tool: ${toolName}`);
          },
        },
      });

      try {
        const step1 = await runtime.executeCode(`
          const data = await callTool('fetch_metrics', { multiplier: 4 });
          state.savedCount = data.count;
          return data;
        `);
        expect(step1.ok).toBe(true);
        const summary = step1.output as InspectableValueSummary;
        expect(summary.kind).toBe('inspectable_ref');
        expect(summary.byteSize).toBeGreaterThan(128);

        const step2 = await runtime.executeCode(`
          const full = inspectHandle(${JSON.stringify(summary.handleId)});
          return { savedCount: state.savedCount, payloadLen: full.payload.length };
        `);
        expect(step2.ok).toBe(true);
        expect(step2.output).toEqual({ savedCount: 40, payloadLen: 500 });
      } finally {
        await runtime.dispose();
      }
    });
  });

  describe('TurnDeliverablesService + ShadowCheckpointStoreService', () => {
    it('tracks per-turn diffs, rolls back modified files cleanly, and prunes old turns', () => {
      const tmpProject = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-turn-proj-'));
      const tmpStore = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-turn-store-'));
      tempDirs.push(tmpProject, tmpStore);

      const fileA = path.join(tmpProject, 'app.ts');
      fs.writeFileSync(fileA, 'export const version = 1;\n', 'utf8');

      const checkpointStore = new ShadowCheckpointStoreService({
        projectRoot: tmpProject,
        storeRoot: tmpStore,
      });
      const deliverables = new TurnDeliverablesService(checkpointStore);

      deliverables.beginTurn('turn-1', [fileA], 'Bump version');
      fs.writeFileSync(fileA, 'export const version = 2;\n', 'utf8');
      const finalized = deliverables.finalizeTurn('turn-1');
      expect(finalized.diffs).toHaveLength(1);
      expect(finalized.diffs[0]?.status).toBe('modified');

      const rollback = deliverables.rollbackTurn('turn-1');
      expect(rollback.success).toBe(true);
      expect(fs.readFileSync(fileA, 'utf8')).toBe('export const version = 1;\n');

      deliverables.beginTurn('turn-2', [fileA], 'Second turn');
      deliverables.beginTurn('turn-3', [fileA], 'Third turn');
      const pruned = deliverables.pruneOldTurns(1);
      expect(pruned).toEqual(['turn-1', 'turn-2']);
      expect(deliverables.listDeliverables()).toHaveLength(1);
    });
  });

  describe('ZavorthLspBridgeService Baseline Delta', () => {
    it('isolates newly introduced and resolved diagnostics against the pre-edit baseline', () => {
      const lsp = new ZavorthLspBridgeService();
      const preexisting: LspDiagnostic = {
        filePath: 'src/a.ts',
        range: { start: { line: 1, character: 0 }, end: { line: 1, character: 5 } },
        severity: 'WARNING',
        message: 'Unused variable x',
        code: 'TS6133',
      };
      const fixed: LspDiagnostic = {
        filePath: 'src/a.ts',
        range: { start: { line: 4, character: 2 }, end: { line: 4, character: 8 } },
        severity: 'ERROR',
        message: 'Missing return type',
        code: 'TS7010',
      };
      const newlyAdded: LspDiagnostic = {
        filePath: 'src/a.ts',
        range: { start: { line: 9, character: 0 }, end: { line: 9, character: 4 } },
        severity: 'ERROR',
        message: 'Cannot find name foo',
        code: 'TS2304',
      };

      lsp.snapshotBaseline('edit-1', [preexisting, fixed]);
      const delta = lsp.diffDiagnostics('edit-1', [preexisting, newlyAdded]);
      expect(delta.introduced).toEqual([newlyAdded]);
      expect(delta.resolved).toEqual([fixed]);
      expect(delta.unchanged).toEqual([preexisting]);
    });
  });

  describe('SessionCheckpointRecoveryService.repairInterruptedToolTree', () => {
    it('synthesizes TOOL_NOT_STARTED and TOOL_OUTCOME_UNKNOWN for dangling tool calls', () => {
      const repairs = SessionCheckpointRecoveryService.repairInterruptedToolTree([
        { toolCallId: 'c1', toolName: 'read_file', phase: 'planned' },
        { toolCallId: 'c1', toolName: 'read_file', phase: 'started' },
        { toolCallId: 'c1', toolName: 'read_file', phase: 'completed' },
        { toolCallId: 'c2', toolName: 'shell_exec', phase: 'planned' },
        { toolCallId: 'c2', toolName: 'shell_exec', phase: 'started' },
        { toolCallId: 'c3', toolName: 'write_file', phase: 'planned' },
      ]);

      expect(repairs).toEqual([
        { toolCallId: 'c2', toolName: 'shell_exec', syntheticStatus: 'TOOL_OUTCOME_UNKNOWN' },
        { toolCallId: 'c3', toolName: 'write_file', syntheticStatus: 'TOOL_NOT_STARTED' },
      ]);
    });
  });

  describe('BoundedFreshLoopRunner', () => {
    it('runs bounded fresh-context iterations with character-budgeted handoffs', async () => {
      expect(boundHandoffText('short', 50)).toEqual({ text: 'short', truncated: false });
      expect(boundHandoffText('A'.repeat(200), 60).truncated).toBe(true);

      const runner = new BoundedFreshLoopRunner();
      const report = await runner.run({
        goal: 'Refactor module safely',
        maxIterations: 5,
        maxHandoffChars: 80,
        executeStep: async ({ iteration, previousHandoff }) => {
          if (iteration === 1) {
            expect(previousHandoff).toBeNull();
            return {
              done: false,
              handoffSummary: 'Step 1 completed: ' + 'detail '.repeat(30),
              artifacts: ['plan.md'],
            };
          }
          expect(previousHandoff?.length).toBeLessThanOrEqual(80);
          return {
            done: true,
            handoffSummary: 'All verifications passed.',
            artifacts: ['module.ts'],
          };
        },
      });

      expect(report.completed).toBe(true);
      expect(report.iterationsRun).toBe(2);
      expect(report.truncatedHandoffs).toBe(1);
      expect(report.artifacts).toEqual(['plan.md', 'module.ts']);
    });
  });
});
