import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  GenerativeUIReliabilityService,
} from '../../../../../src/domain/surface/application/services/GenerativeUIReliabilityService.js';
import {
  PrismUIReliabilityService,
} from '../../../../../src/domain/surface/application/services/PrismUIReliabilityService.js';
import { ShowWidgetTool } from '../../../../../src/domain/ecosystem/tools/ShowWidgetTool.js';

describe('PrismUIReliabilityService & ShowWidgetTool - Marco 3 Telemetry & Deterministic AST Resilience', () => {
  let reliabilityService: PrismUIReliabilityService;
  let showWidgetTool: ShowWidgetTool;

  beforeEach(() => {
    reliabilityService = new PrismUIReliabilityService();
    reliabilityService.reset();

    showWidgetTool = new ShowWidgetTool(
      undefined,
      null,
      undefined,
      undefined,
      reliabilityService as unknown as GenerativeUIReliabilityService,
    );
  });

  describe('PrismUIReliabilityService telemetry', () => {
    it('records CSP violations and updates failure breakdown', () => {
      reliabilityService.recordCspViolation({
        widgetId: 'widget-csp-1',
        directive: 'script-src',
        blockedUri: 'https://evil.cdn/malicious.js',
      });

      const summary = reliabilityService.getHealthSummary();
      expect(summary.totalRenders).toBe(1);
      expect(summary.failedRenders).toBe(1);
      expect(summary.failuresByType.csp_violation).toBe(1);
      expect(summary.healthScorePercentage).toBe(0);
      expect(summary.status).toBe('unhealthy');
    });

    it('records timeouts and tracks duration', () => {
      reliabilityService.recordTimeout({
        widgetId: 'widget-timeout-1',
        template: 'chart-view',
        durationMs: 5200,
        message: 'Timeout exceeded 5000ms limit',
      });

      const summary = reliabilityService.getHealthSummary();
      expect(summary.totalRenders).toBe(1);
      expect(summary.failedRenders).toBe(1);
      expect(summary.failuresByType.timeout).toBe(1);

      const recent = reliabilityService.getRecentRecords(1);
      expect(recent[0].durationMs).toBe(5200);
      expect(recent[0].errorType).toBe('timeout');
    });

    it('records AST syntax errors', () => {
      reliabilityService.recordAstSyntaxError({
        widgetId: 'widget-ast-1',
        template: 'custom',
        line: 12,
        cause: 'Unexpected token ILLEGAL',
      });

      const summary = reliabilityService.getHealthSummary();
      expect(summary.totalRenders).toBe(1);
      expect(summary.failedRenders).toBe(1);
      expect(summary.failuresByType.ast_syntax).toBe(1);
    });

    it('computes rolling health scores and transitions status correctly (healthy -> degraded -> unhealthy)', () => {
      for (let i = 0; i < 9; i++) {
        reliabilityService.recordRender({
          widgetId: `w-success-${i}`,
          template: 'metric-card',
          success: true,
        });
      }

      let summary = reliabilityService.getHealthSummary();
      expect(summary.healthScorePercentage).toBe(100);
      expect(summary.status).toBe('healthy');

      reliabilityService.recordRender({
        widgetId: 'w-fail-1',
        template: 'custom',
        success: false,
        errorType: 'render_error',
      });

      summary = reliabilityService.getHealthSummary();
      expect(summary.healthScorePercentage).toBe(90);
      expect(summary.status).toBe('healthy');

      reliabilityService.recordRender({
        widgetId: 'w-fail-2',
        template: 'custom',
        success: false,
        errorType: 'ast_syntax',
      });

      summary = reliabilityService.getHealthSummary();
      expect(summary.healthScorePercentage).toBe(81.8);
      expect(summary.status).toBe('degraded');

      for (let i = 0; i < 5; i++) {
        reliabilityService.recordRender({
          widgetId: `w-bulk-fail-${i}`,
          template: 'custom',
          success: false,
          errorType: 'timeout',
        });
      }

      summary = reliabilityService.getHealthSummary();
      expect(summary.healthScorePercentage).toBeLessThan(70);
      expect(summary.status).toBe('unhealthy');
    });
  });

  describe('ShowWidgetTool deterministic AST repair & pilot diagnostic envelope', () => {
    it('repairs unclosed script tag deterministically without invoking any LLM', () => {
      const brokenHtml = '<div id="app">Hello</div>\n<script>const x = 42;\nconsole.log(x);';
      const check = showWidgetTool.validateScriptSyntax(brokenHtml);
      expect(check.valid).toBe(false);

      const repaired = showWidgetTool.attemptDeterministicRepair(brokenHtml, check);
      expect(repaired).not.toBeNull();
      expect(repaired).toContain('</script>');
      expect(showWidgetTool.validateScriptSyntax(repaired!).valid).toBe(true);
    });

    it('repairs missing closing brace in script block deterministically', () => {
      const brokenHtml = '<script>\nfunction run() {\n  const x = 1;\n</script>';
      const check = showWidgetTool.validateScriptSyntax(brokenHtml);
      expect(check.valid).toBe(false);

      const repaired = showWidgetTool.attemptDeterministicRepair(brokenHtml, check);
      expect(repaired).not.toBeNull();
      expect(showWidgetTool.validateScriptSyntax(repaired!).valid).toBe(true);
    });

    it('returns structured diagnostic envelope to the agent loop when AST error is not deterministically repairable', async () => {
      const completelyBroken = '<script>\nconst x = ;;; invalid syntax (((\n</script>';
      const check = showWidgetTool.validateScriptSyntax(completelyBroken);
      expect(check.valid).toBe(false);

      const repaired = showWidgetTool.attemptDeterministicRepair(completelyBroken, check);
      expect(repaired).toBeNull();

      const resultJson = await showWidgetTool.execute({
        title: 'Broken Widget',
        code: completelyBroken,
        targetSurface: 'canvas',
      });

      const parsed = JSON.parse(resultJson);
      expect(parsed.status).toBe('error');
      expect(parsed.code).toBe('AST_SYNTAX_ERROR');
      expect(parsed.details).toBeDefined();
      expect(parsed.details.line).toBeDefined();
      expect(parsed.recoveryHint).toBeDefined();
      expect(parsed.recoveryHint).toContain('Fix the syntax error');

      const summary = reliabilityService.getHealthSummary();
      expect(summary.failedRenders).toBe(1);
      expect(summary.failuresByType.ast_syntax).toBe(1);
    });
  });
});
