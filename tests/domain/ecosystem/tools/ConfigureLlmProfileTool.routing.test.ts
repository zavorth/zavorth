import fs from 'fs';
import os from 'os';
import path from 'path';
import { ConfigureLlmProfileTool } from '../../../../src/domain/ecosystem/tools/ConfigureLlmProfileTool';
import { FABRIC_ROUTING_ENV_KEY } from '../../../../src/domain/providers/infrastructure/fabric/FabricRoutingActivation';

describe('ConfigureLlmProfileTool routing activation', () => {
  let tmp: string;
  let envFilePath: string;
  const originalFlag = process.env[FABRIC_ROUTING_ENV_KEY];

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-llm-routing-'));
    envFilePath = path.join(tmp, '.env');
    delete process.env[FABRIC_ROUTING_ENV_KEY];
  });

  afterEach(() => {
    if (originalFlag === undefined) {
      delete process.env[FABRIC_ROUTING_ENV_KEY];
    } else {
      process.env[FABRIC_ROUTING_ENV_KEY] = originalFlag;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('reports intelligent routing as disabled by default', async () => {
    const tool = new ConfigureLlmProfileTool({ envFilePath });

    const result = JSON.parse(await tool.execute({ action: 'routing_status' }));

    expect(result.status).toBe('success');
    expect(result.enabled).toBe(false);
    expect(result.defaultState).toBe('disabled');
    expect(result.envKey).toBe(FABRIC_ROUTING_ENV_KEY);
    expect(result.envFilePath).toBe(envFilePath);
    expect(result.message).toMatch(/routing_enable/);
  });

  it('enables and disables routing persistently', async () => {
    const tool = new ConfigureLlmProfileTool({ envFilePath });

    const enabled = JSON.parse(await tool.execute({ action: 'routing_enable' }));
    expect(enabled.routing_enabled).toBe(true);
    expect(enabled.envValue).toBe('enabled');
    expect(process.env[FABRIC_ROUTING_ENV_KEY]).toBe('enabled');
    expect(fs.readFileSync(envFilePath, 'utf8')).toContain('ZAVORTH_FABRIC_ROUTING=enabled');

    const status = JSON.parse(await tool.execute({ action: 'routing_status' }));
    expect(status.enabled).toBe(true);

    const disabled = JSON.parse(await tool.execute({ action: 'routing_disable' }));
    expect(disabled.routing_enabled).toBe(false);
    expect(process.env[FABRIC_ROUTING_ENV_KEY]).toBe('disabled');
    expect(fs.readFileSync(envFilePath, 'utf8')).toContain('ZAVORTH_FABRIC_ROUTING=disabled');
  });

  it('mentions routing actions when the action is unknown', async () => {
    const tool = new ConfigureLlmProfileTool({ envFilePath });

    await expect(tool.execute({ action: 'teleport' })).rejects.toThrow(/routing_status/);
  });
});
