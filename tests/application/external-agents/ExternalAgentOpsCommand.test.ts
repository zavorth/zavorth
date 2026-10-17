import {
  ExternalAgentOpsCommandService,
  type ExternalAgentOpsGatewayPort,
} from '../../../src/application/external-agents/ExternalAgentOpsCommandService.js';

type InvokeSpyInput = Parameters<ExternalAgentOpsGatewayPort['invoke']>[0];

function stubGateway(overrides: Partial<ExternalAgentOpsGatewayPort> = {}): ExternalAgentOpsGatewayPort {
  const invocations: InvokeSpyInput[] = [];
  const gateway: ExternalAgentOpsGatewayPort = {
    buildRegistrySnapshot: () =>
      ({ profiles: [{ id: 'claude-code', label: 'Claude Code' }] }) as ReturnType<ExternalAgentOpsGatewayPort['buildRegistrySnapshot']>,
    renderRegistryText: () => 'REGISTRY-TEXT',
    invoke: async (input) => {
      invocations.push(input);
      return { id: 'receipt-1', status: 'ok' } as Awaited<ReturnType<ExternalAgentOpsGatewayPort['invoke']>>;
    },
    renderReceiptText: () => 'RECEIPT-TEXT',
    ...overrides,
  };
  return Object.assign(gateway, { invocations });
}

describe('ExternalAgentOpsCommandService (Phase P1.a part 3) — channel-neutral dispatch', () => {
  it('returns identical canonical output regardless of the emitting channel', async () => {
    const ops = new ExternalAgentOpsCommandService(stubGateway());
    const telegram = await ops.dispatch({ action: 'list', channelOrigin: 'telegram' });
    const cli = await ops.dispatch({ action: 'list', channelOrigin: 'cli' });
    const web = await ops.dispatch({ action: 'list', channelOrigin: 'web' });
    const whatsapp = await ops.dispatch({ action: 'list' });
    expect(telegram.text).toBe('REGISTRY-TEXT');
    expect(cli.text).toBe(telegram.text);
    expect(web.text).toBe(telegram.text);
    expect(whatsapp.text).toBe(telegram.text);
    expect(telegram.channelOrigin).toBe('telegram');
    expect(whatsapp.channelOrigin).toBeNull();
  });

  it('health reports registry profile counts', async () => {
    const ops = new ExternalAgentOpsCommandService(stubGateway());
    const result = await ops.dispatch({ action: 'health', channelOrigin: 'web' });
    expect(result.status).toBe('ok');
    expect(result.text).toContain('1 profile(s) registered');
    expect(result.text).toContain('REGISTRY-TEXT');
  });

  it('inspect returns the matched profile detail and fails closed on misses', async () => {
    const ops = new ExternalAgentOpsCommandService(stubGateway());
    const found = await ops.dispatch({ action: 'inspect', targetId: 'claude-code' });
    expect(found.status).toBe('ok');
    expect(found.text).toContain('claude-code');
    const missingId = await ops.dispatch({ action: 'inspect', targetId: 'nope' });
    expect(missingId.status).toBe('error');
    const noTarget = await ops.dispatch({ action: 'inspect' });
    expect(noTarget.status).toBe('error');
    expect(noTarget.text).toContain('requires a target agent id');
  });

  it('invoke maps approval semantics: unapproved dispatches dry-run', async () => {
    const gateway = stubGateway();
    const ops = new ExternalAgentOpsCommandService(gateway);
    const result = await ops.dispatch({
      action: 'invoke',
      targetId: 'claude-code',
      prompt: 'refactor the module',
      approved: false,
      channelOrigin: 'telegram',
    });
    expect(result.status).toBe('ok');
    expect(result.text).toBe('RECEIPT-TEXT');
    expect(result.invocationId).toBe('receipt-1');
    const spy = (gateway as unknown as { invocations: InvokeSpyInput[] }).invocations;
    expect(spy).toHaveLength(1);
    expect(spy[0]?.dryRun).toBe(true);
    expect(spy[0]?.profileId).toBe('claude-code');
  });

  it('invoke fails closed without target or prompt', async () => {
    const ops = new ExternalAgentOpsCommandService(stubGateway());
    const noPrompt = await ops.dispatch({ action: 'invoke', targetId: 'claude-code' });
    expect(noPrompt.status).toBe('error');
    const noTarget = await ops.dispatch({ action: 'invoke', prompt: 'x' });
    expect(noTarget.status).toBe('error');
  });

  it('unknown actions fail closed', async () => {
    const ops = new ExternalAgentOpsCommandService(stubGateway());
    const result = await ops.dispatch({ action: 'bogus' as 'list', channelOrigin: 'cli' });
    expect(result.status).toBe('error');
    expect(result.text).toContain("Unknown action 'bogus'");
  });
});
