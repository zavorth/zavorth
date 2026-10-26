import { resolveInvocationChain } from '../../../src/application/external-agents/TransportChainResolverService.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

describe('Transport Elevation & Capability Notices (PLANO-5 L1-B / U7)', () => {
  it('automatically elevates invocation chain to richest transport (acp > http > cli > pty)', () => {
    const chain = resolveInvocationChain({
      adapter: 'cli',
      command: 'claude-agent',
      args: ['--cli'],
      endpoint: null,
      promptMode: 'arg',
      transports: [
        {
          kind: 'pty',
          command: 'claude-agent',
          args: ['--interactive'],
          endpoint: null,
          promptMode: 'stdin',
          lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 5, error: null },
        },
        {
          kind: 'cli',
          command: 'claude-agent',
          args: ['--headless'],
          endpoint: null,
          promptMode: 'arg',
          lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 2, error: null },
        },
        {
          kind: 'acp',
          command: 'claude-agent',
          args: ['--acp-server'],
          endpoint: null,
          promptMode: 'json',
          lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null },
        },
      ],
    });

    expect(chain.length).toBe(3);
    // Automatic elevation puts ACP first, then CLI, then PTY
    expect(chain[0].kind).toBe('acp');
    expect(chain[1].kind).toBe('cli');
    expect(chain[2].kind).toBe('pty');
  });

  it('declares capability flags in gateway receipts for CLI/PTY vs ACP', async () => {
    const gateway = new ZavorthExternalAgentGatewayService();

    gateway.registerProfile({
      id: 'cli-agent',
      adapter: 'cli',
      command: 'echo',
      enableLive: true,
      approvalGranted: true,
    });

    const receipt = await gateway.invoke({
      profileId: 'cli-agent',
      prompt: 'test prompt',
      approvalGranted: true,
    });

    expect(receipt.capabilities).toBeDefined();
    expect(receipt.capabilities?.toolCallInterception).toBe(false);
    expect(receipt.capabilities?.structuredProgress).toBe(false);
    expect(receipt.capabilities?.fileChangeTracking).toBe(true);
    expect(receipt.capabilities?.liveCredentialBroker).toBe(true);
  });
});
