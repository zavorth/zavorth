import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import {
  badgeForPath,
  buildWorkspaceTree,
  flattenWorkspaceTree,
  parseGitPorcelain,
  renderWorkspaceTree,
} from '../../../src/presentation/cli/components/TerminalWorkspaceTree.js';

describe('parseGitPorcelain', () => {
  it('parses staged, modified, deleted and untracked entries', () => {
    const badges = parseGitPorcelain('M  src/a.ts\nA  src/b.ts\n D src/c.ts\n?? new.txt\n');
    expect(badges.get(['src', 'a.ts'].join(sep))).toBe('M');
    expect([...badges.values()]).toEqual(expect.arrayContaining(['M', 'A', 'D', '?']));
  });

  it('returns empty for blank output', () => {
    expect(parseGitPorcelain('').size).toBe(0);
  });
});

describe('badgeForPath', () => {
  it('bubbles child badges to parent directories', () => {
    const badges = new Map([[['src', 'nested', 'file.ts'].join(sep), 'M' as const]]);
    expect(badgeForPath('src', badges)).toBe('M');
    expect(badgeForPath('other', badges)).toBe(' ');
  });
});

describe('buildWorkspaceTree', () => {
  const root = mkdtempSync(join(tmpdir(), 'zv-tree-'));
  beforeAll(() => {
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'a.ts'), 'a');
    writeFileSync(join(root, 'readme.md'), 'r');
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('lists files with depths and renders selection', () => {
    const snapshot = buildWorkspaceTree(root);
    const flat = flattenWorkspaceTree(snapshot.nodes);
    expect(flat.length).toBeGreaterThanOrEqual(3);
    expect(snapshot.truncated).toBe(false);
    const rendered = renderWorkspaceTree(snapshot, 0);
    expect(rendered).toContain('▶');
    expect(rendered).toContain('readme.md');
  });

  it('truncates beyond maxFiles', () => {
    const snapshot = buildWorkspaceTree(root, { maxFiles: 1 });
    expect(snapshot.truncated).toBe(true);
  });

  it('survives unreadable roots', () => {
    const snapshot = buildWorkspaceTree(join(root, 'missing'));
    expect(snapshot.nodes).toEqual([]);
  });
});
