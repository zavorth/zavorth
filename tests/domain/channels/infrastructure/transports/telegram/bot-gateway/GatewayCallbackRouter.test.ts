import type { Context } from 'grammy';
import { GatewayCallbackRouter } from '../../../../../../../src/domain/channels/infrastructure/transports/telegram/bot-gateway/GatewayCallbackRouter.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('GatewayCallbackRouter', () => {
  function createRouter(overrides: Record<string, unknown> = {}) {
    const deps = {
      handleHubCallback: jest.fn().mockResolvedValue(undefined),
      handlePermissionCallback: jest.fn().mockResolvedValue(undefined),
      handleEchoApprovalCallback: jest.fn().mockResolvedValue(undefined),
      handleMnemosCallback: jest.fn().mockResolvedValue(undefined),
      handleExperienceActionCardCallback: jest.fn().mockResolvedValue(undefined),
      handleStatusAction: jest.fn().mockResolvedValue(undefined),
      handleHelpAction: jest.fn().mockResolvedValue(undefined),
      handleAuditAction: jest.fn().mockResolvedValue(undefined),
      handleModeAction: jest.fn().mockResolvedValue(undefined),
      handleModelsAction: jest.fn().mockResolvedValue(undefined),
      handleSurfaceCommandCallback: jest.fn().mockResolvedValue(undefined),
      logError: jest.fn(),
      ...overrides,
    };

    return {
      deps,
      router: new GatewayCallbackRouter(deps),
    };
  }

  function createCtx(overrides: Record<string, unknown> = {}) {
    return asPartial<Context>({
      answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
      deleteMessage: jest.fn().mockResolvedValue(undefined),
      msg: { message_id: 10 },
      ...overrides,
    });
  }

  it('routes inline permission callbacks without adding a duplicate ack', async () => {
    const { deps, router } = createRouter();
    const ctx = createCtx();

    await router.handleCallback(ctx, 'perm:approve:abc123');

    expect(deps.handlePermissionCallback).toHaveBeenCalledWith(ctx, 'perm:approve:abc123');
    expect(ctx.answerCallbackQuery).not.toHaveBeenCalled();
  });

  it('acknowledges menu callbacks before invoking the menu action', async () => {
    const { deps, router } = createRouter();
    const ctx = createCtx();

    await router.handleCallback(ctx, 'menu_models');

    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith();
    expect(deps.handleModelsAction).toHaveBeenCalledWith(ctx);
  });

  it('keeps delete callbacks idempotent for stale messages', async () => {
    const { router } = createRouter();
    const ctx = createCtx({
      deleteMessage: jest.fn().mockRejectedValue(new Error('message gone')),
    });

    await router.handleCallback(ctx, 'action:delete');

    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith();
  });

  it('routes safe command-like surface callbacks through the shared command callback handler', async () => {
    const { deps, router } = createRouter();
    const ctx = createCtx();

    await router.handleCallback(ctx, '/channels status whatsapp');

    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith();
    expect(deps.handleSurfaceCommandCallback).toHaveBeenCalledWith(ctx, '/channels status whatsapp');
  });

  it('rejects forged mutating shared-surface callbacks', async () => {
    const { deps, router } = createRouter();
    const ctx = createCtx();

    await router.handleCallback(ctx, '/channels logout whatsapp');

    expect(deps.handleSurfaceCommandCallback).not.toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Command not recognized.' });
  });

  it('retires the legacy selfmod: callback prefix: old buttons hit the unknown-callback ack and never execute', async () => {
    const { deps, router } = createRouter();
    const ctx = createCtx();

    await router.handleCallback(ctx, 'selfmod:apply:abc123');
    await router.handleCallback(ctx, 'selfmod:reject');

    // The proposal cards now emit /approve <permission_id>, which routes through
    // the shared-surface command fallback. The retired prefix must not execute
    // anything: both legacy shapes fall through to the unknown-callback ack.
    expect(deps.handleSurfaceCommandCallback).not.toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Command not recognized.' });
    expect(ctx.answerCallbackQuery).toHaveBeenCalledTimes(2);
  });

  it('reports callback errors through the injected logger and user ack', async () => {
    const { deps, router } = createRouter({
      handleStatusAction: jest.fn().mockRejectedValue(new Error('boom')),
    });
    const ctx = createCtx();

    await router.handleCallback(ctx, 'menu_status');

    expect(deps.logError).toHaveBeenCalledWith('boom');
    expect(ctx.answerCallbackQuery).toHaveBeenLastCalledWith({ text: 'Error processing.' });
  });
});
