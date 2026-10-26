import { BotGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/BotGateway';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('BotGateway telemetry', () => {
  it('records incoming message events without blocking the flow', async () => {
    const gateway = asPartial(Object.create(BotGateway.prototype));
    gateway.telemetryRuntime = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    await gateway.recordIncomingMessageTelemetry('chat-1', 'user-1', '/status', 'private');

    expect(gateway.telemetryRuntime.record).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'bot-gateway',
        eventType: 'telegram.message_received',
        status: 'received',
        payload: expect.objectContaining({
          chatId: 'chat-1',
          userId: 'user-1',
          isCommand: true,
        }),
      }),
    );
  });
});
