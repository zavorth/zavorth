import { describe, expect, it } from 'vitest';
import {
  renderCliCommandPalette,
  renderCliHudBar,
  renderSubagentTree,
  renderTerminalDiff,
  searchCliCommandPalette,
  stripAnsi,
  visibleLength,
} from '../../../src/presentation/cli/v2/index.js';

describe('Zavorth CLI v2 renderers', () => {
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

  it('filters and renders the CLI v2 command palette accurately', () => {
    const matches = searchCliCommandPalette('/for');
    expect(matches.map((m) => m.command)).toContain('/forge');

    const emptyMsg = renderCliCommandPalette('nonexistent-xyz', {
      width: 80,
      colorEnabled: false,
      unicodeEnabled: true,
    });
    expect(emptyMsg).toContain('No commands matching');
  });
});
