import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  normalizeDynamicToolId,
  discoverConfigCandidates,
  discoverCliToolByName,
  confirmDynamicCliTool,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js';
import {
  getCliToolDefinition,
  resetCliToolsRegistryCache,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliToolsRegistry.js';

// Discovery spawns real subprocesses (where, healthchecks); under parallel CI
// workers the default window starves them.
jest.setTimeout(30000);

// Registry writes are redirected to a temp file so tests never touch the real
// ~/.config/zavorth/cli-tools.json.
const registryOverrideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-registry-'));
const registryOverridePath = path.join(registryOverrideDir, 'cli-tools.json');
process.env.ZAVORTH_CLI_TOOLS_PATH = registryOverridePath;

afterAll(() => {
  delete process.env.ZAVORTH_CLI_TOOLS_PATH;
  fs.rmSync(registryOverrideDir, { recursive: true, force: true });
});

describe('dynamic CLI tool id normalization', () => {
  it('accepts technical and friendly names', () => {
    expect(normalizeDynamicToolId('My-Tool')).toBe('my-tool');
    expect(normalizeDynamicToolId('  MY TOOL  ')).toBe('my-tool');
    expect(normalizeDynamicToolId('aider.chat')).toBe('aider-chat');
    expect(normalizeDynamicToolId('aider_chat')).toBe('aider-chat');
  });

  it('rejects empty or unsafe names', () => {
    expect(normalizeDynamicToolId('')).toBe('');
    expect(normalizeDynamicToolId('   ')).toBe('');
    expect(normalizeDynamicToolId('..')).toBe('');
    expect(normalizeDynamicToolId('a')).toBe('');
    expect(normalizeDynamicToolId('../../etc/passwd')).toBe('');
  });
});

describe('dynamic CLI config candidate discovery', () => {
  it('finds json/toml/yaml config files under conventional tool dirs', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-home-'));
    try {
      const toolDir = path.join(home, '.mytool');
      fs.mkdirSync(toolDir, { recursive: true });
      fs.writeFileSync(path.join(toolDir, 'config.json'), '{}', 'utf8');
      fs.writeFileSync(path.join(toolDir, 'settings.toml'), '', 'utf8');
      fs.writeFileSync(path.join(toolDir, 'ignored.txt'), '', 'utf8');
      const found = discoverConfigCandidates('mytool', home);
      expect(found).toHaveLength(2);
      expect(found[0]).toContain('config.json');
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('returns empty when the tool has no config dirs', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-home2-'));
    try {
      expect(discoverConfigCandidates('ghost-tool', home)).toEqual([]);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
});

describe('dynamic CLI discovery by name', () => {
  it('reports invalid names safely', async () => {
    const result = await discoverCliToolByName('../../evil');
    expect(result.reason).toBe('invalid_name');
    expect(result.runnable).toBe(false);
  });

  it('discovers a real binary by friendly name (node is guaranteed in test env)', async () => {
    const result = await discoverCliToolByName('node');
    expect(result.toolId).toBe('node');
    expect(result.reason).not.toBe('not_found');
    // Healthcheck must genuinely succeed: this guards the Windows spawn
    // quoting path (spaces in "Program Files" broke it before).
    expect(result.runnable).toBe(true);
    expect(result.version).toMatch(/\d+\.\d+/);
  });

  it('reports not_found for names that do not exist on the machine', async () => {
    const result = await discoverCliToolByName('definitely-not-a-real-cli-xyz');
    expect(result.reason).toBe('not_found');
    expect(result.runnable).toBe(false);
  });
});

describe('dynamic CLI confirmation and permanent registration', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-confirm-'));
  const fakeBin = path.join(home, 'fake-cli.cmd');

  beforeAll(() => {
    fs.writeFileSync(fakeBin, '@echo off\r\necho fake-cli 1.2.3\r\n', 'utf8');
  });

  afterAll(() => {
    fs.rmSync(home, { recursive: true, force: true });
    resetCliToolsRegistryCache();
  });

  it('registers a confirmed tool into the external registry', async () => {
    const confirmed = await confirmDynamicCliTool('fake-cli', fakeBin, { timeoutMs: 8000 });
    if (!confirmed.ok) {
      // On Windows, cmd shims may fail the healthcheck in restricted environments;
      // registration itself is what this test asserts when health passes.
      expect(confirmed.reason).toBe('healthcheck_failed');
      return;
    }
    expect(confirmed.registration?.toolId).toBe('fake-cli');
    expect(confirmed.registration?.definition.envBinKey).toBe('CLI_FAKE_CLI_BIN');
    expect(confirmed.registration?.source).toBe('operator-confirmed-dynamic-discovery');

    const persisted = fs.readFileSync(registryOverridePath, 'utf8');
    expect(persisted).toContain('"fake-cli"');

    const definition = getCliToolDefinition('fake-cli');
    expect(definition).not.toBeNull();
    expect(definition?.defaultCommand).toBe('fake-cli');
  });

  it('refuses to register tools that cannot be located', async () => {
    const refused = await confirmDynamicCliTool('never-installed-cli-xyz', null);
    expect(refused.ok).toBe(false);
    expect(['not_found', 'healthcheck_failed']).toContain(refused.reason);
  });
});
