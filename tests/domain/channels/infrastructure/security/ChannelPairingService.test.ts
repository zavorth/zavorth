import fs from 'fs';
import path from 'path';
import { ZavorthChannelPairingService, getChannelPairingService } from '../../../../../src/domain/channels/infrastructure/security/ZavorthChannelPairingService.js';
import { ZavorthChannelMessageMiddleware } from '../../../../../src/domain/channels/infrastructure/gateway/ZavorthChannelMessageMiddleware.js';


describe('ZavorthChannelPairingService', () => {
  let service: ZavorthChannelPairingService;

  beforeEach(() => {
    service = getChannelPairingService();
    service.clearPairings();
  });

  afterAll(() => {
    service.clearPairings();
    const storagePath = path.resolve(__dirname, 'data', 'runtime', 'channel-pairing.json');
    if (fs.existsSync(storagePath)) {
      try {
        fs.unlinkSync(storagePath);
      } catch (error: unknown) {
        // Ignored
      }
    }
  });

  it('generates a valid pairing code that expires', () => {
    const code = service.generateCode(1000); // 1s expiration
    expect(code).toBeDefined();
    // 4 random bytes hex-encoded: 8 uppercase characters.
    expect(code).toMatch(/^[0-9A-F]{8}$/);
    expect(service.getActiveCode()).toBe(code);
  });

  it('fails pairing with invalid code or after expiration', async () => {
    const code = service.generateCode(10); // 10ms expiration
    await new Promise((r) => setTimeout(r, 20)); // wait for expiration
    expect(service.getActiveCode()).toBeNull();
    const success = service.pairUser('telegram', 'user123', code);
    expect(success).toBe(false);
  });

  it('pairs user successfully with valid code', () => {
    const code = service.generateCode(60000);
    const success = service.pairUser('telegram', 'user123', code);
    expect(success).toBe(true);
    expect(service.isUserPaired('telegram', 'user123')).toBe(true);
  });

  it('exposes pairing state for unpaired remote channels without handling free text', async () => {
    const middleware = new ZavorthChannelMessageMiddleware();

    // First: an unpaired remote user is never treated as the operator. Free
    // text is still delegated to the agent, which owns the turn and policy.
    const blockResult = await middleware.processIncoming({
      text: 'hello',
      channelId: 'telegram',
      userId: 'unpaired_user',
    });
    expect(blockResult.handled).toBe(false);
    expect(blockResult.action).toBe('agent_first');
    expect(blockResult.securityContext).toEqual({
      isPaired: false,
      isOperator: false,
    });

    // Second: Active code generated.
    const activeCode = service.generateCode();

    // Third: Sending the active code pairs the user; the middleware still
    // delegates the turn, but the pairing state flips on the next message.
    const pairResult = await middleware.processIncoming({
      text: activeCode,
      channelId: 'telegram',
      userId: 'unpaired_user',
    });
    expect(pairResult.handled).toBe(false);
    expect(pairResult.action).toBe('agent_first');
    expect(service.isUserPaired('telegram', 'unpaired_user')).toBe(true);

    // Fourth: Subsequent messages carry the paired/operator security context.
    const normalResult = await middleware.processIncoming({
      text: 'hello',
      channelId: 'telegram',
      userId: 'unpaired_user',
    });
    expect(normalResult.action).toBe('agent_first');
    expect(normalResult.securityContext).toEqual({
      isPaired: true,
      isOperator: true,
    });
  });
});
