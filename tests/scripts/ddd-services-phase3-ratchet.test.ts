import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: src/services/ must contain ONLY the localization application
 * services and root-level services pending Phase 4 migration. All organized
 * subdirectories have been dissolved into their correct domain contexts.
 *
 * If this test fails, someone created a new subdirectory inside src/services/
 * instead of placing the service in the correct domain context.
 */
const DISSOLVED_SUBDIRS = [
  'plugins', 'design', 'voice', 'experience', 'media', 'surface',
  'learned-knowledge', 'graph', 'connection', 'browser',
  'system-supervisor-smoke', 'product-observability', 'operations-health', 'diagnostics',
  'mission', 'execution', 'codex-remote-sidecar', 'computer-use-watch-mode',
  'supervised-execution', 'supervision', 'terminal', 'diff',
  'desktop-bridge', 'studio', 'tui', 'ui-extensions',
  'web-app-surface-route', 'web-app-conversation-helpers', 'canvas', 'canvas-workspace-helpers',
  'preview', 'editor',
  'file-delivery', 'workspace-routing-advisor', 'snapshot', 'sharing', 'migration', 'kanban', 'queue',
  'agent-smartness', 'replay-learning-control-plane', 'eval-control-plane', 'evaluation', 'benchmark',
  'skills', 'experience-skill-learning', 'catalog', 'search', 'tools', 'mcp',
  'package-manifests', 'capability', 'capability-lifecycle', 'platform-capability', 'platform-action', 'selection',
  'providers', 'lsp',
  'honesty',
  'session', 'progress', 'transcripts',
  'collab', 'autonomous-partner', 'onboarding', 'sales', 'pricing', 'user-model',
  'zavorth-gateway-control-socket', 'zavorth-bridge-prompt',
  'bus', 'distributed', 'distributed-runtime', 'compression',
  'workflow', 'workflow-run', 'compose', 'resident',
  'reach', 'review', 'presence', 'hooks',
  'maintenance', 'introspection', 'evolution', 'documentation', 'selfconfig',
  'hardware-action-plane-helpers', 'runtime-state-bus-helpers', 'diagram',
] as const;

const ALLOWED_SUBDIRS = ['localization'] as const;

describe('DDD: all service subdirectories dissolved into domain contexts', () => {
  it('never recreates a dissolved subdirectory inside src/services/', () => {
    const violations: string[] = [];
    for (const dir of DISSOLVED_SUBDIRS) {
      const tracked = execSync(
        `git ls-files -- "src/services/${dir}/"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      if (tracked.length > 0) {
        violations.push(`src/services/${dir}/ has ${tracked.split('\n').length} files`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('allows only the localization subdirectory to remain', () => {
    const tracked = execSync(
      'git ls-files -- "src/services/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    const dirs = tracked
      .split('\n')
      .filter(Boolean)
      .map((line) => line.replace('src/services/', '').split('/')[0])
      .filter((name) => name.endsWith('.ts') === false)
      .filter((name, idx, arr) => arr.indexOf(name) === idx)
      .sort();
    const unexpected = dirs.filter((d) => !ALLOWED_SUBDIRS.includes(d as typeof ALLOWED_SUBDIRS[number]));
    expect(unexpected).toEqual([]);
  });

  it('keeps src/services/ file count shrinking (ratchet: max 995)', () => {
    const tracked = execSync(
      'git ls-files -- "src/services/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    const count = tracked.split('\n').filter(Boolean).length;
    expect(count).toBeLessThanOrEqual(995);
  });
});
