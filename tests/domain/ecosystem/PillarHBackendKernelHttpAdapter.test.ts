import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  registerCoreSubsystemPluginsOnKernel,
} from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import { handleBackendKernelHttpRequest } from '../../../src/domain/ecosystem/plugins/BackendKernelHttpHandler.js';

const tempDirs: string[] = [];

function createTempProfilePath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pillar-h-'));
  tempDirs.push(dir);
  return path.join(dir, 'backend-plugin-profile.json');
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Pillar H: Agnostic BackendKernelHttpHandler', () => {
  it('serves snapshot, validates toggle/reload payloads, and returns 404 for unknown routes or plugins', () => {
    const profilePath = createTempProfilePath();
    const kernel = new ZavorthPluginKernel();
    const dispose = registerCoreSubsystemPluginsOnKernel(kernel);

    const getRes = handleBackendKernelHttpRequest('GET', '/api/plugins/kernel', undefined, kernel, profilePath);
    expect(getRes.status).toBe(200);
    expect(getRes.body.ok).toBe(true);

    const badToggle = handleBackendKernelHttpRequest(
      'POST',
      '/api/plugins/kernel/toggle',
      { pluginId: '' },
      kernel,
      profilePath,
    );
    expect(badToggle.status).toBe(400);
    expect(badToggle.body).toEqual({ ok: false, error: 'INVALID_TOGGLE_PAYLOAD' });

    const missingPlugin = handleBackendKernelHttpRequest(
      'POST',
      '/api/plugins/kernel/toggle',
      { pluginId: 'non.existent.plugin', enabled: false },
      kernel,
      profilePath,
    );
    expect(missingPlugin.status).toBe(404);

    const validToggle = handleBackendKernelHttpRequest(
      'POST',
      '/api/plugins/kernel/toggle',
      { pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.memory, enabled: false },
      kernel,
      profilePath,
    );
    expect(validToggle.status).toBe(200);
    expect(kernel.getService('memory.manager')).toBeUndefined();

    const validReload = handleBackendKernelHttpRequest(
      'POST',
      '/api/plugins/kernel/reload',
      { pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.providers },
      kernel,
      profilePath,
    );
    expect(validReload.status).toBe(200);

    const unknownRoute = handleBackendKernelHttpRequest('GET', '/api/plugins/unknown', undefined, kernel, profilePath);
    expect(unknownRoute.status).toBe(404);

    dispose();
  });
});
