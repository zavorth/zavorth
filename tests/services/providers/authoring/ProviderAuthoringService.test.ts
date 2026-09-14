import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ProviderAuthoringService } from '../../../../src/services/providers/authoring/ProviderAuthoringService.js';
import { ProviderPluginSeam } from '../../../../src/providers/plugin/ProviderPluginSeam.js';

describe('ProviderAuthoringService', () => {
  const tmpDir = path.join(os.tmpdir(), `zavorth-authoring-test-${Date.now()}`);

  beforeAll(() => {
    fs.mkdirSync(tmpDir, { recursive: true });
  });

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Best effort cleanup
    }
  });

  it('scaffolds manifest and entrypoint files for custom provider and registers into seam', async () => {
    const service = new ProviderAuthoringService();
    const result = await service.authorProvider({
      providerId: 'custom-author-mock',
      label: 'Custom Author Mock',
      baseUrl: 'http://127.0.0.1:8080/v1',
      defaultModel: 'custom-v1',
      protocol: 'openai_compatible',
      targetDir: path.join(tmpDir, 'custom-author-mock'),
      skipHarness: true, // skip live network probe in unit test
    });

    expect(result.registered).toBe(true);
    expect(fs.existsSync(result.manifestPath)).toBe(true);
    expect(fs.existsSync(result.entrypointPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(result.manifestPath, 'utf8'));
    expect(manifest.id).toBe('custom-author-mock');
    expect(manifest.protocol).toBe('openai_compatible');

    expect(ProviderPluginSeam.has('custom-author-mock')).toBe(true);
    const registered = ProviderPluginSeam.get('custom-author-mock');
    expect(registered?.metadata.label).toBe('Custom Author Mock');
  });

  it('throws an error if providerId is empty', async () => {
    const service = new ProviderAuthoringService();
    await expect(
      service.authorProvider({
        providerId: '',
        baseUrl: 'http://localhost',
        defaultModel: 'm1',
      }),
    ).rejects.toThrow('providerId is required');
  });
});
