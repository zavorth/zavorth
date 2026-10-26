import { DesignTokenTool } from '../../../../src/domain/ecosystem/tools/DesignTokenTool.js';
import type { DesignTokenExtractorService } from '../../../../src/domain/surface/design/DesignTokenExtractorService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('DesignTokenTool (zavorth_design_tokens)', () => {
  it('exposes correct metadata and parameter schema', () => {
    const tool = new DesignTokenTool({
      service: asPartial<DesignTokenExtractorService>({}),
    });

    expect(tool.name).toBe('zavorth_design_tokens');
    expect(tool.description).toContain('brand design tokens');
    expect(tool.parameters.properties.action).toBeDefined();
    expect(tool.parameters.required).toContain('action');
  });

  it('executes "list_presets" and "get_preset" actions', async () => {
    const presetCyber = {
      id: 'p1',
      name: 'Cyberpunk Terminal',
      color: { primary: '#00e88f', background: '#07140f' },
      spacing: { md: '16px' },
      typography: { sans: 'JetBrains Mono' },
      radius: { md: '4px' },
      shadow: {},
    };

    const tool = new DesignTokenTool({
      service: asPartial<DesignTokenExtractorService>({
        listPresets: jest.fn().mockReturnValue(['cyberpunk-terminal']),
        getPreset: jest.fn().mockReturnValue(presetCyber),
      }),
    });

    const listRes = await tool.execute({ action: 'list_presets' });
    expect(listRes).toContain('Anti-Homogenization Brand Presets');
    expect(listRes).toContain('Cyberpunk Terminal');
    expect(listRes).toContain('#00e88f');

    const getRes = await tool.execute({ action: 'get_preset', preset_name: 'cyberpunk-terminal' });
    expect(getRes).toContain('Brand Preset: Cyberpunk Terminal');
    expect(getRes).toContain('#00e88f');
  });

  it('executes "extract" action and formats extracted token scales', async () => {
    const mockProfile = {
      name: 'my-project',
      sourceFiles: ['tailwind.config.js', 'src/globals.css'],
      tokens: {
        id: 'tok_1',
        name: 'Extracted',
        color: { primary: '#3b82f6', background: '#0f172a' },
        spacing: { md: '16px' },
        typography: {},
        radius: { md: '8px' },
        shadow: {},
      },
      report: {
        valid: true,
        missingEssentialTokens: [],
        warnings: [],
        tokenCount: 4,
      },
    };

    const tool = new DesignTokenTool({
      service: asPartial<DesignTokenExtractorService>({
        extractFromText: jest.fn().mockReturnValue(mockProfile),
        extractFromDirectory: jest.fn().mockReturnValue(mockProfile),
      }),
    });

    const res = await tool.execute({
      action: 'extract',
      css_content: ':root { --primary: #3b82f6; }',
    });

    expect(res).toContain('Extracted Brand Token Profile');
    expect(res).toContain('tailwind.config.js');
    expect(res).toContain('`primary`: **#3b82f6**');
    expect(res).toContain('Validation Status**: ✅ Valid');
  });
});
