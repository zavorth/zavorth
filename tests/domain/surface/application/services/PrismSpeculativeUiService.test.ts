import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  PrismSpeculativeUiService,
} from '../../../../../src/domain/surface/application/services/PrismSpeculativeUiService.js';
import { ShowWidgetTool } from '../../../../../src/domain/ecosystem/tools/ShowWidgetTool.js';

describe('PrismSpeculativeUiService - Frente 4: Decoupled UI Specialist Pipeline', () => {
  let speculativeService: PrismSpeculativeUiService;
  let showWidgetTool: ShowWidgetTool;

  beforeEach(() => {
    showWidgetTool = new ShowWidgetTool();
    speculativeService = new PrismSpeculativeUiService(showWidgetTool);
  });

  it('validates clean widget markup without requiring subagent intervention', () => {
    const cleanHtml = '<div id="app">Hello World</div><script>const x = 10; console.log(x);</script>';
    const result = speculativeService.analyzeAndPrepareMarkup(cleanHtml, 'clean-w1');

    expect(result.valid).toBe(true);
    expect(result.repaired).toBe(false);
    expect(result.requiresSubagentIntervention).toBe(false);
    expect(result.candidateCode).toBe(cleanHtml);
  });

  it('repairs truncated markup deterministically and accepts candidate code', () => {
    const truncatedHtml = '<div id="app">Data</div><script>const numbers = [1, 2, 3];';
    const result = speculativeService.analyzeAndPrepareMarkup(truncatedHtml, 'trunc-w1');

    expect(result.valid).toBe(true);
    expect(result.repaired).toBe(true);
    expect(result.requiresSubagentIntervention).toBe(false);
    expect(result.candidateCode).toContain('</script>');
  });

  it('packages surgical revision spec for subagent when syntax is non-deterministically broken', () => {
    const invalidSyntax = '<script>\nfunction faulty() { const = ;;;\n</script>';
    const result = speculativeService.analyzeAndPrepareMarkup(invalidSyntax, 'broken-w1');

    expect(result.valid).toBe(false);
    expect(result.repaired).toBe(false);
    expect(result.requiresSubagentIntervention).toBe(true);
    expect(result.revisionSpec).toBeDefined();

    const spec = result.revisionSpec!;
    expect(spec.targetSubagent).toBe('ui-specialist');
    expect(spec.widgetId).toBe('broken-w1');
    expect(spec.line).toBe(2);
    expect(spec.promptDirective).toContain('surgical patch');

    const prompt = speculativeService.createSubagentRevisionPrompt(spec);
    expect(prompt).toContain('UI Specialist Subagent Task: Surgical Syntax Repair');
    expect(prompt).toContain('broken-w1');
    expect(prompt).toContain('Line 2');
    expect(prompt).toContain('faulty');
  });
});
