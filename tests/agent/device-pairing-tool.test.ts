import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CockpitDatabase } from '../../src/domain/gateway/zavorth-gateway-control-socket/cockpit/CockpitDatabase.js';
import { CockpitDeviceRegistryAdapter } from '../../src/domain/gateway/zavorth-gateway-control-socket/cockpit/CockpitDeviceRegistryAdapter.js';
import { DevicePairingTool } from '../../src/domain/ecosystem/tools/DevicePairingTool.js';

describe('DevicePairingTool (chat-first pairing)', () => {
  let db: CockpitDatabase;
  let tool: DevicePairingTool;

  beforeEach(() => {
    db = new CockpitDatabase({ dbPath: ':memory:' });
    const adapter = new CockpitDeviceRegistryAdapter({
      db,
      now: () => 1_700_000_000_000,
    });
    tool = new DevicePairingTool({ adapter });
  });

  afterEach(() => {
    db.close();
  });

  it('requests, approves, renames, rotates tokens, and removes a paired companion device', async () => {
    const reqJson = JSON.parse(
      await tool.execute({ action: 'request', platform: 'ios', deviceId: 'iphone-operator' }),
    ) as {
      ok: boolean;
      pairingUri: string;
      result: { requestId: string; deviceId: string };
    };
    expect(reqJson.ok).toBe(true);
    expect(reqJson.result.deviceId).toBe('iphone-operator');
    expect(reqJson.pairingUri).toContain('zavorth://pair?');

    const listBefore = JSON.parse(await tool.execute({ action: 'list' })) as {
      ok: boolean;
      result: { pending: Array<{ requestId: string }>; paired: Array<{ deviceId: string }> };
    };
    expect(listBefore.ok).toBe(true);
    expect(listBefore.result.pending).toHaveLength(1);
    expect(listBefore.result.paired).toHaveLength(0);

    const approveJson = JSON.parse(
      await tool.execute({ action: 'approve', requestId: reqJson.result.requestId }),
    ) as { ok: boolean };
    expect(approveJson.ok).toBe(true);

    const renameJson = JSON.parse(
      await tool.execute({ action: 'rename', deviceId: 'iphone-operator', label: 'Operator iPhone' }),
    ) as { ok: boolean; result: { label: string } };
    expect(renameJson.ok).toBe(true);
    expect(renameJson.result.label).toBe('Operator iPhone');

    const rotateJson = JSON.parse(
      await tool.execute({ action: 'rotate_token', deviceId: 'iphone-operator' }),
    ) as { ok: boolean; result: { token?: string; tokenDelivery: string } };
    expect(rotateJson.ok).toBe(true);
    expect(rotateJson.result.tokenDelivery).toBe('withheld-cross-device');
    expect(rotateJson.result.token).toBeUndefined();

    const removeJson = JSON.parse(
      await tool.execute({ action: 'remove', deviceId: 'iphone-operator' }),
    ) as { ok: boolean };
    expect(removeJson.ok).toBe(true);
  });
});
