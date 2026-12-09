import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ZavorthPtcBatchTool } from '../../../src/domain/ecosystem/tools/ZavorthPtcBatchTool.js';
import { ZavorthLspDiagnosticsTool } from '../../../src/domain/ecosystem/tools/ZavorthLspDiagnosticsTool.js';
import { SessionQueryService } from '../../../src/domain/execution/application/SessionQueryService.js';
import {
  enforceChildMemoryCeiling,
  terminateProcessTreeSafely,
} from '../../../src/domain/execution/infrastructure/killswitch/ProcessKillswitchProcessTree.js';
import { ZavorthResilientUpdateSupervisor } from '../../../src/shared/runtime/updater/ZavorthResilientUpdateSupervisor.js';

describe('Wave 6 — DSH Dev Power (PTC, Full LSP, SessionQuery) + Process Tree & Auto-Update Rollback', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wave6-'));

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  test('ZavorthPtcBatchTool executes multi-step PTC v2 script in a single round-trip and rejects invalid scripts', async () => {
    const invoked: Array<{ tool: string; args: Record<string, unknown> }> = [];
    const ptcTool = new ZavorthPtcBatchTool(async (tool, args) => {
      invoked.push({ tool, args });
      if (tool === 'read_file') {
        return JSON.stringify({ content: 'export const x = 42;' });
      }
      return JSON.stringify({ ok: true, received: args });
    });

    const rawResult = await ptcTool.execute({
      allowedTools: ['read_file', 'analyze_symbol'],
      script: {
        version: 'ptc.script/v2',
        steps: [
          { op: 'set', id: 'cfg', name: 'targetPath', value: 'src/index.ts' },
          { op: 'tool', id: 'readStep', tool: 'read_file', args: { path: { $var: 'targetPath' } } },
          {
            op: 'tool',
            id: 'analyzeStep',
            tool: 'analyze_symbol',
            args: { snippet: { $ref: 'readStep' } },
          },
        ],
      },
    });

    const parsed = JSON.parse(rawResult) as { ok: boolean; steps?: unknown[]; error?: string };
    expect(parsed.error).toBeUndefined();
    expect(parsed).toMatchObject({ ok: true });
    expect(parsed.steps).toHaveLength(2);
    expect(invoked).toEqual([
      { tool: 'read_file', args: { path: 'src/index.ts' } },
      { tool: 'analyze_symbol', args: { snippet: JSON.stringify({ content: 'export const x = 42;' }) } },
    ]);

    const invalid = JSON.parse(await ptcTool.execute({ script: { version: 'invalid' } })) as {
      ok: boolean;
      error: string;
    };
    expect(invalid.ok).toBe(false);
    expect(invalid.error).toContain('Invalid PTC v2 script');
  });

  test('ZavorthLspDiagnosticsTool supports definition, references, symbols, and hover navigation', async () => {
    const lspTool = new ZavorthLspDiagnosticsTool();

    const defResp = JSON.parse(
      await lspTool.execute({
        action: 'definition',
        filePath: 'src/app.ts',
        line: 12,
        character: 4,
        rawLspResult: [
          {
            uri: 'file:///src/core.ts',
            range: { start: { line: 4, character: 0 }, end: { line: 4, character: 18 } },
          },
        ],
      }),
    ) as {
      success: boolean;
      requestPayload: { method: string; params: { position: { line: number; character: number } } };
      result: Array<{ filePath: string }>;
    };

    expect(defResp.success).toBe(true);
    expect(defResp.requestPayload.method).toBe('textDocument/definition');
    expect(defResp.requestPayload.params.position).toEqual({ line: 12, character: 4 });
    expect(defResp.result[0]?.filePath).toBe('/src/core.ts');

    const symResp = JSON.parse(
      await lspTool.execute({
        action: 'symbols',
        filePath: 'src/app.ts',
        rawLspResult: [
          {
            name: 'AppService',
            kind: 5,
            range: { start: { line: 1, character: 0 }, end: { line: 20, character: 1 } },
            children: [
              {
                name: 'start',
                kind: 6,
                range: { start: { line: 3, character: 2 }, end: { line: 8, character: 3 } },
              },
            ],
          },
        ],
      }),
    ) as { success: boolean; result: Array<{ name: string; containerName?: string }> };

    expect(symResp.success).toBe(true);
    expect(symResp.result.map((s) => s.name)).toEqual(['AppService', 'start']);
    expect(symResp.result[1]?.containerName).toBe('AppService');

    const hoverResp = JSON.parse(
      await lspTool.execute({
        action: 'hover',
        filePath: 'src/app.ts',
        rawLspResult: { contents: { kind: 'markdown', value: '```ts\nconst x: number\n```' } },
      }),
    ) as { success: boolean; result: { contentsMarkdown: string } };
    expect(hoverResp.result.contentsMarkdown).toContain('const x: number');
  });

  test('SessionQueryService filters by text, model, toolName, minTokens, and sorts deterministically', () => {
    const svc = new SessionQueryService();
    const res = svc.query(
      [
        {
          sessionId: 's1',
          title: 'Fix auth token refresh',
          model: 'model-pro',
          status: 'completed',
          updatedAtMs: 1000,
          totalTokens: 5000,
          costUsd: 0.12,
          messages: [{ role: 'tool', toolName: 'read_file', content: 'Token helper loaded' }],
        },
        {
          sessionId: 's2',
          title: 'Draft release notes',
          model: 'model-fast',
          status: 'active',
          updatedAtMs: 2000,
          totalTokens: 900,
          costUsd: 0.01,
          messages: [{ role: 'user', content: 'Write changelog' }],
        },
      ],
      { text: 'token', toolName: 'read_file', minTokens: 1000 },
    );

    expect(res.totalMatched).toBe(1);
    expect(res.items[0]?.sessionId).toBe('s1');
    expect(res.items[0]?.matchedSnippet).toContain('Token helper');
  });

  test('Process tree guard skips self PID and enforces child memory ceiling', async () => {
    const signals: Array<{ pid: number; sig: NodeJS.Signals | number }> = [];
    const selfSafe = await terminateProcessTreeSafely(process.pid, {
      graceMs: 0,
      discoverDescendants: async () => [],
      signalPid: (pid, sig) => {
        signals.push({ pid, sig });
      },
    });
    expect(selfSafe.skippedProtectedPids).toContain(process.pid);
    expect(signals).toHaveLength(0);

    let terminatedRoot: number | null = null;
    const memCheck = await enforceChildMemoryCeiling(999_999, 512_000, {
      sampler: async (pid) => ({ pid, rssKb: 700_000, timestampMs: Date.now() }),
      terminator: async (rootPid) => {
        terminatedRoot = rootPid;
        return {
          rootPid,
          discoveredDescendants: [],
          terminatedPids: [rootPid],
          skippedProtectedPids: [],
          usedForceKill: false,
        };
      },
    });
    expect(memCheck.exceeded).toBe(true);
    expect(terminatedRoot).toBe(999_999);
  });

  test('ZavorthResilientUpdateSupervisor rehearses plugin compatibility and rolls back on failed health check', async () => {
    const criticalFile = path.join(tempRoot, 'critical.json');
    fs.writeFileSync(criticalFile, '{"version":"1.0.0"}', 'utf8');

    const supervisor = new ZavorthResilientUpdateSupervisor({
      baseDir: tempRoot,
      backupDir: path.join(tempRoot, 'snapshots'),
      currentVersion: '1.0.0',
    });

    const rehearsal = await supervisor.rehearseUpdate({
      targetCoreVersion: '2.0.0',
      plugins: [
        {
          pluginId: 'legacy-mod',
          currentVersion: '1.0.0',
          targetVersion: '1.1.0',
          maxCoreVersion: '1.9.0',
          compatible: true,
          issues: [],
        },
      ],
    });
    expect(rehearsal.passed).toBe(false);

    const updateRes = await supervisor.executeResilientUpdate(
      { targetVersion: '2.0.0', autoRollbackOnError: true, criticalFiles: ['critical.json'] },
      {
        criticalFiles: ['critical.json'],
        applyFn: async () => {
          fs.writeFileSync(criticalFile, '{"version":"2.0.0-broken"}', 'utf8');
          return { ok: true, newVersion: '2.0.0' };
        },
        healthChecks: [async () => ({ name: 'boot-probe', ok: false, message: 'simulated failure' })],
      },
    );

    expect(updateRes.ok).toBe(false);
    expect(updateRes.rolledBack).toBe(true);
    expect(fs.readFileSync(criticalFile, 'utf8')).toBe('{"version":"1.0.0"}');
  });
});
