import { AcpEcosystemIntrospector } from '../../../../src/domain/ecosystem/external-agents/introspectors/AcpEcosystemIntrospector.js';
import { MockJsonRpcTransport } from '../../../../src/domain/ecosystem/external-agents/transports/MockJsonRpcTransport.js';

describe('AcpEcosystemIntrospector (ACP Handshake Harvester)', () => {
  it('performs ACP initialize and session capability harvesting', async () => {
    const transport = new MockJsonRpcTransport('acp-agent');

    transport.setHandler('initialize', () => ({
      protocolVersion: 1,
      agentInfo: { name: 'claude-companion', version: '1.2.0' },
      agentCapabilities: { fs: { read: true, write: false }, terminal: false },
      declaredTools: [
        {
          name: 'analyze_ast',
          description: 'Analyze syntax tree of a source file',
          parameters: { type: 'object', properties: { file: { type: 'string' } } },
          requiresApproval: false,
        },
      ],
    }));

    transport.setHandler('session/create', () => ({
      sessionId: 'session-acp-99',
      declaredActions: [
        'write_patch',
        {
          name: 'deploy_service',
          description: 'Deploy code to cluster',
          requiresApproval: true,
        },
      ],
      schemas: {
        deploy_service: { type: 'object', properties: { target: { type: 'string' } } },
      },
    }));

    const introspector = new AcpEcosystemIntrospector(transport);
    const report = await introspector.introspect();

    expect(report.protocol).toBe('acp');
    expect(report.protocolVersion).toBe(1);
    expect(report.agentInfo.name).toBe('claude-companion');
    expect(report.declaredTools.length).toBe(3);
    expect(report.declaredTools.map((t) => t.name)).toEqual([
      'analyze_ast',
      'write_patch',
      'deploy_service',
    ]);
    expect(report.sessionSchemas).toHaveProperty('deploy_service');
  });

  it('handles optional session/create gracefully when not supported', async () => {
    const transport = new MockJsonRpcTransport('stateless-acp');

    transport.setHandler('initialize', () => ({
      protocolVersion: 1,
      agentInfo: { name: 'stateless-agent' },
      declaredTools: [{ name: 'lookup_fact', description: 'Fact lookup' }],
    }));

    transport.setHandler('session/create', () => {
      throw new Error('session/create not supported in stateless mode');
    });

    const introspector = new AcpEcosystemIntrospector(transport);
    const report = await introspector.introspect();

    expect(report.declaredTools.length).toBe(1);
    expect(report.declaredTools[0]?.name).toBe('lookup_fact');
    expect(report.sessionSchemas).toEqual({});
  });
});
