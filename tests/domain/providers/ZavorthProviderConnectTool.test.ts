import { describe, expect, it } from '@jest/globals';
import { ZavorthProviderConnectTool } from '../../../src/domain/providers/infrastructure/tools/ZavorthProviderConnectTool.js';

describe('ZavorthProviderConnectTool', () => {
  it('exposes the canonical tool definition for the LLM', () => {
    const tool = new ZavorthProviderConnectTool();
    const definition = tool.getDefinition();
    expect(definition.name).toBe('zavorth_provider_connect');
    expect(definition.parameters.required).toContain('provider_id');
    expect(definition.parameters.required).toContain('base_url');
    expect(definition.parameters.properties).toHaveProperty('api_key');
  });

  it('requires provider_id and base_url', async () => {
    const tool = new ZavorthProviderConnectTool();
    await expect(tool.execute({ base_url: 'https://api.test.com' })).rejects.toThrow('provider_id is required');
    await expect(tool.execute({ provider_id: 'test' })).rejects.toThrow('base_url is required');
  });
});
