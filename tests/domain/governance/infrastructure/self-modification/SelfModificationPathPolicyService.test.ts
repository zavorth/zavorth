import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { logger } from '../../../../../src/logger.js';
import {
  SelfModificationPathPolicyService,
  matchGlob,
} from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationPathPolicyService';

const linkType: 'junction' | 'dir' = process.platform === 'win32' ? 'junction' : 'dir';

function createLink(target: string, linkPath: string): void {
  fs.symlinkSync(target, linkPath, linkType);
}

function canCreateLinks(): boolean {
  const probeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-link-probe-'));
  try {
    fs.mkdirSync(path.join(probeRoot, 'target'));
    createLink(path.join(probeRoot, 'target'), path.join(probeRoot, 'link'));
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(probeRoot, { recursive: true, force: true });
  }
}

function captureWarnCalls(): { calls: unknown[][]; restore: () => void } {
  const calls: unknown[][] = [];
  const originalWarn = logger.warn;
  logger.warn = (...args: unknown[]) => {
    calls.push(args);
  };
  return {
    calls,
    restore: () => {
      logger.warn = originalWarn;
    },
  };
}

function flattenCalls(calls: unknown[][]): string {
  return calls
    .flat()
    .map((arg) => (arg instanceof Error ? arg.message : typeof arg === 'string' ? arg : JSON.stringify(arg)))
    .join(' ');
}

describe('SelfModificationPathPolicyService', () => {
  let root: string;
  const linkTest = canCreateLinks() ? it : it.skip;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-policy-'));
    fs.mkdirSync(path.join(root, 'config'), { recursive: true });
    fs.copyFileSync(
      path.join(__dirname, 'config', 'selfmod-path-policy.json'),
      path.join(root, 'config', 'selfmod-path-policy.json'),
    );
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('allows skills/plugins/docs/config sources and blocks node_modules', () => {
    const policy = new SelfModificationPathPolicyService({ projectRoot: root });
    expect(policy.check('skills/demo/SKILL.md').allowed).toBe(true);
    expect(policy.check('plugins/my-tool/index.js').allowed).toBe(true);
    expect(policy.check('docs/self-modification.md').allowed).toBe(true);
    expect(policy.check('config/skill-sources.json').allowed).toBe(true);
    expect(policy.check('node_modules/x/index.js').allowed).toBe(false);
    expect(policy.check('.env').allowed).toBe(false);
  });

  it('blocks src/** fail-closed when the policy context is absent', () => {
    const policy = new SelfModificationPathPolicyService({ projectRoot: root });
    const noContext = policy.check('src/services/Foo.ts');
    expect(noContext.allowed).toBe(false);
    expect(noContext.tier).toBe('core');
    expect(noContext.reason).toMatch(/BUILD/i);

    const emptyContext = policy.check('src/services/Foo.ts', {});
    expect(emptyContext.allowed).toBe(false);

    const standardWithoutContext = policy.check('skills/demo/SKILL.md');
    expect(standardWithoutContext.allowed).toBe(true);
  });

  it('marks src/** as core requiring BUILD + owner when context false', () => {
    const policy = new SelfModificationPathPolicyService({ projectRoot: root });
    const blockedBuild = policy.check('src/services/Foo.ts', {
      buildMode: false,
      ownerOrTrusted: true,
    });
    expect(blockedBuild.allowed).toBe(false);
    expect(blockedBuild.reason).toMatch(/BUILD/i);

    const blockedOwner = policy.check('src/services/Foo.ts', {
      buildMode: true,
      ownerOrTrusted: false,
    });
    expect(blockedOwner.allowed).toBe(false);
    expect(blockedOwner.reason).toMatch(/owner|trusted/i);

    const ok = policy.check('src/services/Foo.ts', {
      buildMode: true,
      ownerOrTrusted: true,
    });
    expect(ok.allowed).toBe(true);
    expect(ok.tier).toBe('core');
  });

  it('matchGlob supports ** and *', () => {
    expect(matchGlob('skills/a/SKILL.md', 'skills/**')).toBe(true);
    expect(matchGlob('config/skill-sources.json', 'config/*sources*')).toBe(true);
    expect(matchGlob('config/other.json', 'config/*sources*')).toBe(false);
  });

  linkTest('blocks a target under a link/junction that escapes the project root', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-outside-'));
    try {
      fs.mkdirSync(path.join(root, 'skills'), { recursive: true });
      fs.mkdirSync(path.join(outside, 'payload'), { recursive: true });
      fs.writeFileSync(path.join(outside, 'payload', 'SKILL.md'), 'escaped payload');
      createLink(outside, path.join(root, 'skills', 'escape-link'));

      const policy = new SelfModificationPathPolicyService({ projectRoot: root });
      const result = policy.check('skills/escape-link/payload/SKILL.md');
      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/escapes project root through a link\/junction/);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  linkTest('allows a link inside the project root that points inside the root', () => {
    fs.mkdirSync(path.join(root, 'docs', 'real'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs', 'real', 'note.md'), 'inside the root');
    createLink(path.join(root, 'docs', 'real'), path.join(root, 'docs', 'alias'));

    const policy = new SelfModificationPathPolicyService({ projectRoot: root });
    const result = policy.check('docs/alias/note.md');
    expect(result.allowed).toBe(true);
    expect(result.tier).toBe('standard');
  });

  it('treats case-different target paths as inside the project root', () => {
    fs.mkdirSync(path.join(root, 'src', 'services'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'services', 'RealService.ts'), 'export {};\n');

    const policy = new SelfModificationPathPolicyService({ projectRoot: root });
    const mixedCase = policy.check('src/SERVICES/RealService.ts', { buildMode: true, ownerOrTrusted: true });
    expect(mixedCase.allowed).toBe(true);
    expect(mixedCase.tier).toBe('core');

    const upperRoot = policy.check('SRC/services/RealService.ts', { buildMode: true, ownerOrTrusted: true });
    expect(upperRoot.allowed).toBe(false);
    expect(upperRoot.reason).toMatch(/not in selfmod allow list/);
    expect(upperRoot.reason).not.toMatch(/escapes project root/);
  });

  it('falls back to built-in rules and warns when the policy file is corrupt', () => {
    fs.writeFileSync(path.join(root, 'config', 'selfmod-path-policy.json'), '{ not valid json', 'utf8');
    const capture = captureWarnCalls();
    try {
      const policy = new SelfModificationPathPolicyService({ projectRoot: root });
      expect(policy.check('skills/demo/SKILL.md').allowed).toBe(true);
      expect(policy.check('node_modules/x/index.js').allowed).toBe(false);
    } finally {
      capture.restore();
    }

    expect(capture.calls.length).toBeGreaterThan(0);
    const warnings = flattenCalls(capture.calls);
    expect(warnings).toContain('selfmod-path-policy.json');
    expect(warnings).toContain(path.basename(root));
  });

  it('blocks safely when the project root real path cannot be resolved', () => {
    const capture = captureWarnCalls();
    let blocked = false;
    let reason = '';
    try {
      const policy = new SelfModificationPathPolicyService({ projectRoot: path.join(root, 'missing-root') });
      const result = policy.check('skills/demo/SKILL.md');
      blocked = result.allowed === false;
      reason = result.reason;
    } finally {
      capture.restore();
    }

    expect(blocked).toBe(true);
    expect(reason).toMatch(/project root real path is unavailable/);
    expect(flattenCalls(capture.calls)).toContain('project root real path is unavailable');
  });
});
