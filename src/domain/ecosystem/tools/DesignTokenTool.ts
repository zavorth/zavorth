import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  DesignTokenExtractorService,
  getDefaultDesignTokenExtractorService,
} from '../../surface/design/DesignTokenExtractorService.js';
import type { DesignTokenSet } from '../../../contracts/design/DesignArtifactContract.js';

export class DesignTokenTool extends BaseTool {
  public readonly name = 'zavorth_design_tokens';

  public readonly description =
    'Discovers, validates, and manages brand design tokens from codebase files (tailwind.config, globals.css, theme.json) and anti-homogenization presets in Zavorth Studio.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['extract', 'validate', 'list_presets', 'get_preset'],
        description: 'Operation: "extract" (scan workspace for brand tokens), "validate" (check token completeness), "list_presets" (view built-in themes), or "get_preset" (fetch token preset).',
      },
      directory: {
        type: 'string',
        description: 'Workspace directory path to scan for tailwind.config and CSS files (for extract).',
      },
      css_content: {
        type: 'string',
        description: 'Raw CSS or theme config text to extract tokens from (for extract).',
      },
      preset_name: {
        type: 'string',
        description: 'Preset name to fetch (e.g. "modern-saas", "cyberpunk-terminal", "minimalist-editorial") (for get_preset).',
      },
    },
    required: ['action'],
  };

  private readonly service: DesignTokenExtractorService;

  public constructor(options?: { service?: DesignTokenExtractorService }) {
    super();
    this.service = options?.service || getDefaultDesignTokenExtractorService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : 'list_presets';

    if (action === 'list_presets') {
      const presets = this.service.listPresets();
      const rows = presets.map((name) => {
        const p = this.service.getPreset(name)!;
        return `| \`${name}\` | **${p.name}** | Primary: \`${p.color.primary}\` | Bg: \`${p.color.background}\` | Radius: \`${p.radius.md}\` |`;
      });

      return [
        `### Zavorth Studio — Anti-Homogenization Brand Presets (${presets.length})`,
        `| ID | Theme Name | Primary Accent | Background | Radius |`,
        `|---|---|---|---|---|`,
        ...rows,
      ].join('\n');
    }

    if (action === 'get_preset') {
      const presetName = typeof args.preset_name === 'string' ? args.preset_name.trim() : 'modern-saas';
      const preset = this.service.getPreset(presetName);
      if (!preset) {
        throw new Error(`Preset "${presetName}" not found. Available: ${this.service.listPresets().join(', ')}`);
      }

      return [
        `### Zavorth Studio — Brand Preset: ${preset.name}`,
        `- **Colors**: ${JSON.stringify(preset.color, null, 2)}`,
        `- **Spacing**: ${JSON.stringify(preset.spacing, null, 2)}`,
        `- **Typography**: ${JSON.stringify(preset.typography, null, 2)}`,
        `- **Radius**: ${JSON.stringify(preset.radius, null, 2)}`,
      ].join('\n');
    }

    if (action === 'extract') {
      const dir = typeof args.directory === 'string' ? args.directory.trim() : process.cwd();
      const cssContent = typeof args.css_content === 'string' ? args.css_content : '';

      const profile = cssContent
        ? this.service.extractFromText(cssContent, 'provided-css')
        : this.service.extractFromDirectory(dir);

      const colorRows = Object.entries(profile.tokens.color).map(([k, v]) => `  - \`${k}\`: **${v}**`);
      const spacingRows = Object.entries(profile.tokens.spacing).map(([k, v]) => `  - \`${k}\`: \`${v}\``);

      return [
        `### Zavorth Studio — Extracted Brand Token Profile`,
        `- **Profile**: \`${profile.name}\``,
        `- **Sources**: ${profile.sourceFiles.map((f) => `\`${f}\``).join(', ') || 'Built-in baseline'}`,
        `- **Token Count**: ${profile.report.tokenCount}`,
        `- **Validation Status**: ${profile.report.valid ? '✅ Valid' : '⚠️ Missing essential tokens'}`,
        profile.report.warnings.length > 0 ? `- **Warnings**: ${profile.report.warnings.join('; ')}` : '',
        '',
        `#### Extracted Color Scale:`,
        ...colorRows,
        '',
        `#### Extracted Spacing & Radii:`,
        ...spacingRows,
      ].filter(Boolean).join('\n');
    }

    throw new Error(`Unsupported action "${action}" for zavorth_design_tokens.`);
  }
}
