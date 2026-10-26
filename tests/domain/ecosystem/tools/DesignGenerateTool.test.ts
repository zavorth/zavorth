import { DesignGenerateTool } from '../../../../src/domain/ecosystem/tools/DesignGenerateTool.js';
import type { DesignGenerationService, DesignGenerationResult } from '../../../../src/domain/surface/design/DesignGenerationService.js';

describe('DesignGenerateTool (Wave 2 - zavorth_design_generate)', () => {
  it('exposes conforming tool definition matching LLM registry specifications', () => {
    const tool = new DesignGenerateTool();
    const definition = tool.getDefinition();

    expect(tool.name).toBe('zavorth_design_generate');
    expect(definition.name).toBe('zavorth_design_generate');
    expect(definition.description).toContain('interactive');
    expect(definition.parameters.properties).toHaveProperty('prompt');
    expect(definition.parameters.properties).toHaveProperty('session_id');
    expect(definition.parameters.properties).toHaveProperty('title');
    expect(definition.parameters.properties).toHaveProperty('design_mode');
    expect(definition.parameters.properties).toHaveProperty('framework');
    expect(definition.parameters.required).toContain('prompt');
  });

  it('rejects empty or whitespace-only prompts with descriptive error', async () => {
    const tool = new DesignGenerateTool();

    await expect(tool.execute({ prompt: '' })).rejects.toThrow('A non-empty prompt is required');
    await expect(tool.execute({ prompt: '   ' })).rejects.toThrow('A non-empty prompt is required');
  });

  it('executes design generation and formats markdown report with preview link and cost', async () => {
    const mockResult: DesignGenerationResult = {
      sessionId: 'canvas:gen-1234',
      attemptId: 'attempt:att-5678',
      round: 1,
      previewUrl: 'http://127.0.0.1:4040/canvas/gen-1234',
      files: [{ path: 'index.html', content: '<div>Preview</div>', mimeType: 'text/html' }],
      summary: 'Dashboard prototype ready',
      tokens: {
        id: 'tok-1',
        name: 'Dark',
        color: { bg: '#07140f' },
        spacing: {},
        typography: {},
        radius: {},
        shadow: {},
      },
      variant: {
        id: 'var-1',
        label: 'Dashboard',
        rationale: 'Initial build',
        tokens: {
          id: 'tok-1',
          name: 'Dark',
          color: { bg: '#07140f' },
          spacing: {},
          typography: {},
          radius: {},
          shadow: {},
        },
        files: [],
      },
      usage: {
        promptTokens: 520,
        completionTokens: 840,
        totalTokens: 1360,
        estimatedCostUsd: 0.01416,
      },
    };

    const mockService = {
      generate: jest.fn(async () => mockResult),
    };

    const tool = new DesignGenerateTool({
      service: mockService as unknown as DesignGenerationService,
    });

    const output = await tool.execute({
      prompt: 'Design a sleek crypto wallet portfolio',
      title: 'Crypto Portfolio',
      design_mode: 'review',
    });

    expect(mockService.generate).toHaveBeenCalledWith(expect.objectContaining({
      prompt: 'Design a sleek crypto wallet portfolio',
      title: 'Crypto Portfolio',
      designMode: 'review',
    }));

    expect(output).toContain('### Zavorth Studio — Prototype Generated');
    expect(output).toContain('`canvas:gen-1234`');
    expect(output).toContain('`1`');
    expect(output).toContain('http://127.0.0.1:4040/canvas/gen-1234');
    expect(output).toContain('1360');
    expect(output).toContain('$0.01416 USD');
    expect(output).toContain('`index.html`');
  });
});
