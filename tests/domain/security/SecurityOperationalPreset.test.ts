import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  applySecurityOperationalPreset,
  formatApplySecurityOperationalPresetResult,
  formatSecurityOperationalPresetInspection,
  getSecurityOperationalPreset,
  inspectSecurityOperationalPreset,
  listSecurityOperationalPresets,
} from '../../../src/domain/security/SecurityOperationalPreset';
import { resolveSecurityProfile } from '../../../src/domain/security/SecurityProfile';

import { McpToolPolicy } from '../../../src/domain/ecosystem/mcp/McpToolPolicy';
import { SkillTrustPolicyService } from '../../../src/domain/ecosystem/infrastructure/skills/SkillTrustPolicyService';

describe('SecurityOperationalPreset', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-security-preset-'));
    fs.mkdirSync(path.join(root, 'config'), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function writeOverlay(value: unknown): void {
    const overlayPath = path.join(root, 'config', 'security-policy-overlay.json');
    fs.writeFileSync(overlayPath, JSON.stringify(value, null, 2), 'utf8');
  }

  function readJson(relativePath: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8')) as Record<string, unknown>;
  }

  it('lists real presets for personal, professional and enterprise operation', () => {
    expect(listSecurityOperationalPresets().map((preset) => preset.id)).toEqual([
      'personal',
      'professional',
      'enterprise',
    ]);
    expect(getSecurityOperationalPreset('home')?.id).toBe('personal');
    expect(getSecurityOperationalPreset('bigtech')?.id).toBe('enterprise');
  });

  it('applies the professional preset across profile, MCP and skill trust policy', () => {
    const result = applySecurityOperationalPreset({
      preset: 'professional',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
      appliedBy: 'test',
    });

    expect(result.state).toEqual(expect.objectContaining({
      activePreset: 'professional',
      securityProfile: 'professional',
      mcpProfile: 'safe',
      mcpAllowlist: ['create_file'],
      skillDefaultPolicy: 'deny',
    }));
    expect(formatApplySecurityOperationalPresetResult(result)).toContain('preset applied');

    expect(resolveSecurityProfile({ projectRoot: root, env: {} }).source).toBe('preset');
    expect(resolveSecurityProfile({ projectRoot: root, env: {} }).profile.id).toBe('professional');

    const mcpPolicy = McpToolPolicy.fromEnv({}, {
      policyFile: path.join(root, 'config', 'mcp-tool-policy.json'),
    });
    expect(mcpPolicy.decide('create_file').allowed).toBe(true);
    expect(mcpPolicy.decide('remote_shell').allowed).toBe(false);

    const skillPolicy = new SkillTrustPolicyService({
      projectRoot: root,
      policyFile: path.join(root, 'config', 'skill-allowlist.json'),
    });
    expect(skillPolicy.evaluateSkill('zavorth-native', 'task-planning').allowed).toBe(true);
    expect(skillPolicy.evaluateSource('workspace-imported-library').allowed).toBe(true);
    expect(skillPolicy.evaluateSkill('workspace-imported-library', 'security-threat-model').allowed).toBe(false);
    expect(skillPolicy.evaluateSkill('external-review-source', 'security-threat-model').allowed).toBe(false);
  });

  it('keeps enterprise signals stronger than a personal preset', () => {
    applySecurityOperationalPreset({
      preset: 'personal',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
    });

    const resolution = resolveSecurityProfile({
      projectRoot: root,
      env: {
        ZAVORTH_ENTERPRISE_MODE: '1',
      },
    });

    expect(resolution.profile.id).toBe('enterprise');
    expect(resolution.source).toBe('enterprise-signal');
  });

  it('inspects missing and active presets in user-readable form', () => {
    expect(inspectSecurityOperationalPreset({ projectRoot: root }).status).toBe('attention');

    applySecurityOperationalPreset({
      preset: 'enterprise',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
    });

    const inspection = inspectSecurityOperationalPreset({ projectRoot: root });
    expect(inspection.status).toBe('ready');
    expect(inspection.preset?.id).toBe('enterprise');
    expect(formatSecurityOperationalPresetInspection(inspection)).toContain('Active preset');
  });

  it('detects semantic drift after a preset policy file is edited', () => {
    applySecurityOperationalPreset({
      preset: 'professional',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
    });
    fs.writeFileSync(path.join(root, 'config', 'mcp-tool-policy.json'), JSON.stringify({
      version: 1,
      profile: 'dangerous',
      allowlist: ['remote_shell'],
    }, null, 2), 'utf8');

    const inspection = inspectSecurityOperationalPreset({ projectRoot: root });

    expect(inspection.status).toBe('attention');
    expect(inspection.evidence.join(' ')).toContain('mcp.profile=dangerous');
    expect(inspection.recommendations.join(' ')).toContain('professional --apply');
  });

  it('applies the project overlay and preserves MCP tool metadata', () => {
    fs.writeFileSync(
      path.join(root, 'config', 'mcp-tool-policy.json'),
      JSON.stringify({
        version: 1,
        profile: 'safe',
        allowlist: ['legacy_tool'],
        tools: {
          'filesystem:read_file': { status: 'approved', fingerprint: 'abc123' },
        },
      }, null, 2),
      'utf8',
    );
    writeOverlay({
      version: 1,
      mcp: { allowlist: ['filesystem:list_allowed_directories'] },
      skills: {
        allowedSourceIds: ['workspace-curated'],
        rules: [{ sourceId: 'workspace-curated', mode: 'all', reason: 'Reviewed locally.' }],
      },
    });

    const result = applySecurityOperationalPreset({
      preset: 'professional',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
    });

    expect(result.state.mcpAllowlist).toEqual(['create_file', 'filesystem:list_allowed_directories']);
    expect(result.state.skillAllowedSourceIds).toEqual([
      'zavorth-native',
      'workspace-agents',
      'workspace-library',
      'workspace-curated',
    ]);
    expect(result.files.overlayPath).toBe(path.join(root, 'config', 'security-policy-overlay.json'));

    const mcpPolicy = readJson('config/mcp-tool-policy.json') as {
      allowlist: string[];
      tools: Record<string, unknown>;
    };
    expect(mcpPolicy.allowlist).toEqual(['create_file', 'filesystem:list_allowed_directories']);
    expect(mcpPolicy.tools).toEqual({
      'filesystem:read_file': { status: 'approved', fingerprint: 'abc123' },
    });

    const skillPolicy = readJson('config/skill-allowlist.json') as {
      allowedSourceIds: string[];
      rules: Array<{ sourceId: string; mode: string }>;
    };
    expect(skillPolicy.allowedSourceIds).toContain('workspace-curated');
    expect(skillPolicy.rules).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: 'workspace-curated', mode: 'all' }),
    ]));

    const inspection = inspectSecurityOperationalPreset({ projectRoot: root });
    expect(inspection.status).toBe('ready');
    expect(inspection.evidence.join(' ')).toContain('workspace-curated');
    expect(formatSecurityOperationalPresetInspection(inspection)).toContain('overlay:');
  });

  it('fails closed when the overlay contradicts a preset rule', () => {
    applySecurityOperationalPreset({
      preset: 'professional',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
    });
    writeOverlay({
      version: 1,
      skills: {
        allowedSourceIds: [],
        rules: [{ sourceId: 'zavorth-native', mode: 'review' }],
      },
    });

    expect(() => applySecurityOperationalPreset({
      preset: 'professional',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
    })).toThrow(/conflicts with the professional preset/);

    const inspection = inspectSecurityOperationalPreset({ projectRoot: root });
    expect(inspection.status).toBe('attention');
    expect(inspection.evidence.join(' ')).toContain('overlay.error=');
    expect(inspection.evidence.join(' ')).toContain('conflicts with the preset rule for zavorth-native');
  });

  it('does not rewrite policy files when the overlay is malformed', () => {
    const mcpPath = path.join(root, 'config', 'mcp-tool-policy.json');
    fs.writeFileSync(mcpPath, JSON.stringify({ version: 1, profile: 'safe', allowlist: ['keep_me'] }), 'utf8');
    fs.writeFileSync(path.join(root, 'config', 'security-policy-overlay.json'), '{ broken', 'utf8');

    expect(() => applySecurityOperationalPreset({
      preset: 'professional',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
    })).toThrow(/overlay is invalid/);

    expect(fs.readFileSync(mcpPath, 'utf8')).toContain('keep_me');
    expect(fs.existsSync(path.join(root, 'config', 'security-operational-preset.json'))).toBe(false);
  });

  it('detects drift when an overlay entry is removed from a policy file', () => {
    writeOverlay({
      version: 1,
      mcp: { allowlist: ['filesystem:list_allowed_directories'] },
      skills: {
        allowedSourceIds: ['workspace-curated'],
        rules: [{ sourceId: 'workspace-curated', mode: 'all' }],
      },
    });
    applySecurityOperationalPreset({
      preset: 'professional',
      projectRoot: root,
      now: () => new Date('2026-05-09T12:00:00.000Z'),
    });
    fs.writeFileSync(path.join(root, 'config', 'mcp-tool-policy.json'), JSON.stringify({
      version: 1,
      profile: 'safe',
      allowlist: ['create_file'],
    }, null, 2), 'utf8');

    const inspection = inspectSecurityOperationalPreset({ projectRoot: root });

    expect(inspection.status).toBe('attention');
    expect(inspection.evidence.join(' ')).toContain('mcp.allowlist drift');
    expect(inspection.recommendations.join(' ')).toContain('project overlay');
  });
});
