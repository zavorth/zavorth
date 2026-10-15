import { ActivateCapabilitiesTool } from '../../../../src/domain/ecosystem/tools/ActivateCapabilitiesTool.js';
import { NaturalCapabilityDiscoveryService } from '../../../../src/domain/execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';
import {
  isToolExecutionFailure,
  parseSerializedToolFailure,
} from '../../../../src/domain/ecosystem/tools/ToolExecutionFailure.js';

/**
 * Runtime adapter coverage for the activate_capabilities meta-tool. The
 * adapter is the ToolRegistry-facing half of the canonical descriptor; every
 * failure must surface as a serialized ToolExecutionFailure payload (F1
 * contract) and successful calls must return the descriptor's activation
 * snapshot. Deterministic: the discovery service defaults to the offline
 * hashed embedder.
 */
describe('ActivateCapabilitiesTool runtime adapter', () => {
  it('exposes the canonical meta-tool schema', () => {
    const tool = new ActivateCapabilitiesTool(new NaturalCapabilityDiscoveryService());

    expect(tool.name).toBe('activate_capabilities');
    expect(tool.description).toContain('mid-turn');
    expect(tool.parameters).toEqual({
      type: 'object',
      properties: expect.objectContaining({
        query: expect.objectContaining({ type: 'string' }),
        family: expect.objectContaining({ type: 'string' }),
        tools: expect.objectContaining({ type: 'array' }),
      }),
      required: ['query'],
    });
  });

  it('activates indexed MCP capabilities from semantic intent through the registered surface', async () => {
    const discovery = new NaturalCapabilityDiscoveryService();
    discovery.indexMcpTools([
      {
        name: 'mcp_docker_sandbox',
        description: 'Spin up and manage isolated Docker containers and ephemeral sandboxes.',
        group: 'infrastructure',
        risk: 'safe',
      },
    ]);
    const tool = new ActivateCapabilitiesTool(discovery);

    const result = await tool.execute({
      query: 'I need to run an isolated docker container sandbox',
      tools: ['mcp_docker_sandbox'],
    });

    const payload = JSON.parse(result) as { activatedTools: string[]; summary: string };
    expect(payload.activatedTools).toContain('mcp_docker_sandbox');
    expect(payload.summary).toContain('Activated');
  });

  it('returns the canonical VALIDATION_ERROR failure payload when no activation input is given', async () => {
    const tool = new ActivateCapabilitiesTool(new NaturalCapabilityDiscoveryService());

    const result = await tool.execute({});

    const failure = parseSerializedToolFailure(result);
    expect(failure).not.toBeNull();
    expect(isToolExecutionFailure(failure)).toBe(true);
    expect(failure).toEqual(expect.objectContaining({
      success: false,
      code: 'VALIDATION_ERROR',
      recoverable: false,
    }));
  });

  it('returns the canonical NOT_FOUND failure payload for an unknown capability family', async () => {
    const tool = new ActivateCapabilitiesTool(new NaturalCapabilityDiscoveryService());

    const result = await tool.execute({ family: 'totally_unknown_family_xyz' });

    const failure = parseSerializedToolFailure(result);
    expect(failure).not.toBeNull();
    expect(failure).toEqual(expect.objectContaining({
      success: false,
      code: 'NOT_FOUND',
      recoverable: true,
      details: { requestedFamily: 'totally_unknown_family_xyz' },
    }));
  });
});
