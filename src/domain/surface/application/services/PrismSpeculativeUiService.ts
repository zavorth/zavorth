import { logger } from '../../../../logger.js';
import type { ShowWidgetTool, AstSyntaxCheckResult } from '../../../ecosystem/tools/ShowWidgetTool.js';

export interface UiRevisionSpec {
  readonly widgetId?: string;
  readonly error: string;
  readonly line?: number;
  readonly column?: number;
  readonly astSnippet: string;
  readonly promptDirective: string;
  readonly targetSubagent: 'ui-specialist';
}

export interface SpeculativeUiAnalysisResult {
  readonly valid: boolean;
  readonly repaired: boolean;
  readonly candidateCode: string;
  readonly requiresSubagentIntervention: boolean;
  readonly revisionSpec?: UiRevisionSpec;
}

export interface IPrismSpeculativeUiService {
  analyzeAndPrepareMarkup(widgetCode: string, widgetId?: string): SpeculativeUiAnalysisResult;
  createSubagentRevisionPrompt(spec: UiRevisionSpec): string;
}

export class PrismSpeculativeUiService implements IPrismSpeculativeUiService {
  public constructor(private readonly validatorTool?: ShowWidgetTool) {}

  public analyzeAndPrepareMarkup(widgetCode: string, widgetId?: string): SpeculativeUiAnalysisResult {
    if (!widgetCode || !widgetCode.trim()) {
      return {
        valid: true,
        repaired: false,
        candidateCode: widgetCode,
        requiresSubagentIntervention: false,
      };
    }

    // 1. AST syntax check
    let syntaxCheck: AstSyntaxCheckResult = { valid: true };
    if (this.validatorTool) {
      syntaxCheck = this.validatorTool.validateScriptSyntax(widgetCode);
    }

    if (syntaxCheck.valid) {
      return {
        valid: true,
        repaired: false,
        candidateCode: widgetCode,
        requiresSubagentIntervention: false,
      };
    }

    // 2. Attempt local deterministic repair without LLM
    if (this.validatorTool) {
      const repairedCode = this.validatorTool.attemptDeterministicRepair(widgetCode, syntaxCheck);
      if (repairedCode) {
        logger.info('[PrismSpeculativeUiService] Deterministic AST auto-repair succeeded', { widgetId });
        return {
          valid: true,
          repaired: true,
          candidateCode: repairedCode,
          requiresSubagentIntervention: false,
        };
      }
    }

    // 3. Construct decoupled UI revision spec for UI specialist subagent
    const line = syntaxCheck.details?.line;
    const column = syntaxCheck.details?.column;
    const astSnippet = syntaxCheck.details?.snippet ?? '';
    const cause = syntaxCheck.details?.cause ?? 'Syntax error';

    const promptDirective = `The widget JavaScript failed AST syntax compilation on line ${line ?? 'unknown'}: ${cause}. Provide a surgical patch fixing only this script block without modifying HTML or styling.`;

    const revisionSpec: UiRevisionSpec = {
      widgetId,
      error: syntaxCheck.error ?? 'AST_SYNTAX_ERROR',
      line,
      column,
      astSnippet,
      promptDirective,
      targetSubagent: 'ui-specialist',
    };

    return {
      valid: false,
      repaired: false,
      candidateCode: widgetCode,
      requiresSubagentIntervention: true,
      revisionSpec,
    };
  }

  public createSubagentRevisionPrompt(spec: UiRevisionSpec): string {
    return [
      `### UI Specialist Subagent Task: Surgical Syntax Repair`,
      `Widget ID: ${spec.widgetId ?? 'inline-widget'}`,
      `Syntax Error: ${spec.error}`,
      spec.line ? `Location: Line ${spec.line}${spec.column ? ` (column ${spec.column})` : ''}` : '',
      spec.astSnippet ? `Failing Snippet:\n\`\`\`javascript\n${spec.astSnippet}\n\`\`\`` : '',
      `Directive: ${spec.promptDirective}`,
      `Return only the corrected JavaScript code block for replacement.`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
}
