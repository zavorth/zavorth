import { createDistributedRelayCommandDescriptor } from '../../../../src/domain/execution/infrastructure/commands/builtin/DistributedRelayCommandDescriptor.js';
import { type CommandExecutionContext } from '../../../../src/domain/execution/infrastructure/commands/application/contracts/UniversalCommandContract.js';

describe('DistributedRelayCommandDescriptor (/relay)', () => {
  const ownerRef = 'owner-1';
  const ownerCtx: CommandExecutionContext = { userId: ownerRef, channel: 'telegram' };
  const observerCtx: CommandExecutionContext = { userId: 'stranger-9', channel: 'telegram' };

  function buildDeps() {
    const relayControl = {
      status: jest.fn().mockReturnValue({
        enabled: true,
        attached: true,
        endpointUrl: 'https://fleet.example.com',
        configuredAt: '2026-05-18T10:00:00.000Z',
      }),
      activate: jest.fn().mockReturnValue({ ok: true, reason: 'Relay attached to the middleware chain.' }),
      deactivate: jest.fn().mockReturnValue({ ok: true, reason: 'Relay deactivated and disabled.' }),
    };
    const ownerVerifier = {
      isOwnerOnSurface: (input: { surface: string; platformActorRef: string }) =>
        input.platformActorRef === ownerRef,
    };
    return { relayControl, ownerVerifier };
  }

  it('is born with the governance shape: id, aliases, sensitive risk, approval required', () => {
    const descriptor = createDistributedRelayCommandDescriptor(buildDeps());

    expect(descriptor.id).toBe('distributed.relay');
    expect(descriptor.toolName).toBe('manage_distributed_relay');
    expect(descriptor.slashAliases).toContain('/relay');
    expect(descriptor.riskLevel).toBe('sensitive_approval_required');
    expect(descriptor.requiresApproval).toBe(true);
  });

  it('fails closed for a non-owner in every action (status included)', async () => {
    const descriptor = createDistributedRelayCommandDescriptor(buildDeps());

    const result = await descriptor.execute({ action: 'status' }, observerCtx);

    expect(result.success).toBe(false);
    expect(result.error).toBe('OWNER_REQUIRED');
  });

  it('status returns the relay state for the owner', async () => {
    const shared = buildDeps();
    const descriptor = createDistributedRelayCommandDescriptor(shared);

    const result = await descriptor.execute({ action: 'status' }, ownerCtx);

    expect(result.success).toBe(true);
    expect(shared.relayControl.status).toHaveBeenCalled();
    expect((result.data as { endpointUrl?: string } | undefined)?.endpointUrl).toBe('https://fleet.example.com');
  });

  it('connect requires an endpoint', async () => {
    const descriptor = createDistributedRelayCommandDescriptor(buildDeps());

    const result = await descriptor.execute({ action: 'connect' }, ownerCtx);

    expect(result.success).toBe(false);
    expect(result.error).toBe('MISSING_ENDPOINT');
  });

  it('connect activates the relay for the owner with endpoint', async () => {
    const shared = buildDeps();
    const descriptor = createDistributedRelayCommandDescriptor(shared);

    const result = await descriptor.execute(
      { action: 'connect', endpoint: 'http://127.0.0.1:9100', token: 'fleet-secret' },
      ownerCtx,
    );

    expect(result.success).toBe(true);
    expect(shared.relayControl.activate).toHaveBeenCalledWith({
      endpointUrl: 'http://127.0.0.1:9100',
      bearerToken: 'fleet-secret',
      surface: 'telegram',
      platformActorRef: ownerRef,
    });
  });

  it('disconnect calls deactivate for the owner', async () => {
    const shared = buildDeps();
    const descriptor = createDistributedRelayCommandDescriptor(shared);

    const result = await descriptor.execute({ action: 'disconnect' }, ownerCtx);

    expect(result.success).toBe(true);
    expect(shared.relayControl.deactivate).toHaveBeenCalled();
  });

  it('unknown action returns UNKNOWN_ACTION without racing the chain', async () => {
    const shared = buildDeps();
    const descriptor = createDistributedRelayCommandDescriptor(shared);

    const result = await descriptor.execute({ action: 'explode' as never }, ownerCtx);

    expect(result.success).toBe(false);
    expect(result.error).toBe('UNKNOWN_ACTION');
    expect(shared.relayControl.activate).not.toHaveBeenCalled();
  });
});
