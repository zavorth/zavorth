/**
 * Tests the Unified Slash Command /plugin and /add (Phases 8 & 9).
 * Verifies:
 * - Slash command detection for /plugin and /add
 * - Help and usage messages
 * - Offline installation from local directories
 * - Day Zero bootstrap activation for llm_provider plugins
 *
 * Adheres strictly to /arquiteto, /clean-code, /ub-mode, /codigo-limpo.
 */

import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { UnifiedSlashCommandHandler } from '../../../src/presentation/cli/commands/UnifiedSlashCommandHandler.js';
import type { CliWriter, ZavorthCliRuntime, ZavorthCliFlags } from '../../../src/presentation/cli/ZavorthCliContract.js';

describe('UnifiedSlashCommandHandler - /plugin and /add (Phases 8 & 9)', () => {
  let tempDir: string;
  let lines: string[];
  let errors: string[];
  let writer: CliWriter;
  let dummyRuntime: ZavorthCliRuntime;
  let dummyFlags: ZavorthCliFlags;
  const originalEnvProvider = process.env.LLM_PROVIDER;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-plugin-slash-'));
    process.env.ZAVORTH_HOME = tempDir;

    lines = [];
    errors = [];
    writer = {
      line: (msg: string) => lines.push(msg),
      write: (msg: string) => lines.push(msg),
      error: (msg: string) => errors.push(msg),
      clear: () => { lines = []; errors = []; },
    };

    dummyRuntime = {
      cwd: tempDir,
      projectRoot: tempDir,
    } as unknown as ZavorthCliRuntime;

    dummyFlags = {
      sessionId: 'test-session',
    } as unknown as ZavorthCliFlags;
  });

  afterEach(() => {
    process.env.LLM_PROVIDER = originalEnvProvider;
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // safe cleanup
    }
  });

  it('detects /plugin, /plugins, and /add as recognized slash commands', () => {
    expect(UnifiedSlashCommandHandler.isSlashCommand('/plugin')).toBe(true);
    expect(UnifiedSlashCommandHandler.isSlashCommand('/plugin install sales-pack')).toBe(true);
    expect(UnifiedSlashCommandHandler.isSlashCommand('/plugins list')).toBe(true);
    expect(UnifiedSlashCommandHandler.isSlashCommand('/add ./my-plugin')).toBe(true);
    expect(UnifiedSlashCommandHandler.isSlashCommand('/other random')).toBe(false);
  });

  it('prints usage guide when /plugin install is invoked with no arguments', async () => {
    const result = await UnifiedSlashCommandHandler.handle(
      '/plugin install',
      dummyRuntime,
      dummyFlags,
      writer,
    );

    expect(result?.handled).toBe(true);
    expect(result?.ok).toBe(false);
    expect(lines.join('\n')).toContain('Usage: /plugin install');
    expect(lines.join('\n')).toContain('Examples:');
  });

  it('installs a plugin from a local directory path offline', async () => {
    // 1. Create a dummy local plugin directory with valid manifest
    const localPluginDir = path.join(tempDir, 'sample-tool-plugin');
    fs.mkdirSync(localPluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(localPluginDir, 'plugin.json'),
      JSON.stringify({
        name: 'sample-tool-plugin',
        version: '1.0.0',
        description: 'Offline test tool plugin',
        main: 'index.js',
        capabilities: ['tools'],
        permissions: [],
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(localPluginDir, 'index.js'), 'module.exports = {};', 'utf8');

    // 2. Install using /plugin install
    const result = await UnifiedSlashCommandHandler.handle(
      `/plugin install ${localPluginDir}`,
      dummyRuntime,
      dummyFlags,
      writer,
    );

    expect(result?.handled).toBe(true);
    expect(result?.ok).toBe(true);
    expect(lines.join('\n')).toContain('installed successfully');
    expect(lines.join('\n')).toContain('sample-tool-plugin');

    // Verify it is listed in installed plugins directory
    const installedTarget = path.join(tempDir, '.zavorth', 'plugins', 'sample-tool-plugin');
    expect(fs.existsSync(installedTarget)).toBe(true);
  });

  it('executes Day Zero Bootstrap when an llm_provider plugin is installed without an existing LLM', async () => {
    delete process.env.LLM_PROVIDER;

    // 1. Create a dummy local LLM provider plugin
    const llmPluginDir = path.join(tempDir, 'my-bespoke-ai');
    fs.mkdirSync(llmPluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(llmPluginDir, 'plugin.json'),
      JSON.stringify({
        name: 'my-bespoke-ai',
        displayName: 'My Bespoke AI Provider',
        version: '1.0.0',
        description: 'Custom university AI engine',
        main: 'index.js',
        capabilities: ['llm_provider'],
        permissions: [],
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(llmPluginDir, 'index.js'), 'module.exports = {};', 'utf8');

    // 2. Install using quick alias /add
    const result = await UnifiedSlashCommandHandler.handle(
      `/add ${llmPluginDir}`,
      dummyRuntime,
      dummyFlags,
      writer,
    );

    expect(result?.handled).toBe(true);
    expect(result?.ok).toBe(true);
    expect(lines.join('\n')).toContain('Detected capability: llm_provider');
    expect(lines.join('\n')).toContain('[Day Zero Bootstrap]');
    expect(lines.join('\n')).toContain('Configured "my-bespoke-ai" as active LLM_PROVIDER');

    // Verify LLM_PROVIDER is activated in runtime process.env
    expect(process.env.LLM_PROVIDER).toBe('my-bespoke-ai');
  });

  it('lists installed plugins via /plugin list', async () => {
    const pluginsRoot = path.join(tempDir, '.zavorth', 'plugins');
    fs.mkdirSync(path.join(pluginsRoot, 'plugin-alpha'), { recursive: true });
    fs.mkdirSync(path.join(pluginsRoot, 'plugin-beta'), { recursive: true });

    const result = await UnifiedSlashCommandHandler.handle(
      '/plugin list',
      dummyRuntime,
      dummyFlags,
      writer,
    );

    expect(result?.handled).toBe(true);
    expect(result?.ok).toBe(true);
    expect(lines.join('\n')).toContain('Installed Plugins:');
    expect(lines.join('\n')).toContain('plugin-alpha');
    expect(lines.join('\n')).toContain('plugin-beta');
  });

  it('installs a plugin from paths containing spaces or forward slashes', async () => {
    // 1. Create directory with spaces and forward slashes
    const folderWithSpaces = path.join(tempDir, 'DEV WORKSPACE', 'custom llm 22220');
    fs.mkdirSync(folderWithSpaces, { recursive: true });
    fs.writeFileSync(
      path.join(folderWithSpaces, 'plugin.json'),
      JSON.stringify({
        name: 'custom-llm-22220',
        version: '1.0.0',
        description: 'Testing path with spaces and slashes',
        main: 'index.js',
        capabilities: ['tools'],
        permissions: [],
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(folderWithSpaces, 'index.js'), 'module.exports = {};', 'utf8');

    // 2. Use forward slash format with quotes: "/plugin install \"...\""
    const forwardSlashPath = folderWithSpaces.replace(/\\/g, '/');
    const result = await UnifiedSlashCommandHandler.handle(
      `/plugin install "${forwardSlashPath}"`,
      dummyRuntime,
      dummyFlags,
      writer,
    );

    expect(result?.handled).toBe(true);
    expect(result?.ok).toBe(true);
    expect(lines.join('\n')).toContain('Plugin "custom llm 22220" installed successfully');

    // 3. Also verify unquoted path with spaces using /add
    const unquotedFolder = path.join(tempDir, 'My Downloads', 'Unquoted Plugin');
    fs.mkdirSync(unquotedFolder, { recursive: true });
    fs.writeFileSync(
      path.join(unquotedFolder, 'plugin.json'),
      JSON.stringify({
        name: 'unquoted-plugin',
        version: '1.0.0',
        description: 'Testing unquoted space path',
        main: 'index.js',
        capabilities: ['tools'],
        permissions: [],
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(unquotedFolder, 'index.js'), 'module.exports = {};', 'utf8');

    writer.clear();
    const addResult = await UnifiedSlashCommandHandler.handle(
      `/add ${unquotedFolder}`,
      dummyRuntime,
      dummyFlags,
      writer,
    );

    expect(addResult?.handled).toBe(true);
    expect(addResult?.ok).toBe(true);
    expect(lines.join('\n')).toContain('Plugin "Unquoted Plugin" installed successfully');
  });
});
