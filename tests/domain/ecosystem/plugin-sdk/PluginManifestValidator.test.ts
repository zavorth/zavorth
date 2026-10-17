import { PluginManifestValidator } from '../../../../src/domain/ecosystem/plugin-sdk/manifest.js';

describe('PluginManifestValidator', () => {
  it('should validate a complete and correct manifest', () => {
    const raw = {
      name: 'git-sentinel-plugin',
      version: '1.2.0',
      description: 'Automated Git branch hygiene and PR watchdog',
      author: 'Zavorth Team',
      license: 'MIT',
      main: 'dist/index.js',
      capabilities: ['tools', 'lifecycle_hook'],
      permissions: ['filesystem.read', 'filesystem.write'],
      settingsSchema: {
        autoCommit: {
          type: 'boolean',
          label: 'Auto Commit',
          defaultValue: true,
        },
      },
    };

    const result = PluginManifestValidator.validate(raw);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.manifest?.name).toBe('git-sentinel-plugin');
    expect(result.manifest?.capabilities).toContain('tools');
  });

  it('should reject manifest with missing required fields', () => {
    const raw = {
      description: 'Incomplete plugin',
    };

    const result = PluginManifestValidator.validate(raw);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('should reject unknown capability and permission members (fail-closed)', () => {
    const raw = {
      name: 'weird-plugin',
      version: '0.1.0',
      description: 'Plugin with invented members',
      main: 'dist/index.js',
      capabilities: ['tools', 'fly'],
      permissions: ['filesystem.read', 'mind.read'],
    };

    const result = PluginManifestValidator.validate(raw);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('capabilities[1]'),
        expect.stringContaining('permissions[1]'),
      ]),
    );
  });

  it('should preserve x-* extensions with warnings and warn on unknown fields', () => {
    const raw = {
      name: 'ext-plugin',
      version: '1.0.0',
      description: 'Plugin with vendor extensions',
      main: 'dist/index.js',
      capabilities: ['tools'],
      permissions: [],
      'x-acme': { region: 'eu' },
      frobnicate: 1,
    };

    const result = PluginManifestValidator.validate(raw);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.manifest?.extensions).toEqual({ 'x-acme': { region: 'eu' } });
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('"x-acme" preserved as vendor extension'),
        expect.stringContaining('"frobnicate" is unknown'),
      ]),
    );
  });

  it('should not default license silently', () => {
    const raw = {
      name: 'nolicense-plugin',
      version: '1.0.0',
      description: 'Plugin without license',
      main: 'dist/index.js',
      capabilities: ['tools'],
      permissions: [],
    };

    const result = PluginManifestValidator.validate(raw);
    expect(result.valid).toBe(true);
    expect(result.manifest?.license).toBeUndefined();
  });

  it('should accept and preserve declared trust tiers', () => {
    const base = {
      version: '1.0.0',
      description: 'Plugin with declared trust',
      main: 'dist/index.js',
      capabilities: ['tools'],
      permissions: [],
    };

    const firstParty = PluginManifestValidator.validate({ ...base, name: 'first-party-plugin', trust: 'first_party' });
    expect(firstParty.valid).toBe(true);
    expect(firstParty.errors).toHaveLength(0);
    expect(firstParty.manifest?.trust).toBe('first_party');

    const thirdParty = PluginManifestValidator.validate({ ...base, name: 'third-party-plugin', trust: 'third_party' });
    expect(thirdParty.valid).toBe(true);
    expect(thirdParty.errors).toHaveLength(0);
    expect(thirdParty.manifest?.trust).toBe('third_party');
  });

  it('should reject an invented trust tier', () => {
    const raw = {
      name: 'untrusted-plugin',
      version: '1.0.0',
      description: 'Plugin with invented trust tier',
      main: 'dist/index.js',
      capabilities: ['tools'],
      permissions: [],
      trust: 'maybe',
    };

    const result = PluginManifestValidator.validate(raw);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Manifest "trust" must be "first_party" or "third_party"'),
      ]),
    );
  });

  it('should accept and preserve each canonical module kind (F4-3a)', () => {
    const base = {
      version: '1.0.0',
      description: 'Plugin with declared module kind',
      main: 'dist/index.js',
      capabilities: ['tools'],
      permissions: [],
    };

    const plugin = PluginManifestValidator.validate({ ...base, name: 'full-plugin', moduleKind: 'plugin' });
    expect(plugin.valid).toBe(true);
    expect(plugin.manifest?.moduleKind).toBe('plugin');

    const channel = PluginManifestValidator.validate({ ...base, name: 'channel-plugin', moduleKind: 'channel' });
    expect(channel.valid).toBe(true);
    expect(channel.manifest?.moduleKind).toBe('channel');

    const tool = PluginManifestValidator.validate({ ...base, name: 'tool-plugin', moduleKind: 'tool' });
    expect(tool.valid).toBe(true);
    expect(tool.manifest?.moduleKind).toBe('tool');

    const rail = PluginManifestValidator.validate({ ...base, name: 'rail-plugin', moduleKind: 'rail' });
    expect(rail.valid).toBe(true);
    expect(rail.manifest?.moduleKind).toBe('rail');
  });

  it('should reject an invented module kind (fail-closed)', () => {
    const raw = {
      name: 'widget-plugin',
      version: '1.0.0',
      description: 'Plugin with invented module kind',
      main: 'dist/index.js',
      capabilities: ['tools'],
      permissions: [],
      moduleKind: 'widget',
    };

    const result = PluginManifestValidator.validate(raw);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Manifest "moduleKind" must be one of plugin | channel | tool | rail'),
      ]),
    );
  });

  it('should keep legacy manifests valid without moduleKind (treated as full plugin)', () => {
    const raw = {
      name: 'legacy-plugin',
      version: '1.0.0',
      description: 'Manifest predating the moduleKind contract',
      main: 'dist/index.js',
      capabilities: ['tools'],
      permissions: [],
    };

    const result = PluginManifestValidator.validate(raw);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.manifest?.moduleKind).toBeUndefined();
  });
});
