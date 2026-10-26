import fs from 'fs';
import { ZavorthBridgeControlService } from '../../../src/application/services/ZavorthBridgeControlService.js';
import { config } from '../../../src/shared/config/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthBridgeControlService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    config.zavorthBridgeStartNewConversationPerTask = false;
  });

  it('parses noisy script output by extracting the JSON payload', () => {
    const service = asPartial(Object.create(ZavorthBridgeControlService.prototype));

    const parsed = service.parseJsonPayload(
      'Starting ZavorthBridge...\n{"ok":true,"stage":"status"}\nDone.',
      'test output',
    );

    expect(parsed).toEqual({ ok: true, stage: 'status' });
  });

  it('returns an empty allowlist when the models file is malformed', async () => {
    const service = asPartial(Object.create(ZavorthBridgeControlService.prototype));
    jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    jest.spyOn(fs.promises, 'readFile').mockResolvedValue(asPartial('{invalid json'));

    await expect(service.getAllowedModels()).resolves.toEqual([]);
  });

  it('keeps the current prompt conversation by default when stabilizing the surface', async () => {
    const service = asPartial(Object.create(ZavorthBridgeControlService.prototype));
    config.zavorthBridgeStartNewConversationPerTask = false;
    service.bridge = {
      isOnline: jest.fn().mockResolvedValue(true),
      readStatus: jest.fn().mockResolvedValue({ instanceId: 'bridge-1' }),
      supports: jest.fn().mockResolvedValue(true),
      startNewConversation: jest.fn().mockResolvedValue({ ok: true }),
      executeCommand: jest.fn().mockResolvedValue({ ok: true }),
    };

    await service.stabilizePromptSurface();

    expect(service.bridge.startNewConversation).not.toHaveBeenCalled();
    expect(service.bridge.executeCommand).toHaveBeenCalledWith(
      'zavorthBridge.openAgent',
      [],
      undefined,
      5000,
      'bridge-1',
    );
  });
});
