import { buildCapabilityMatrix, readCapabilitySupport } from '../../../../src/domain/ecosystem/mcp/CapabilityNegotiation.js';

describe('F26.1 capability negotiation', () => {
  it('reads support strictly from declared capabilities (no name heuristics)', () => {
    const support = readCapabilitySupport({
      tools: {},
      resources: {},
    });
    expect(support.tools).toBe(true);
    expect(support.resources).toBe(true);
    expect(support.prompts).toBe(false);
    expect(support.sampling).toBe(false);
  });

  it('degrades gracefully when the server sends nothing', () => {
    const support = readCapabilitySupport(undefined);
    expect(support.tools).toBe(false);
    expect(support.resources).toBe(false);
    expect(support.prompts).toBe(false);
  });

  it('builds an absence matrix that any surface can render', () => {
    const matrix = buildCapabilityMatrix({
      tools: true,
      resources: false,
      prompts: true,
      sampling: false,
      roots: false,
      elicitation: false,
      logging: false,
    });
    expect(matrix.supported).toEqual(expect.arrayContaining(['tools', 'prompts']));
    expect(matrix.absent).toEqual(expect.arrayContaining(['resources', 'sampling', 'roots', 'elicitation' , 'logging']));
  });
});
