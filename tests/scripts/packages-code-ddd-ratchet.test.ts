import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: packages/code/ must maintain DDD micro-context structure.
 * No new micro-context directories may be created at the top level of
 * packages/code/cli/src/ - files must belong to existing domain contexts.
 *
 * If this test fails, someone created a new micro-context. The fix is to
 * place the file in the correct parent context instead.
 */
const FORBIDDEN_MICRO_CONTEXTS = [
  'packages/code/cli/src/actor/',
  'packages/code/cli/src/agent/',
  'packages/code/cli/src/auth/',
  'packages/code/cli/src/bus/',
  'packages/code/cli/src/cli/',
  'packages/code/cli/src/config/',
  'packages/code/cli/src/control-plane/',
  'packages/code/cli/src/cron/',
  'packages/code/cli/src/effect/',
  'packages/code/cli/src/env/',
  'packages/code/cli/src/file/',
  'packages/code/cli/src/flag/',
  'packages/code/cli/src/format/',
  'packages/code/cli/src/git/',
  'packages/code/cli/src/global/',
  'packages/code/cli/src/history/',
  'packages/code/cli/src/id/',
  'packages/code/cli/src/ide/',
  'packages/code/cli/src/inbox/',
  'packages/code/cli/src/installation/',
  'packages/code/cli/src/lsp/',
  'packages/code/cli/src/mcp/',
  'packages/code/cli/src/memory/',
  'packages/code/cli/src/metrics/',
  'packages/code/cli/src/npm/',
  'packages/code/cli/src/patch/',
  'packages/code/cli/src/permission/',
  'packages/code/cli/src/plugin/',
  'packages/code/cli/src/project/',
  'packages/code/cli/src/provider/',
  'packages/code/cli/src/pty/',
  'packages/code/cli/src/question/',
  'packages/code/cli/src/server/',
  'packages/code/cli/src/session/',
  'packages/code/cli/src/share/',
  'packages/code/cli/src/shell/',
  'packages/code/cli/src/skill/',
  'packages/code/cli/src/snapshot/',
  'packages/code/cli/src/storage/',
  'packages/code/cli/src/sync/',
  'packages/code/cli/src/task/',
  'packages/code/cli/src/team/',
  'packages/code/cli/src/tool/',
  'packages/code/cli/src/util/',
  'packages/code/cli/src/workflow/',
  'packages/code/cli/src/worktree/',
];

describe('DDD: packages/code micro-contexts never grow unchecked', () => {
  it('never creates new top-level micro-context directories', () => {
    const tracked = execSync(
      'git ls-files -- "packages/code/cli/src/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();

    const topLevelDirs = tracked
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const rel = line.replace('packages/code/cli/src/', '');
        const parts = rel.split('/');
        return parts.length > 1 ? parts[0] : null;
      })
      .filter((d): d is string => d !== null && !d.endsWith('.ts') && !d.endsWith('.d.ts'))
      .filter((name, idx, arr) => arr.indexOf(name) === idx)
      .sort();

    // These are the allowed top-level domain contexts in packages/code
    const ALLOWED_CONTEXTS = new Set([
      'account', 'acp', 'actor', 'agent', 'auth', 'bus', 'cli', 'command',
      'config', 'control-plane', 'cron', 'effect', 'env', 'file', 'flag',
      'format', 'git', 'global', 'history', 'id', 'ide', 'inbox', 'installation',
      'lsp', 'mcp', 'memory', 'metrics', 'npm', 'patch', 'permission', 'plugin',
      'project', 'provider', 'pty', 'question', 'server', 'session', 'share',
      'shell', 'skill', 'snapshot', 'storage', 'sync', 'task', 'team', 'tool',
      'util', 'workflow', 'worktree', 'script', 'vendor-modules.d.ts', 'node.ts',
      'index.ts', 'temporary.ts', 'sql.d.ts', 'npmcli-config.d.ts', 'parsers-config.ts',
      'audio.d.ts', 'acp.d.ts'
    ]);

    const violations = topLevelDirs.filter((dir) => !ALLOWED_CONTEXTS.has(dir));
    expect(violations).toEqual([]);
  });

  it('keeps packages/code/cli/src/ domain contexts coherent', () => {
    // Verify key files exist in their expected domain contexts
    const expectedFiles = [
      'packages/code/cli/src/cli/bootstrap.ts',
      'packages/code/cli/src/cli/error.ts',
      'packages/code/cli/src/command/index.ts',
      'packages/code/cli/src/project/instance.ts',
      'packages/code/cli/src/session/checkpoint.ts',
    ];

    const violations: string[] = [];
    for (const file of expectedFiles) {
      const tracked = execSync(
        `git ls-files -- "${file}"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      if (tracked.length === 0) {
        violations.push(`Expected ${file} to be tracked`);
      }
    }
    expect(violations).toEqual([]);
  });
});