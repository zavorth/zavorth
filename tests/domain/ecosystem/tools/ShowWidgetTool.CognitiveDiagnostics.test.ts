import { describe, it, expect, beforeEach } from '@jest/globals';
import { ShowWidgetTool } from '../../../../src/domain/ecosystem/tools/ShowWidgetTool.js';
import { GenerativeUIReliabilityService } from '../../../../src/domain/surface/application/services/GenerativeUIReliabilityService.js';

describe('ShowWidgetTool - Frente 3: Cognitive AST Diagnostics & Surgical Patch Envelopes', () => {
  let showWidgetTool: ShowWidgetTool;
  let reliabilityService: GenerativeUIReliabilityService;

  beforeEach(() => {
    reliabilityService = new GenerativeUIReliabilityService();
    reliabilityService.reset();

    showWidgetTool = new ShowWidgetTool(
      undefined,
      null,
      undefined,
      undefined,
      reliabilityService,
    );
  });

  it('delivers actionable diagnostic envelope with surgical patch guidance and AST fragment', async () => {
    const unfixableScript = '<script>\nconst invalid = [1, 2, ,,, unexpected token ;;;;\n</script>';

    const resultJson = await showWidgetTool.execute({
      title: 'Broken Widget',
      widget_code: unfixableScript,
    });

    const parsed = JSON.parse(resultJson);
    expect(parsed.status).toBe('error');
    expect(parsed.code).toBe('AST_SYNTAX_ERROR');
    expect(parsed.actionRequired).toBe('surgical_code_patch');
    expect(parsed.surgicalPatchGuidance).toContain('Do not regenerate the entire widget');
    expect(parsed.details).toBeDefined();
    expect(parsed.details.astFragment).toBeDefined();
    expect(parsed.details.line).toBe(2);
  });

  it('suggests native template fallback when report data is present alongside invalid raw code', async () => {
    const unfixableScript = '<script>\nfunction crash() { return = 99;\n</script>';

    const resultJson = await showWidgetTool.execute({
      title: 'Metrics Widget',
      widget_code: unfixableScript,
      report: { revenue: 12000, growth: 18 },
    });

    const parsed = JSON.parse(resultJson);
    expect(parsed.status).toBe('error');
    expect(parsed.code).toBe('AST_SYNTAX_ERROR');
    expect(parsed.suggestedTemplate).toBe('metric-card');
  });

  it('succeeds when unclosed tag can be deterministically repaired without error', async () => {
    const unclosedTagScript = '<div class="metric">42</div>\n<script>\nconst answer = 42;\nconsole.log(answer);';

    const check = showWidgetTool.validateScriptSyntax(unclosedTagScript);
    expect(check.valid).toBe(false);

    const repaired = showWidgetTool.attemptDeterministicRepair(unclosedTagScript, check);
    expect(repaired).not.toBeNull();
    expect(repaired).toContain('</script>');
    expect(showWidgetTool.validateScriptSyntax(repaired!).valid).toBe(true);
  });
});
