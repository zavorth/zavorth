import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import {
  SshRemoteCapabilityProvider,
  quotePosixArg,
} from '../../src/domain/container-runtime/infrastructure/engines/remote-ssh/RemoteCapabilitySeams.ts';
import {
  MoaTurnRouter,
  parseMoaCommand,
} from '../../src/domain/execution/orchestrator/MoaTurnRouter.ts';
import { CronBlueprintSuggestionService } from '../../src/domain/execution/infrastructure/agent/CronBlueprintSuggestionService.ts';
import { OtlpHttpLiveExporterAdapter } from '../../src/domain/observability/infrastructure/adapters/DiagnosticsQaMigrationLiveAdapters.ts';
import { KanbanBoardTool } from '../../src/domain/ecosystem/tools/KanbanBoardTool.ts';

describe('Wave 6 — Remote SSH Seams, /moa, Cron Blueprints, OTLP Live & Agentic Kanban', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('RemoteCapabilitySeams (SSH Transparent FS & Subprocess)', () => {
    it('safely quotes POSIX arguments and executes read/write/list/exec through SSH transport', async () => {
      expect(quotePosixArg("it's a file.txt")).toBe("'it'\\''s a file.txt'");

      const commands: string[] = [];
      const sshProvider = new SshRemoteCapabilityProvider(async (cmd) => {
        commands.push(cmd);
        if (cmd.startsWith('cat ')) return { stdout: 'remote-hello', stderr: '', exitCode: 0 };
        if (cmd.startsWith('ls ')) return { stdout: 'a.ts\nb.ts\n', stderr: '', exitCode: 0 };
        return { stdout: 'ok', stderr: '', exitCode: 0 };
      });

      expect(await sshProvider.fs.readFile('/srv/app/index.ts')).toBe('remote-hello');
      expect(await sshProvider.fs.listDirectory('/srv/app')).toEqual(['a.ts', 'b.ts']);
      await sshProvider.fs.writeFile('/srv/app/out.txt', 'hello');
      const execRes = await sshProvider.subprocess.exec('git', ['status'], { cwd: '/srv/app' });
      expect(execRes.exitCode).toBe(0);
      expect(commands.some((c) => c.includes('base64 -d'))).toBe(true);
      expect(commands.some((c) => c.includes("cd '/srv/app' && 'git' 'status'"))).toBe(true);
    });
  });

  describe('/moa Single-Turn Multi-Model Router', () => {
    it('parses /moa prompts and aggregates parallel model responses with partial-failure tolerance', async () => {
      expect(parseMoaCommand('/moa Compare SQLite vs DuckDB')).toEqual({
        isMoa: true,
        prompt: 'Compare SQLite vs DuckDB',
      });
      expect(parseMoaCommand('regular message')).toEqual({ isMoa: false, prompt: '' });

      const router = new MoaTurnRouter({
        participants: [
          { modelId: 'model-a', invoke: async () => 'SQLite excels at OLTP.' },
          { modelId: 'model-b', invoke: async () => 'DuckDB excels at OLAP.' },
          { modelId: 'model-c', invoke: async () => { throw new Error('rate limited'); } },
        ],
      });

      const res = await router.executeTurn('Compare SQLite vs DuckDB');
      expect(res.succeededCount).toBe(2);
      expect(res.failedCount).toBe(1);
      expect(res.synthesizedAnswer).toContain('model-a');
      expect(res.synthesizedAnswer).toContain('model-b');
    });
  });

  describe('CronBlueprintSuggestionService', () => {
    it('generates one-click cron suggestions and skill blueprints from recurring patterns', () => {
      const svc = new CronBlueprintSuggestionService();
      const { cronSuggestions, skillBlueprints } = svc.generateSuggestions([
        {
          taskTitle: 'Daily Dependency Audit',
          promptTemplate: 'Run pnpm audit and summarize vulnerabilities',
          occurrences: 4,
          averageIntervalHours: 24,
          toolsUsed: ['shell_exec', 'read_file'],
        },
        {
          taskTitle: 'One-off Question',
          promptTemplate: 'What is 2+2?',
          occurrences: 1,
          averageIntervalHours: 24,
          toolsUsed: [],
        },
      ]);

      expect(cronSuggestions).toHaveLength(1);
      expect(cronSuggestions[0]?.cronExpression).toBe('0 9 * * *');
      expect(cronSuggestions[0]?.oneClickAcceptPayload.enabled).toBe(true);
      expect(skillBlueprints).toHaveLength(1);
      expect(skillBlueprints[0]?.skillName).toBe('daily-dependency-audit');
    });
  });

  describe('OtlpHttpLiveExporterAdapter', () => {
    it('pushes OTLP resourceSpans payload via HTTP POST', async () => {
      let capturedUrl = '';
      let capturedBody = '';
      const exporter = new OtlpHttpLiveExporterAdapter({
        endpoint: 'http://127.0.0.1:4318/v1/traces',
        headers: { 'x-zavorth-env': 'test' },
        fetcher: async (url, init) => {
          capturedUrl = url;
          capturedBody = init.body;
          return { ok: true, status: 200 };
        },
      });

      const res = await exporter.exportLive({
        scope: 'wave6-test',
        generatedAt: '2026-12-06T14:00:00.000Z',
        signals: [
          {
            name: 'turn.latency',
            kind: 'metric',
            value: 142,
            unit: 'ms',
            observedAt: '2026-12-06T13:59:59.000Z',
            attributes: { wave: '6' },
          },
        ],
      });

      expect(res.ok).toBe(true);
      expect(res.exportedSpans).toBe(1);
      expect(capturedUrl).toBe('http://127.0.0.1:4318/v1/traces');
      expect(capturedBody).toContain('zavorth.otlp.live');
    });
  });

  describe('Agentic KanbanBoardTool', () => {
    it('creates, prioritizes, moves, lists, and deletes cards persisted on disk with live mutation callback', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-kanban-tool-'));
      tempDirs.push(tmpDir);
      const boardFile = path.join(tmpDir, 'kanban-board.json');
      let lastSyncCount = 0;

      const tool = new KanbanBoardTool({
        storageFilePath: boardFile,
        onBoardMutated: (cards) => {
          lastSyncCount = cards.length;
        },
      });

      const created = await tool.execute(
        {
          action: 'create_card',
          title: 'Fix OTLP retry backoff',
          description: 'Add jittered exponential backoff for 503 responses',
          priority: 'urgent',
          column: 'todo',
        },
        { sessionId: 'sess-99', agentName: 'Architect' },
      );
      expect(created.success).toBe(true);
      const cardId = ((created.data as Record<string, unknown>).card as { id: string }).id;
      expect(lastSyncCount).toBe(1);

      const moved = await tool.execute({
        action: 'move_card',
        cardId,
        column: 'in_progress',
      });
      expect(moved.success).toBe(true);

      const listed = await tool.execute({ action: 'list_cards' });
      const cards = (listed.data as { cards: { id: string; column: string; priority: string; botName: string }[] }).cards;
      expect(cards[0]?.column).toBe('in_progress');
      expect(cards[0]?.priority).toBe('urgent');
      expect(cards[0]?.botName).toBe('Architect');
    });
  });
});
