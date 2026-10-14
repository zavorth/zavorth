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
});
