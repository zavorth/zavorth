import fs from 'fs';
import os from 'os';
import path from 'path';

type CommandCatalogModule = typeof import('../../../../../../src/domain/channels/application/commands/ChannelCommandCatalog');

describe('commandCatalog plugin integration', () => {
  const originalPluginDir = process.env.ZAVORTH_CAPABILITY_PLUGINS_DIR;

  afterEach(() => {
    if (originalPluginDir === undefined) {
      delete process.env.ZAVORTH_CAPABILITY_PLUGINS_DIR;
    } else {
      process.env.ZAVORTH_CAPABILITY_PLUGINS_DIR = originalPluginDir;
    }
    jest.resetModules();
  });

  it('exposes plugin commands, aliases and executors through the command catalog', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-command-catalog-plugin-'));
    const pluginFile = path.join(tempDir, 'shipfix.json');
    fs.writeFileSync(
      pluginFile,
      JSON.stringify({
        id: 'plugin-shipfix',
        label: 'Ship Fix',
        type: 'workflow',
        description: 'Workflow ship via plugin.',
        intent: 'workflow_execution',
        executor_preference: 'workflow:ship',
        dispatch_mode: 'execution',
        routing_reason: 'Workflow ship plugado via manifest.',
        routing_confidence: 1,
        command: {
          command: 'shipfix',
          aliases: ['sf'],
          explicit_executor: 'workflow:ship',
          description: 'Executa o workflow ship.',
          usage: '<objetivo>',
          section: 'execution',
        },
      }),
      'utf8',
    );

    process.env.ZAVORTH_CAPABILITY_PLUGINS_DIR = tempDir;
    jest.resetModules();

    // Re-require after resetModules so the catalog rebuilds from the temp plugin dir (CJS-safe fresh instance).
    // jest.resetModules only clears the jest require cache; the global require is the only way to get the fresh module.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const catalogModule = require('../../../../../../src/domain/channels/application/commands/ChannelCommandCatalog') as CommandCatalogModule & {
      default?: CommandCatalogModule;
    };
    const catalog = catalogModule.default ?? catalogModule;

    try {
      expect(catalog.resolveCommandAlias('/sf')).toBe('/shipfix');
      expect(catalog.getExplicitExecutorForCommand('/shipfix')).toBe('workflow:ship');
      expect(catalog.isKnownCommand('/shipfix')).toBe(true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
