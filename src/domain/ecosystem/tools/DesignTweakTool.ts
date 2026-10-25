import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  DesignTweakService,
  getDefaultDesignTweakService,
} from '../../surface/design/DesignTweakService.js';

export class DesignTweakTool extends BaseTool {
  public readonly name = 'zavorth_design_tweak';

  public readonly description =
    'Inspects, live-tweaks at 60fps, and commits token slider adjustments (colors, spacing, typography, radii) in Zavorth Studio at zero LLM token cost.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['get', 'tweak', 'commit'],
        description: 'Operation: "get" (inspect tweakable tokens), "tweak" (push live 60fps adjustments via SSE), or "commit" (permanently commit tweaks to :root CSS as Round N+1 with zero LLM tokens).',
      },
      session_id: {
        type: 'string',
        description: 'Target canvas session ID.',
      },
      tweaks: {
        type: 'object',
        description: 'Key-value map of design tokens or CSS variables to adjust (e.g. {"--zv-primary": "#38bdf8", "spacing.md": "20px"}).',
      },
      summary: {
        type: 'string',
        description: 'Optional change summary when committing tweaks.',
      },
    },
    required: ['action', 'session_id'],
  };

  private readonly service: DesignTweakService;

  public constructor(options?: { service?: DesignTweakService }) {
    super();
    this.service = options?.service || getDefaultDesignTweakService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : 'get';
    const sessionId = typeof args.session_id === 'string' ? args.session_id.trim() : '';

    if (!sessionId) {
      throw new Error('Field "session_id" is required for zavorth_design_tweak.');
    }

    if (action === 'get') {
      const descriptors = await this.service.getTweakableTokens(sessionId);

      const rows = descriptors.map((d) => {
        const rangeText = d.range ? `${d.range.min}-${d.range.max}${d.range.unit || ''}` : '-';
        return `| \`${d.category}\` | \`${d.cssVar}\` | \`${d.key}\` | **${d.value}** | \`${d.controlType}\` | ${rangeText} |`;
      });

      return [
        `### Zavorth Studio — Tweakable Token Sliders (Zero Token Cost)`,
        `- **Session ID**: \`${sessionId}\``,
        `- **Total Knobs**: ${descriptors.length}`,
        '',
        `| Category | CSS Variable | Token Key | Current Value | Control | Range |`,
        `|---|---|---|---|---|---|`,
        ...rows,
      ].join('\n');
    }

    if (action === 'tweak') {
      const rawTweaks = args.tweaks && typeof args.tweaks === 'object'
        ? (args.tweaks as Record<string, string>)
        : {};

      if (Object.keys(rawTweaks).length === 0) {
        throw new Error('Field "tweaks" must contain at least one token key-value pair to tweak.');
      }

      const result = this.service.applyLiveTweak(sessionId, rawTweaks);

      const items = Object.entries(result.normalizedTweaks)
        .map(([k, v]) => `  - \`${k}\`: **${v}**`)
        .join('\n');

      return [
        `### Zavorth Studio — Live Token Tweak Pushed (60fps Physics)`,
        `- **Session ID**: \`${sessionId}\``,
        `- **Applied Count**: ${result.appliedCount}`,
        `- **LLM Cost**: **$0.00 USD (0 tokens consumed)**`,
        `- **Variables Updated**:\n${items}`,
      ].join('\n');
    }

    if (action === 'commit') {
      const rawTweaks = args.tweaks && typeof args.tweaks === 'object'
        ? (args.tweaks as Record<string, string>)
        : {};

      if (Object.keys(rawTweaks).length === 0) {
        throw new Error('Field "tweaks" must contain at least one token key-value pair to commit.');
      }

      const summary = typeof args.summary === 'string' && args.summary.trim() ? args.summary.trim() : undefined;

      const result = await this.service.commitTweaks({
        sessionId,
        tweaks: rawTweaks,
        summary,
      });

      const items = Object.entries(result.tokensCommitted)
        .map(([k, v]) => `  - \`${k}\`: **${v}**`)
        .join('\n');

      return [
        `### Zavorth Studio — Token Tweaks Committed to Round N+1`,
        `- **Session ID**: \`${result.sessionId}\``,
        `- **New Attempt Round**: \`${result.round}\``,
        `- **New Attempt ID**: \`${result.attemptId}\``,
        `- **Preview URL**: ${result.previewUrl ? `[Open Preview](${result.previewUrl})` : '*(Preview server pending)*'}`,
        `- **LLM Cost**: **$0.00 USD (0 tokens consumed)**`,
        `- **Summary**: ${result.summary}`,
        `- **Committed Tokens**:\n${items}`,
      ].join('\n');
    }

    throw new Error(`Unsupported action "${action}". Expected "get", "tweak", or "commit".`);
  }
}
