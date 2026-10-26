import {
  DesignTokenExtractorService,
  BRAND_PRESETS,
} from '../../../../src/domain/surface/design/DesignTokenExtractorService.js';

describe('DesignTokenExtractorService (Wave 7 - P11 Brand Ingestion & Anti-Homogenization)', () => {
  let service: DesignTokenExtractorService;

  beforeEach(() => {
    service = new DesignTokenExtractorService();
  });

  it('extracts CSS custom properties and tailwind tokens into a structured DesignTokenSet', () => {
    const rawCss = `
      :root {
        --primary: #38bdf8;
        --background: #0b1510;
        --surface: #13241b;
        --spacing-md: 16px;
        --radius-lg: 12px;
        --font-sans: 'Inter', sans-serif;
      }
    `;

    const profile = service.extractFromText(rawCss, 'test-app');

    expect(profile.tokens.color['primary']).toBe('#38bdf8');
    expect(profile.tokens.color['background']).toBe('#0b1510');
    expect(profile.tokens.spacing['spacing-md']).toBe('16px');
    expect(profile.tokens.radius['radius-lg']).toBe('12px');
    expect(profile.report.valid).toBe(true);
    expect(profile.report.tokenCount).toBeGreaterThanOrEqual(5);
  });

  it('validates incomplete token sets and reports missing essential colors', () => {
    const sparseTokens = {
      id: 'tokens-sparse',
      name: 'Sparse Tokens',
      color: { accent: '#f59e0b' }, // Missing primary and background
      spacing: {},
      typography: {},
      radius: {},
      shadow: {},
    };

    const report = service.validateTokens(sparseTokens);

    expect(report.valid).toBe(false);
    expect(report.missingEssentialTokens).toContain('color.primary');
    expect(report.missingEssentialTokens).toContain('color.background');
    expect(report.warnings.length).toBeGreaterThan(0);
  });

  it('provides rich built-in anti-homogenization brand presets', () => {
    const presets = service.listPresets();
    expect(presets).toContain('cyberpunk-terminal');
    expect(presets).toContain('modern-saas');
    expect(presets).toContain('minimalist-editorial');

    const cyberpunk = service.getPreset('cyberpunk-terminal');
    expect(cyberpunk?.color.primary).toBe('#00e88f');
    expect(cyberpunk?.color.background).toBe('#07140f');

    const saas = service.getPreset('modern-saas');
    expect(saas?.color.primary).toBe('#10b981');
    expect(saas?.color.background).toBe('#0f172a');
  });
});
