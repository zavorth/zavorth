import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from '@jest/globals';
import { ZavorthPluginKernel } from '../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  evaluatePluginCompatibility,
  PluginConfigSchemaService,
} from '../../src/domain/ecosystem/plugins/PluginConfigSchemaService.js';

describe('Onda U3: Kernel Waterfall/Bail Middleware & Schema-Driven Plugin Config', () => {
  it('chains waterfall interceptors, supports bail short-circuiting, and disposes cleanly on disable', async () => {
    const kernel = new ZavorthPluginKernel();
    kernel.register({
      id: 'auth-headers',
      permissions: ['service.consume'],
      apply(ctx) {
        ctx.interceptWaterfall<Record<string, string>>('llm/request-headers', (headers) => ({
          ...headers,
          'x-zavorth-plugin': 'active',
        }));
        ctx.interceptBail<{ readonly tool: string }, { readonly blocked: boolean }>(
          'tools/pre-execute',
          (input) => (input.tool === 'forbidden' ? { blocked: true } : undefined),
        );
      },
    });

    const headers = await kernel.runWaterfall('llm/request-headers', { 'content-type': 'application/json' });
    expect(headers['x-zavorth-plugin']).toBe('active');

    const bailBlocked = await kernel.runBail('tools/pre-execute', { tool: 'forbidden' });
    expect(bailBlocked).toEqual({ blocked: true });

    const bailAllowed = await kernel.runBail('tools/pre-execute', { tool: 'read_file' });
    expect(bailAllowed).toBeUndefined();

    kernel.disable('auth-headers');
    const afterDisable = await kernel.runWaterfall('llm/request-headers', { 'content-type': 'application/json' });
    expect(afterDisable['x-zavorth-plugin']).toBeUndefined();
  });

  it('projects configSchema fields from plugin manifests, persists values, and checks compatibility', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-onda-u3-'));
    try {
      const pluginDir = path.join(tmp, 'plugins', 'acme-tool');
      fs.mkdirSync(pluginDir, { recursive: true });
      fs.writeFileSync(
        path.join(pluginDir, 'zavorth.plugin.json'),
        JSON.stringify({
          name: 'Acme Tool',
          version: '1.2.0',
          configSchema: [
            { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 5000 },
            { key: 'readOnly', label: 'Read-Only Mode', type: 'boolean', defaultValue: true },
          ],
        }),
        'utf8',
      );

      const svc = new PluginConfigSchemaService(tmp, path.join(tmp, 'data'));
      const schemas = svc.listConfigSchemas();
      expect(schemas).toHaveLength(1);
      expect(schemas[0]?.fields.map((f) => f.key)).toEqual(['timeoutMs', 'readOnly']);

      svc.saveConfigValues('acme-tool', { timeoutMs: 9000, readOnly: false });
      const reloaded = svc.listConfigSchemas();
      expect(reloaded[0]?.values).toEqual({ timeoutMs: 9000, readOnly: false });

      const compat = evaluatePluginCompatibility({
        pluginId: 'acme-tool',
        requiredEngineRange: '>=2.0.0',
        currentRuntimeVersion: '2.1.0',
        installScripts: ['sharp'],
        allowBuilds: [],
      });
      expect(compat.compatible).toBe(true);
      expect(compat.requiresScriptApproval).toBe(true);
      expect(compat.pendingScripts).toEqual(['sharp']);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
