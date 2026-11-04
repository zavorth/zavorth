import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  DesignCritiqueService,
} from '../../surface/design/DesignCritiqueService.js';
import type { DesignCritiqueOptions } from '../../../contracts/design/DesignCritiqueContract.js';

export class DesignCritiqueTool extends BaseTool {
  public readonly name = 'zavorth_design_critique';

  public readonly description =
    'Performs deterministic WCAG 2.2 accessibility audits (contrast ratios, mobile touch targets, semantic heading hierarchy), design token consistency audits (anti-magic values), and zero-token auto-fixing in Zavorth Studio.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['audit', 'critique_visual', 'auto_fix'],
        description:
          'Operation: "audit" (fast mathematical a11y, contrast & token consistency evaluation), "critique_visual" (includes redacted screenshot capture via vision plane), or "auto_fix" (deterministically repairs contrast, tap targets, magic values and semantics as Round N+1 at zero token cost).',
      },
      session_id: {
        type: 'string',
        description: 'Target canvas session ID.',
      },
      attempt_id: {
        type: 'string',
        description: 'Optional attempt ID to audit (defaults to active attempt).',
      },
      variant_id: {
        type: 'string',
        description: 'Optional variant ID under the session.',
      },
      chassis: {
        type: 'string',
        enum: ['iphone-17-pro', 'galaxy-s26-ultra', 'xiaomi-15-pro', 'desktop'],
        description:
          'Optional target device chassis to calibrate ergonomic touch target constraints (e.g. 44px for iPhone, 48px for Android).',
      },
    },
    required: ['action', 'session_id'],
  };

  private readonly service: DesignCritiqueService;

  public constructor(options?: { service?: DesignCritiqueService }) {
    super();
    this.service = options?.service || new DesignCritiqueService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : 'audit';
    const sessionId = typeof args.session_id === 'string' ? args.session_id.trim() : '';
    const attemptId = typeof args.attempt_id === 'string' ? args.attempt_id.trim() : undefined;
    const variantId = typeof args.variant_id === 'string' ? args.variant_id.trim() : undefined;
    const chassis = typeof args.chassis === 'string' ? (args.chassis.trim() as DesignCritiqueOptions['chassis']) : undefined;

    if (!sessionId) {
      throw new Error('Field "session_id" is required for zavorth_design_critique.');
    }

    const captureScreenshot = action === 'critique_visual';
    const autoFix = action === 'auto_fix';

    const result = await this.service.critique({
      sessionId,
      attemptId,
      variantId,
      captureScreenshot,
      autoFix,
      chassis,
    });

    const a11y = result.a11yAudit;
    const scoreBadge = a11y.passed ? `🟢 **${a11y.score}/100 (PASSED)**` : `🔴 **${a11y.score}/100 (NEEDS WORK)**`;

    const contrastRows = a11y.contrastIssues.map(
      (c) =>
        `  - \`${c.elementSelector}\`: **${c.contrastRatio}:1** (requires ${c.requiredRatio}:1) -> ${c.suggestedColor ? `suggestion: \`${c.suggestedColor}\`` : ''}`,
    );

    const semanticRows = a11y.semanticIssues.map(
      (s) => `  - [${s.severity.toUpperCase()}] **${s.issue}** (\`${s.elementSelector}\`): ${s.suggestion}`,
    );

    const tapRows = a11y.tapTargetIssues.map(
      (t) => `  - \`${t.elementSelector}\`: ${t.width}x${t.height}px (minimum is ${t.minimumDimension}x${t.minimumDimension}px)`,
    );

    const tokenIssues = (result.issues || []).filter((i) => i.category === 'token_consistency');
    const tokenRows = tokenIssues.map(
      (t) => `  - \`${t.targetElementId}\`: ${t.message} (current: \`${t.currentValue}\` -> suggested: \`${t.suggestedValue}\`)`,
    );

    const critiqueRows = result.critiques.map(
      (cr) => `| \`${cr.severity}\` | **${cr.observation}** | ${cr.proposedDelta} |`,
    );

    return [
      `### Zavorth Studio — Accessibility & Visual Critique Report`,
      `- **Session ID**: \`${sessionId}\``,
      `- **Attempt**: \`${result.attemptId}\` (Round ${result.round})`,
      `- **Accessibility Score**: ${scoreBadge}`,
      `- **LLM Cost**: **$0.00 USD (0 tokens consumed)**`,
      chassis ? `- **Target Chassis**: \`${chassis}\`` : '',
      result.visionArtifactRef ? `- **Vision Control Plane**: \`${result.visionArtifactRef.displayName}\` (redactedBeforeProvider: true, TTL: 15m)` : '',
      result.promptInjectionDetected ? `- **Security Alert**: ⚠️ Prompt injection detected and quarantined in visual evidence.` : '',
      result.autoFixApplied ? `- **Auto-Fix Committed**: Round ${result.round} (\`${result.autoFixAttemptId}\`)` : '',
      '',
      `#### Audit Findings:`,
      contrastRows.length > 0 ? `**Contrast Violations (${contrastRows.length})**:\n${contrastRows.join('\n')}` : '✅ Contrast ratios pass WCAG 2.1 standards.',
      semanticRows.length > 0 ? `**Semantic Hierarchy Issues (${semanticRows.length})**:\n${semanticRows.join('\n')}` : '✅ Semantic heading order and image alt attributes valid.',
      tapRows.length > 0 ? `**Tap Target Warnings (${tapRows.length})**:\n${tapRows.join('\n')}` : '✅ Interactive tap targets meet ergonomic minimum bounds.',
      tokenRows.length > 0 ? `**Design System Token Misalignments (${tokenRows.length})**:\n${tokenRows.join('\n')}` : '✅ All spacing and radii align with design tokens.',
      '',
      critiqueRows.length > 0
        ? `#### Detailed Critique Matrix:\n| Severity | Observation | Proposed Delta |\n|---|---|---|\n${critiqueRows.join('\n')}`
        : '✅ No critical design critique violations.',
    ]
      .filter(Boolean)
      .join('\n');
  }
}
