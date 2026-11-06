/**
 * Unified package CLI verbs.
 *
 * The package namespace owns search/install/publish/verify: skill targets
 * route to the existing skill handlers, capability targets route to the
 * plugins namespace, channels and providers explain their install path,
 * and the superseded marketplace search commands no longer answer from the
 * old shop windows.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handleZavorthPackageCliCommand } from '../../src/presentation/cli/commands/ZavorthPackageCliCommand.js';
import { runSkills } from '../../src/presentation/cli/skills/ZavorthCliSkillsNamespace.js';
import { runPlugins } from '../../src/presentation/cli/plugins/ZavorthCliPluginsNamespace.js';
import { ZavorthPackageManagementTool } from '../../src/domain/ecosystem/tools/ZavorthPackageManagementTool.js';
import { PluginSdkRegistry } from '../../src/domain/ecosystem/plugin-sdk/registry.js';
import type { ZavorthCliFlags, CliWriter } from '../../src/presentation/cli/ZavorthCliContract.js';

function makeFlags(overrides: Partial<ZavorthCliFlags> = {}): ZavorthCliFlags {
  return {
    command: null,
    repl: false,
    json: false,
    live: false,
    userId: 'test-user',
    platform: 'web',
    chatId: 'chat-1',
    sessionId: 'session-1',
    workspaceHint: null,
    commandText: null,
    headless: false,
    approvalMode: null,
    ...overrides,
  };
}

function makeWriter(): { writer: CliWriter; lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  const writer: CliWriter = {
    line: (text: string) => {
      lines.push(text);
    },
    error: (text: string) => {
      errors.push(text);
    },
  };
  return { writer, lines, errors };
}

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function outputOf(result: { output: unknown }): string {
  return Array.isArray(result.output) ? result.output.join('\n') : String(result.output ?? '');
}

describe('package CLI verbs', () => {
  it('routes skill verify to the skill verifier', async () => {
    const root = makeTempDir('package-verify-');
    try {
      const skillDir = path.join(root, 'fixture-skill');
      fs.mkdirSync(skillDir);
      fs.writeFileSync(path.join(skillDir, 'SKILL.md'), '# Fixture Skill\n\nA fixture skill for verify routing.\n');
      const { writer, lines } = makeWriter();

      const result = await handleZavorthPackageCliCommand({
        args: ['verify', skillDir],
        flags: makeFlags(),
        writer,
      });

      expect(lines.join('\n')).toContain('Skill verify:');
      expect(result.handled).toBe(true);
      expect(result.ok).toBe(result.error === null);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('points capability publish at the curated catalog', async () => {
    const root = makeTempDir('package-publish-');
    try {
      const capabilityDir = path.join(root, 'fixture-capability');
      fs.mkdirSync(capabilityDir);
      fs.writeFileSync(path.join(capabilityDir, 'manifest.json'), '{}\n');
      const { writer, lines } = makeWriter();

      const result = await handleZavorthPackageCliCommand({
        args: ['publish', capabilityDir],
        flags: makeFlags(),
        writer,
      });

      const output = lines.join('\n');
      expect(result.ok).toBe(false);
      expect(output).toContain('plugin-catalog/');
      expect(output).toContain('zavorth package publish <skill-dir>');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('explains that channels are runtime adapters', async () => {
    const { writer, lines } = makeWriter();

    const result = await handleZavorthPackageCliCommand({
      args: ['install', 'telegram', '--kind', 'channel'],
      flags: makeFlags(),
      writer,
    });

    expect(result.ok).toBe(false);
    expect(lines.join('\n')).toContain('zavorth channels');
  });

  it('sends provider installs to the --dir loader', async () => {
    const { writer, lines } = makeWriter();

    const result = await handleZavorthPackageCliCommand({
      args: ['install', 'fixture', '--kind', 'provider'],
      flags: makeFlags(),
      writer,
    });

    expect(result.ok).toBe(false);
    expect(lines.join('\n')).toContain('zavorth package install --dir <dir>');
  });

  it('requires a package spec for install', async () => {
    const { writer } = makeWriter();

    const result = await handleZavorthPackageCliCommand({
      args: ['install'],
      flags: makeFlags(),
      writer,
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBe('install requires a package spec.');
  });

  it('installs a provider directory to identical state via CLI and agent tool', async () => {
    const dir = makeTempDir('package-parity-');
    try {
      const tool = new ZavorthPackageManagementTool({ registry: new PluginSdkRegistry() });
      const viaAgent = JSON.parse(await tool.execute({ action: 'install', dir })) as {
        installed: unknown[];
        failed: unknown[];
      };

      const { writer, lines } = makeWriter();
      const viaCli = await handleZavorthPackageCliCommand({
        args: ['install', '--dir', dir],
        flags: makeFlags(),
        writer,
      });

      expect(viaCli.ok).toBe(true);
      const cliResult = JSON.parse(lines.join('\n')) as typeof viaAgent;
      expect(cliResult).toEqual(viaAgent);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('retired marketplace verbs', () => {
  it('skills marketplace no longer runs the old shop window', async () => {
    const root = makeTempDir('skills-marketplace-');
    try {
      const result = await runSkills(root, ['marketplace']);
      const output = outputOf(result);
      expect(output).not.toContain('Deprecated:');
      expect(output).not.toContain('Zavorth skills marketplace');
      expect(output).toContain('debugging');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('plugins marketplace falls back to the local plugin list', async () => {
    const root = makeTempDir('plugins-marketplace-');
    try {
      const result = await runPlugins(root, ['marketplace', '--local']);
      expect(result.exitCode).toBe(0);
      expect(result.output).not.toContain('Deprecated:');
      expect(result.output).toContain('local plugin records:');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
