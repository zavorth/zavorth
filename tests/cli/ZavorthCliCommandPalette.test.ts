import {
  getPaletteEntries,
  registerPaletteEntry,
  resetPaletteCatalog,
  searchPalette,
  syncTerminalCommandsIntoPalette,
} from '../../src/presentation/cli/palette/ZavorthCliCommandPaletteService';
import { fuzzySearchPalette } from '../../src/presentation/cli/palette/ZavorthPaletteFuzzyMatcher';
import type { ZavorthPaletteEntry } from '../../src/presentation/cli/palette/ZavorthPaletteEntry';
import {
  applyZavorthCliTheme,
  getActiveZavorthCliTheme,
  listZavorthCliThemes,
} from '../../src/presentation/cli/theme/ZavorthThemeRegistry';
import { renderThemeApplied, renderThemeList } from '../../src/presentation/cli/theme/ZavorthThemeRenderer';
import { buildStatusLineSnapshot } from '../../src/presentation/cli/status/ZavorthStatusLineService';
import { renderStatusLine } from '../../src/presentation/cli/status/ZavorthStatusLineRenderer';
import {
  createPagerState,
  pagerApplyCommand,
  pagerCurrentPage,
  pagerNextMatch,
  pagerPreviousMatch,
  pagerScrollBottom,
  pagerScrollDown,
  pagerScrollPageDown,
  pagerScrollPageUp,
  pagerScrollTop,
  pagerScrollUp,
  pagerSetQuery,
  pagerTotalPages,
  pagerVisibleLines,
} from '../../src/presentation/cli/pager/ZavorthPagerService';
import { filterWorkspaceTreeByQuery } from '../../src/presentation/cli/components/TerminalWorkspaceTree';

describe('Zavorth CLI workspace tree fuzzy filter', () => {
  const nodes = [
    { name: 'README.md', relativePath: 'README.md', directory: false, badge: ' ' as const, depth: 0, children: [] },
    { name: 'index.ts', relativePath: 'src/index.ts', directory: false, badge: 'M' as const, depth: 1, children: [] },
    { name: 'cli', relativePath: 'src/presentation/cli/', directory: true, badge: ' ' as const, depth: 1, children: [] },
    { name: 'theme.ts', relativePath: 'src/presentation/cli//theme.ts', directory: false, badge: ' ' as const, depth: 2, children: [] },
  ];

  it('returns all nodes for an empty query', () => {
    expect(filterWorkspaceTreeByQuery(nodes, '')).toHaveLength(4);
    expect(filterWorkspaceTreeByQuery(nodes, '   ')).toHaveLength(4);
  });

  it('matches by substring in name or path', () => {
    const result = filterWorkspaceTreeByQuery(nodes, 'theme');
    expect(result).toHaveLength(1);
    expect(result[0].relativePath).toBe('src/presentation/cli//theme.ts');
    expect(filterWorkspaceTreeByQuery(nodes, 'src/')).toHaveLength(3);
  });

  it('matches fuzzy sub-sequences across the path', () => {
    const result = filterWorkspaceTreeByQuery(nodes, 'scthm');
    expect(result.map((node) => node.relativePath)).toContain('src/presentation/cli//theme.ts');
  });

  it('returns empty when nothing matches', () => {
    expect(filterWorkspaceTreeByQuery(nodes, 'zzz')).toHaveLength(0);
  });
});

const terminalEntry = (id: string): ZavorthPaletteEntry => ({
  id,
  command: `cmd-${id}`,
  title: `Command ${id}`,
  category: 'Test',
  keywords: ['test'],
  invoke: () => undefined,
});

describe('Zavorth CLI command palette service', () => {
  afterEach(() => {
    resetPaletteCatalog();
  });

  it('exposes the default command catalog', () => {
    const entries = getPaletteEntries();
    expect(entries.length).toBeGreaterThan(30);
    const commands = entries.map((entry) => entry.command);
    expect(commands).toEqual(expect.arrayContaining(['help', 'theme', 'palette', 'quit', 'doctor']));
  });

  it('syncs terminal shell commands into the catalog exactly once', () => {
    syncTerminalCommandsIntoPalette();
    const first = getPaletteEntries().length;
    syncTerminalCommandsIntoPalette();
    const second = getPaletteEntries().length;
    expect(first).toBe(second);
    const commands = getPaletteEntries().map((entry) => entry.command);
    expect(commands).toEqual(expect.arrayContaining(['/approvals', '/diffs', '/tasks']));
  });

  it('finds exact matches above prefix and fuzzy matches', () => {
    const results = searchPalette('theme');
    expect(results[0].entry.command).toBe('theme');
    expect(results[0].score).toBeGreaterThanOrEqual(700);
  });

  it('matches fuzzy sub-sequences for typo-tolerant search', () => {
    const results = searchPalette('wrksp');
    const commands = results.map((result) => result.entry.command);
    expect(commands).toContain('workspace status');
  });

  it('registers custom entries without duplicating ids', () => {
    registerPaletteEntry(terminalEntry('custom-1'));
    registerPaletteEntry(terminalEntry('custom-1'));
    const matches = searchPalette('cmd-custom-1');
    expect(matches).toHaveLength(1);
  });
});

describe('Zavorth CLI palette fuzzy matcher', () => {
  const entries: ZavorthPaletteEntry[] = [
    terminalEntry('alpha'),
    { ...terminalEntry('beta'), command: 'beta', title: 'Beta title' },
    { ...terminalEntry('gamma'), command: 'gamma', title: 'Gamma', keywords: ['gama', 'gr'] },
  ];

  it('ranks exact command matches first', () => {
    const results = fuzzySearchPalette(entries, 'beta');
    expect(results[0].entry.command).toBe('beta');
  });

  it('returns empty for non-matching queries', () => {
    expect(fuzzySearchPalette(entries, 'zzz')).toHaveLength(0);
  });

  it('surfaces suggested entries on empty query', () => {
    const suggested: ZavorthPaletteEntry[] = [
      { ...terminalEntry('sug'), suggested: true },
    ];
    const results = fuzzySearchPalette([...entries, ...suggested], '');
    expect(results[0].entry.suggested).toBe(true);
  });
});

describe('Zavorth CLI theme registry', () => {
  it('lists multiple selectable themes', () => {
    const themes = listZavorthCliThemes();
    expect(themes.length).toBeGreaterThanOrEqual(5);
    expect(themes.map((theme) => theme.id)).toEqual(
      expect.arrayContaining(['zavorth-brand', 'ocean', 'ember', 'violet', 'monochrome', 'daylight']),
    );
  });

  it('applies and persists a theme selection', () => {
    const applied = applyZavorthCliTheme('ocean');
    expect(applied?.id).toBe('ocean');
    expect(getActiveZavorthCliTheme().id).toBe('ocean');
    applyZavorthCliTheme('zavorth-brand');
    expect(getActiveZavorthCliTheme().id).toBe('zavorth-brand');
  });

  it('rejects unknown themes with null', () => {
    expect(applyZavorthCliTheme('no-such-theme')).toBeNull();
  });

  it('renders the theme list with previews', () => {
    const list = renderThemeList();
    expect(list).toContain('Zavorth CLI Themes');
    expect(list).toContain('zavorth-brand');
    expect(renderThemeApplied('violet')).toContain('Theme applied');
    expect(renderThemeApplied('bogus')).toContain('Unknown theme');
  });
});

describe('Zavorth CLI status line', () => {
  it('builds a status snapshot with all core segments', () => {
    const snapshot = buildStatusLineSnapshot({
      providerLabel: 'nvidia',
      modelLabel: 'nemotron-3',
      mode: 'daily',
      workspace: 'C:/DEV WORKSPACE/Projetos/Zavorth',
      sessionId: 'session-42',
      activeRun: true,
    });
    const keys = snapshot.segments.map((segment) => segment.key);
    expect(keys).toEqual(expect.arrayContaining(['mode', 'provider', 'run', 'workspace', 'session']));
  });

  it('renders a single-line status bar without ANSI in plain mode', () => {
    const snapshot = buildStatusLineSnapshot({
      providerLabel: 'x',
      modelLabel: 'y',
      workspace: 'C:/workspaces/demo-app',
      sessionId: 'session-1',
    });
    const line = renderStatusLine(snapshot, 120);
    expect(line).toContain('model x/y');
    // eslint-disable-next-line no-control-regex
    expect(line.replace(/\u001b\[[0-9;]*m/g, '').length).toBeGreaterThan(10);
  });
});

describe('Zavorth CLI universal pager', () => {
  const lines = Array.from({ length: 100 }, (_, i) => `line-${i + 1}`);

  it('creates a pager state anchored at the top', () => {
    const state = createPagerState(lines, 10);
    expect(state.topLine).toBe(0);
    expect(pagerVisibleLines(state)).toHaveLength(10);
    expect(pagerVisibleLines(state)[0]).toBe('line-1');
  });

  it('scrolls by line, page and to the extremes', () => {
    let state = createPagerState(lines, 10);
    state = pagerScrollDown(state, 5);
    expect(state.topLine).toBe(5);
    state = pagerScrollPageDown(state);
    expect(state.topLine).toBe(15);
    state = pagerScrollPageUp(state);
    expect(state.topLine).toBe(5);
    state = pagerScrollTop(state);
    expect(state.topLine).toBe(0);
    state = pagerScrollBottom(state);
    expect(state.topLine).toBe(90);
    state = pagerScrollUp(state, 10);
    expect(state.topLine).toBe(80);
  });

  it('clamps scrolling beyond the buffer bounds', () => {
    const state = pagerScrollDown(createPagerState(lines, 10), 999);
    expect(state.topLine).toBe(90);
    const clampedTop = pagerScrollUp(state, 999);
    expect(clampedTop.topLine).toBe(0);
  });

  it('reports page counters', () => {
    const state = createPagerState(lines, 10);
    expect(pagerTotalPages(state)).toBe(10);
    expect(pagerCurrentPage(state)).toBe(1);
    const lastPage = pagerScrollBottom(state);
    expect(pagerCurrentPage(lastPage)).toBe(10);
  });

  it('searches and jumps between matches', () => {
    const searchLines = ['alpha', 'beta', 'alpha', 'gamma', 'alpha'];
    let state = createPagerState(searchLines, 2);
    state = pagerSetQuery(state, 'alpha');
    expect(state.topLine).toBe(0);
    state = pagerNextMatch(state);
    expect(state.topLine).toBe(2);
    state = pagerNextMatch(state);
    expect(state.topLine).toBe(4);
    state = pagerPreviousMatch(state);
    expect(state.topLine).toBe(2);
  });

  it('applies keyboard-style commands', () => {
    let state = createPagerState(lines, 10);
    state = pagerApplyCommand(state, 'down');
    expect(state.topLine).toBe(1);
    state = pagerApplyCommand(state, 'j');
    expect(state.topLine).toBe(2);
    state = pagerApplyCommand(state, 'pgdn');
    expect(state.topLine).toBe(12);
    state = pagerApplyCommand(state, 'g');
    expect(state.topLine).toBe(0);
    state = pagerApplyCommand(state, 'end');
    expect(state.topLine).toBe(90);
    state = pagerApplyCommand(state, 'unknown');
    expect(state.topLine).toBe(90);
  });
});