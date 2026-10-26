import { runPlugins } from '../../../src/presentation/cli/plugins/ZavorthCliPluginsNamespace.js';

describe('zavorth plugin native-catalog (F3 wiring)', () => {
  const root = process.cwd();

  it('lists bundled curated entries', async () => {
    const result = await runPlugins(root, ['native-catalog', 'list', '--json']);
    expect(result.exitCode).toBe(0);

    const payload = JSON.parse(result.output) as { ok: boolean; count: number; entries: Array<{ id: string }> };
    expect(payload.ok).toBe(true);
    expect(payload.count).toBeGreaterThan(0);
    expect(payload.entries.some((entry) => entry.id === 'sales-pack')).toBe(true);
  });

  it('filters list by query', async () => {
    const result = await runPlugins(root, ['native-catalog', 'list', 'security', '--json']);
    const payload = JSON.parse(result.output) as { entries: Array<{ id: string }> };
    expect(payload.entries.some((entry) => entry.id === 'sec-skill')).toBe(true);
  });

  it('shows a single entry detail', async () => {
    const result = await runPlugins(root, ['native-catalog', 'show', 'sales-pack', '--json']);
    const payload = JSON.parse(result.output) as { ok: boolean; entry: { id: string; source: string } };
    expect(payload.ok).toBe(true);
    expect(payload.entry.id).toBe('sales-pack');
    expect(payload.entry.source).toBe('skill-library/native');
  });

  it('reports unknown entries cleanly', async () => {
    const result = await runPlugins(root, ['native-catalog', 'show', 'no-such-entry', '--json']);
    const payload = JSON.parse(result.output) as { ok: boolean };
    expect(payload.ok).toBe(false);
  });

  it('previews without writing to disk', async () => {
    const result = await runPlugins(root, ['native-catalog', 'preview', 'demo-skill', '--json']);
    const payload = JSON.parse(result.output) as { ok: boolean; preview: { name: string; installedPath: null } };
    expect(payload.ok).toBe(true);
    expect(payload.preview.installedPath).toBeNull();
  });

  it('refuses catalog install without consent', async () => {
    const result = await runPlugins(root, ['native-catalog', 'install', 'sales-pack', '--json']);
    const payload = JSON.parse(result.output) as { ok: boolean; consentRequired: boolean };
    expect(payload.ok).toBe(false);
    expect(payload.consentRequired).toBe(true);
  });
});
