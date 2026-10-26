import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { EcosystemExtensionsSubsystem } from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/EcosystemExtensionsSubsystem.js';

describe('EcosystemExtensionsSubsystem prism template declarations', () => {
  let tempDir: string;
  let subsystem: EcosystemExtensionsSubsystem;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mod-templates-'));
    subsystem = new EcosystemExtensionsSubsystem({
      persistencePath: path.join(tempDir, 'extensions.json'),
      persistToDisk: false,
    });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('stores raw prism template declarations on the mod record', async () => {
    const declarations = [
      {
        id: 'status-strip',
        name: 'Status Strip',
        description: 'Compact status pills.',
        category: 'metric',
        supportedChannels: ['web'],
        fields: [{ key: 'items', label: 'Items', type: 'string', list: true }],
        bodyHtml: '<div>{{#each items}}<span>{{items}}</span>{{/each}}</div>',
      },
    ];

    const result = await subsystem.apply({
      action: 'create_mod',
      mod: {
        id: 'demo',
        name: 'Demo',
        description: 'Demo mod',
        hooks: ['channel.before_send'],
        prismTemplates: declarations,
      },
    } as Record<string, unknown>);

    expect(result.success).toBe(true);
    const mod = subsystem.getDynamicMod('demo');
    expect(mod?.prismTemplates).toHaveLength(1);
    expect(mod?.prismTemplates?.[0]).toMatchObject({ id: 'status-strip' });
  });

  it('keeps valid lifecycle changes when a mod carries invalid template data', async () => {
    const result = await subsystem.apply({
      action: 'create_mod',
      mod: {
        id: 'broken-templates',
        name: 'Broken',
        description: 'Mod with malformed template payloads',
        hooks: ['channel.before_send'],
        prismTemplates: [{ id: 'BAD ID', name: 'Nope' }],
      },
    } as Record<string, unknown>);

    expect(result.success).toBe(true);
    const mod = subsystem.getDynamicMod('broken-templates');
    expect(mod?.enabled).toBe(true);
    expect(mod?.prismTemplates).toHaveLength(1);
  });
});
