import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  renderCliCommandPalette,
  renderCliHudBar,
  renderSubagentTree,
  renderTerminalDiff,
  runWorkspaceCliCommand,
  searchCliCommandPalette,
  stripAnsi,
  visibleLength,
} from '../../../src/presentation/cli/workspace/index.js';
import { ZavorthHandoffEnvelopeService } from '../../../src/application/services/ZavorthHandoffEnvelopeService.ts';

describe('Workspace CLI renderers', () => {
  it('renders Coordinator + parallel subagents tree with Unicode and clean NO_COLOR fallback', () => {
    const tree = renderSubagentTree(
      [
        {
          id: 'coord',
          name: 'Coordinator',
          role: 'orchestrator',
          status: 'success',
          durationMs: 1420,
          children: [
            {
              id: 'sub-1',
              name: 'Arelik',
              role: 'researcher',
              status: 'success',
              durationMs: 640,
              tools: [{ name: 'read_file', summary: 'src/zavorth-cli.ts', durationMs: 18, status: 'success' }],
            },
            {
              id: 'sub-2',
              name: 'Selik',
              role: 'security',
              status: 'running',
            },
          ],
        },
      ],
      { width: 100, colorEnabled: false, unicodeEnabled: true },
    );

    expect(tree).toContain('╰─ ✓ Coordinator');
    expect(tree).toContain('Arelik');
    expect(tree).toContain('read_file');
    expect(tree).toContain('● Selik');
    expect(tree).toBe(stripAnsi(tree));
  });

  it('renders inline unified diff with line numbers and enforces maxLines truncation', () => {
    const bigDiff = [
      'diff --git a/src/cli.ts b/src/cli.ts',
      '--- a/src/cli.ts',
      '+++ b/src/cli.ts',
      '@@ -1,2 +1,14 @@',
      '-const oldMode = true;',
      ...Array.from({ length: 14 }, (_, i) => `+const line${i} = ${i};`),
    ].join('\n');

    const rendered = renderTerminalDiff(bigDiff, {
      maxLines: 10,
      capabilities: { width: 90, colorEnabled: false, unicodeEnabled: true },
    });

    expect(rendered).toContain('src/cli.ts  +14 -1');
    expect(rendered).toContain('more lines hidden');
    expect(renderTerminalDiff('plain non-diff text')).toBe('');
  });

  it('renders context HUD cleanly and elides optional segments on narrow 48-col terminals', () => {
    const wide = renderCliHudBar(
      {
        model: 'local-sovereign-v2',
        branch: 'main',
        mode: 'auto',
        contextUsagePercent: 48,
        activeAgents: 3,
        sessionCostUsd: 0.0042,
      },
      { width: 110, colorEnabled: false, unicodeEnabled: true },
    );
    expect(wide).toContain('git:main');
    expect(wide).toContain('48%');
    expect(wide).toContain('3 active');

    const narrow = renderCliHudBar(
      {
        model: 'local-sovereign-v2',
        branch: 'feature/very-long-branch-name',
        mode: 'auto',
        contextUsagePercent: 120,
        activeAgents: 3,
      },
      { width: 48, colorEnabled: false, unicodeEnabled: false },
    );
    expect(narrow).toContain('100%');
    expect(visibleLength(narrow)).toBeLessThanOrEqual(52);
  });

  it('filters and renders the workspace CLI command palette including /search and /worktree', () => {
    const matches = searchCliCommandPalette('/for');
    expect(matches.map((m) => m.command)).toContain('/forge');
    expect(searchCliCommandPalette('/sea').map((m) => m.command)).toContain('/search');
    expect(searchCliCommandPalette('/work').map((m) => m.command)).toContain('/worktree');

    const emptyMsg = renderCliCommandPalette('nonexistent-xyz', {
      width: 80,
      colorEnabled: false,
      unicodeEnabled: true,
    });
    expect(emptyMsg).toContain('No commands matching');
  });

  it('executes workspace CLI search --json and worktree list --json cleanly', async () => {
    const chunks: string[] = [];
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      chunks.push(String(chunk));
      return true;
    });
    try {
      const searchExit = await runWorkspaceCliCommand('search', ['--json', '--limit', '3']);
      expect(searchExit).toBe(0);
      const searchJsonChunk = chunks[chunks.length - 1] ?? '';
      const searchParsed = JSON.parse(searchJsonChunk) as { safety: { llmUsed: boolean }; hits: unknown[] };
      expect(searchParsed.safety.llmUsed).toBe(false);
      expect(Array.isArray(searchParsed.hits)).toBe(true);

      chunks.length = 0;
      const wtExit = await runWorkspaceCliCommand('worktree', ['list', '--json']);
      expect(wtExit).toBe(0);
      const wtJsonChunk = chunks[chunks.length - 1] ?? '';
      const wtParsed = JSON.parse(wtJsonChunk) as { ok: boolean; worktrees: unknown[] };
      expect(wtParsed.ok).toBe(true);
      expect(Array.isArray(wtParsed.worktrees)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('persists and reloads approved compaction handoff envelopes idempotently', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-handoff-'));
    try {
      const service = new ZavorthHandoffEnvelopeService();
      const envelope = service.buildEnvelope({
        sessionId: 'sess-wave1',
        workspace: tmpDir,
        operator: 'tester',
        objective: 'Verify durable handoff persistence',
      });
      const savedPath = service.persistApprovedEnvelope('sess-wave1', envelope, tmpDir);
      expect(fs.existsSync(savedPath)).toBe(true);
      // Second call is idempotent
      service.persistApprovedEnvelope('sess-wave1', envelope, tmpDir);
      const loaded = service.loadPersistedEnvelope('sess-wave1', tmpDir);
      expect(loaded?.envelopeId).toBe(envelope.envelopeId);
      expect(service.loadPersistedEnvelope('missing-session', tmpDir)).toBeNull();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
