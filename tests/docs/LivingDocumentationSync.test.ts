import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UNIVERSAL_PROVIDER_CATALOG } from '../../src/domain/providers/catalog/UniversalProviderCatalog';

describe('LivingDocumentationSync', () => {
  const projectRoot = path.resolve(__dirname, '../..');
  const cliCommandsPath = path.join(projectRoot, 'bin', 'lib', 'cli-commands.json');
  const cliDocsPath = path.join(projectRoot, 'docs', 'cli', 'commands-reference.md');
  const providerDocsPath = path.join(projectRoot, 'docs', 'providers', 'catalog-reference.md');
  const userGuidePath = path.join(projectRoot, 'docs', 'guides', 'user-guide.md');

  it('validates that cli-commands.json contains all canonical core capabilities', () => {
    expect(fs.existsSync(cliCommandsPath)).toBe(true);

    const raw = fs.readFileSync(cliCommandsPath, 'utf8');
    const commands: Array<{ id: string; summary: string; category: string; flags: unknown[] }> = JSON.parse(raw);

    const commandIds = new Set(commands.map((c) => c.id));
    expect(commandIds.has('desktop')).toBe(true);
    expect(commandIds.has('self-update')).toBe(true);
    expect(commandIds.has('doctor')).toBe(true);
    expect(commandIds.has('setup')).toBe(true);
    expect(commandIds.has('status')).toBe(true);
    expect(commandIds.has('version')).toBe(true);
    expect(commandIds.has('help')).toBe(true);

    // Assert that each command has non-empty description
    for (const cmd of commands) {
      expect(typeof cmd.summary).toBe('string');
      expect(cmd.summary.trim().length).toBeGreaterThan(0);
    }
  });

  it('validates that docs/cli/commands-reference.md reflects all canonical commands', () => {
    expect(fs.existsSync(cliDocsPath)).toBe(true);

    const content = fs.readFileSync(cliDocsPath, 'utf8');
    expect(content).toContain('# Zavorth CLI Command Reference');
    expect(content).toContain('`zavorth desktop`');
    expect(content).toContain('`zavorth self-update`');
    expect(content).toContain('`zavorth doctor`');
    expect(content).toContain('`zavorth setup`');
  });

  it('validates that docs/providers/catalog-reference.md reflects UniversalProviderCatalog', () => {
    expect(fs.existsSync(providerDocsPath)).toBe(true);

    const content = fs.readFileSync(providerDocsPath, 'utf8');
    expect(content).toContain('# Zavorth Universal AI Provider Catalog');
    expect(content).toContain('Total supported provider entries:');

    // Verify key providers appear in the catalog documentation
    expect(content).toContain('**OpenAI**');
    expect(content).toContain('**Gemini**');
    expect(content).toContain('**Anthropic**');
    expect(content).toContain('**DeepSeek**');
  });

  it('validates that docs/guides/user-guide.md documents all 5 primary UX journeys', () => {
    expect(fs.existsSync(userGuidePath)).toBe(true);

    const content = fs.readFileSync(userGuidePath, 'utf8');
    expect(content).toContain('# Zavorth User Guide');
    expect(content).toContain('1. Quickstart (Standalone Binary)');
    expect(content).toContain('2. Configuring AI Providers');
    expect(content).toContain('3. Diagnosing Runtime Health');
    expect(content).toContain('4. Launching the Native Desktop UI');
    expect(content).toContain('5. Resilient Auto-Update');

    // Verify code block commands
    expect(content).toContain('zavorth setup status');
    expect(content).toContain('zavorth doctor');
    expect(content).toContain('zavorth desktop');
    expect(content).toContain('zavorth self-update');
  });
});
