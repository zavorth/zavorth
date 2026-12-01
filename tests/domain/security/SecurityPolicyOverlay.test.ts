import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  formatSecurityPolicyOverlayEvidence,
  readSecurityPolicyOverlay,
  resolveSecurityPolicyOverlayPath,
} from '../../../src/domain/security/SecurityPolicyOverlay';

function writeOverlay(root: string, value: unknown): void {
  const overlayPath = resolveSecurityPolicyOverlayPath(root);
  fs.mkdirSync(path.dirname(overlayPath), { recursive: true });
  fs.writeFileSync(overlayPath, JSON.stringify(value, null, 2), 'utf8');
}

describe('SecurityPolicyOverlay', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-security-overlay-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reports an absent overlay as an empty additive layer', () => {
    const inspection = readSecurityPolicyOverlay({ projectRoot: root });

    expect(inspection.present).toBe(false);
    expect(inspection.errors).toEqual([]);
    expect(inspection.overlay.mcp.allowlist).toEqual([]);
    expect(inspection.overlay.skills.allowedSourceIds).toEqual([]);
    expect(inspection.overlay.skills.rules).toEqual([]);
    expect(formatSecurityPolicyOverlayEvidence(inspection)).toEqual(['overlay=none']);
  });

  it('reads explicit MCP tools and curated skill sources', () => {
    writeOverlay(root, {
      version: 1,
      description: 'Workspace extensions.',
      mcp: {
        allowlist: ['filesystem:list_allowed_directories'],
      },
      skills: {
        allowedSourceIds: ['workspace-curated'],
        rules: [
          {
            sourceId: 'workspace-curated',
            mode: 'all',
            reason: 'Reviewed in this workspace.',
          },
        ],
      },
    });

    const inspection = readSecurityPolicyOverlay({ projectRoot: root });

    expect(inspection.present).toBe(true);
    expect(inspection.errors).toEqual([]);
    expect(inspection.overlay.description).toBe('Workspace extensions.');
    expect(inspection.overlay.mcp.allowlist).toEqual(['filesystem:list_allowed_directories']);
    expect(inspection.overlay.skills.allowedSourceIds).toEqual(['workspace-curated']);
    expect(inspection.overlay.skills.rules).toEqual([
      {
        sourceId: 'workspace-curated',
        mode: 'all',
        skillNames: [],
        reason: 'Reviewed in this workspace.',
      },
    ]);
    expect(formatSecurityPolicyOverlayEvidence(inspection).join(' ')).toContain(
      'mcp=filesystem:list_allowed_directories',
    );
  });

  it('fails closed on invalid JSON', () => {
    const overlayPath = resolveSecurityPolicyOverlayPath(root);
    fs.mkdirSync(path.dirname(overlayPath), { recursive: true });
    fs.writeFileSync(overlayPath, '{ not json', 'utf8');

    const inspection = readSecurityPolicyOverlay({ projectRoot: root });

    expect(inspection.present).toBe(true);
    expect(inspection.errors.length).toBeGreaterThan(0);
    expect(inspection.errors.join(' ')).toContain('overlay.parse=');
    expect(inspection.overlay.mcp.allowlist).toEqual([]);
  });

  it('rejects unknown keys instead of silently ignoring them', () => {
    writeOverlay(root, {
      version: 1,
      extra: true,
      mcp: {
        allowlist: ['create_file'],
        profile: 'dangerous',
      },
      skills: {
        allowedSourceIds: [],
        rules: [],
        defaultPolicy: 'allow',
      },
    });

    const inspection = readSecurityPolicyOverlay({ projectRoot: root });

    const errors = inspection.errors.join(' ');
    expect(errors).toContain('overlay.unknownKey=extra');
    expect(errors).toContain('overlay.mcp.unknownKey=profile');
    expect(errors).toContain('overlay.skills.unknownKey=defaultPolicy');
  });

  it('rejects duplicate entries and malformed rules', () => {
    writeOverlay(root, {
      version: 1,
      mcp: {
        allowlist: ['create_file', 'create_file'],
      },
      skills: {
        allowedSourceIds: ['workspace-curated'],
        rules: [
          { sourceId: 'workspace-curated', mode: 'wildcard' },
          { sourceId: 'workspace-curated', mode: 'all' },
          { sourceId: 'workspace-review', mode: 'all', skillNames: ['security-threat-model'] },
        ],
      },
    });

    const inspection = readSecurityPolicyOverlay({ projectRoot: root });

    const errors = inspection.errors.join(' ');
    expect(errors).toContain('overlay.mcp.allowlist contains duplicate entry create_file');
    expect(errors).toContain('overlay.skills.rules[0].mode must be one of all, explicit, review');
    expect(errors).toContain('overlay.skills.rules[1].sourceId is duplicated (workspace-curated)');
    expect(errors).toContain('overlay.skills.rules[2].skillNames is only valid with mode explicit');
  });

  it('requires a version and concrete string entries', () => {
    writeOverlay(root, {
      version: 2,
      mcp: {
        allowlist: [''],
      },
    });

    const inspection = readSecurityPolicyOverlay({ projectRoot: root });

    const errors = inspection.errors.join(' ');
    expect(errors).toContain('overlay.version must be 1');
    expect(errors).toContain('overlay.mcp.allowlist contains an empty or non-string entry');
  });
});
