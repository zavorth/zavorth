import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { PluginMeshDiscoveryService } from '../../../src/domain/onboarding/domain/services/PluginMeshDiscoveryService.js';
import type { PluginDiscoveryService } from '../../../src/domain/ecosystem/application/PluginDiscoveryService.js';
import type { ZavorthPluginDiscoverySnapshot } from '../../../src/contracts/core/PluginRuntimeContract.js';

describe('PluginMeshDiscoveryService', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-plugin-mesh-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('transforms plugin discovery snapshot and categorizes plugins dynamically', async () => {
    const mockSnapshot: ZavorthPluginDiscoverySnapshot = {
      contractVersion: 'zavorth-plugin-runtime/1',
      generatedAt: '2026-11-05T12:00:00.000Z',
      runtimeApiVersion: '1.0.0',
      totalDiscovered: 4,
      bySource: { bundled: 4, workspace: 0, user: 0 },
      plugins: [
        {
          pluginId: 'zavorth.channel.telegram',
          state: { installed: true, enabled: true },
          sourceKind: 'bundled',
          priority: 1,
          manifestPath: '/mock/telegram/plugin.json',
          directory: '/mock/telegram',
          manifest: {
            id: 'zavorth.channel.telegram',
            label: 'Telegram Bot Connector',
            description: 'Bi-directional Telegram messaging channel for Zavorth',
            version: '1.0.0',
            entry: 'index.js',
            capabilities: { messaging: true },
          },
        },
        {
          pluginId: 'zavorth.tool.git-repo-map',
          state: { installed: true, enabled: true },
          sourceKind: 'bundled',
          priority: 2,
          manifestPath: '/mock/git/plugin.json',
          directory: '/mock/git',
          manifest: {
            id: 'zavorth.tool.git-repo-map',
            label: 'Git Repository Mapper',
            description: 'Developer tools to analyze git trees, diffs, and commits',
            version: '1.0.0',
            entry: 'index.js',
            capabilities: { codeReview: true },
          },
        },
        {
          pluginId: 'zavorth.tool.web-crawler',
          state: { installed: false, enabled: false },
          sourceKind: 'bundled',
          priority: 3,
          manifestPath: '/mock/web/plugin.json',
          directory: '/mock/web',
          manifest: {
            id: 'zavorth.tool.web-crawler',
            label: 'Web Browser and Scraper',
            description: 'Autonomous web search, scraping, and live page inspection',
            version: '1.0.0',
            entry: 'index.js',
          },
        },
        {
          pluginId: 'zavorth.tool.pdf-analyzer',
          state: { installed: true, enabled: true },
          sourceKind: 'bundled',
          priority: 4,
          manifestPath: '/mock/pdf/plugin.json',
          directory: '/mock/pdf',
          manifest: {
            id: 'zavorth.tool.pdf-analyzer',
            label: 'PDF Reader',
            description: 'Extract and summarize document notes and contracts',
            version: '1.0.0',
            entry: 'index.js',
          },
        },
      ],
    };

    const mockPluginDiscovery = {
      discover: () => mockSnapshot,
    } as unknown as PluginDiscoveryService;

    const service = new PluginMeshDiscoveryService({
      projectRoot: tempDir,
      pluginDiscoveryService: mockPluginDiscovery,
    });

    const plugins = await service.discover();

    expect(plugins).toHaveLength(4);

    const telegram = plugins.find((p) => p.id === 'zavorth.channel.telegram');
    expect(telegram?.category).toBe('channel');
    expect(telegram?.installed).toBe(true);
    expect(telegram?.capabilities).toContain('messaging');

    const git = plugins.find((p) => p.id === 'zavorth.tool.git-repo-map');
    expect(git?.category).toBe('coding');
    expect(git?.capabilities).toContain('codeReview');

    const web = plugins.find((p) => p.id === 'zavorth.tool.web-crawler');
    expect(web?.category).toBe('web');
    expect(web?.installed).toBe(false);

    const pdf = plugins.find((p) => p.id === 'zavorth.tool.pdf-analyzer');
    expect(pdf?.category).toBe('productivity');
  });

  it('recovers gracefully with empty array if discovery throws', async () => {
    const brokenPluginDiscovery = {
      discover: () => {
        throw new Error('EACCES permission denied');
      },
    } as unknown as PluginDiscoveryService;

    const service = new PluginMeshDiscoveryService({
      projectRoot: tempDir,
      pluginDiscoveryService: brokenPluginDiscovery,
    });

    const plugins = await service.discover();
    expect(plugins).toEqual([]);
  });
});
