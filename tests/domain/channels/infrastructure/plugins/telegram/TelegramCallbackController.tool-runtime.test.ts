import { TelegramCallbackController } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramCallbackController';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramCallbackController Echo callbacks', () => {
  it('routes echo callbacks to the Echo approval handler', async () => {
    const handleEchoApprovalCallback = jest.fn();
    const controller = new TelegramCallbackController({
      handleHubCallback: jest.fn(),
      handlePermissionCallback: jest.fn(),
      handleEchoApprovalCallback,
      handleExperienceActionCardCallback: jest.fn(),
      handleStatusAction: jest.fn(),
      handleHelpAction: jest.fn(),
      handleAuditAction: jest.fn(),
      handleModeAction: jest.fn(),
      handleModelsAction: jest.fn(),
    });
    const ctx = asPartial({
      answerCallbackQuery: jest.fn(),
    });

    await controller.handleCallback(ctx, 'echo:approve:approval-echo-1');

    expect(handleEchoApprovalCallback).toHaveBeenCalledWith(ctx, 'echo:approve:approval-echo-1');
    expect(ctx.answerCallbackQuery).not.toHaveBeenCalledWith({ text: 'Comando nao reconhecido.' });
  });
});
