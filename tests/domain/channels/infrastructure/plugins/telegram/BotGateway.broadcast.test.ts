import { BotGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/BotGateway';
import { config } from '../../../../../../src/shared/config/index';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('BotGateway role-aware broadcast recipients', () => {
  const originalAllowed = [...config.allowedUserIds];
  const originalRoles = { ...config.telegramUserRoles };

  afterEach(() => {
    (asPartial(config)).allowedUserIds = [...originalAllowed];
    (asPartial(config)).telegramUserRoles = { ...originalRoles };
  });

  it('filters recipients using the configured role map', () => {
    (asPartial(config)).allowedUserIds = ['100', '200', '300'];
    (asPartial(config)).telegramUserRoles = {
      '100': ['admin'],
      '200': ['operator'],
      '300': ['viewer'],
    };

    const gateway = asPartial(Object.create(BotGateway.prototype));

    expect(gateway.resolveBroadcastRecipients(['operator'])).toEqual(['200']);
    expect(gateway.resolveBroadcastRecipients(['admin', 'viewer'])).toEqual(['100', '300']);
  });
});
