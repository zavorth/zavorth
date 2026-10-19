import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import {
  generateWidgetScaffoldHtml,
  handleWidgetScaffoldCommand,
} from '../../../../src/presentation/cli/commands/WidgetScaffoldCommand.js';
import {
  generatePrismPrompt,
  handlePromptGenerateCommand,
} from '../../../../src/presentation/cli/commands/PromptGenerateCommand.js';
import { LazyCommandRegistry } from '../../../../src/presentation/cli/registry/LazyCommandRegistry.js';

describe('WidgetScaffoldCommand & PromptGenerateCommand', () => {
  it('generates standalone widget scaffold html with CSP and bridge script', () => {
    const html = generateWidgetScaffoldHtml({
      name: 'cpu-monitor',
      template: 'metric-card',
      outputDir: './widgets',
    });

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain('window.ZavorthState');
    expect(html).toContain('cpu-monitor');
  });

  it('scaffolds freeform widget html when no template is specified', () => {
    const html = generateWidgetScaffoldHtml({
      name: 'my-custom-tool',
      outputDir: './widgets',
    });

    expect(html).toContain('Custom PrismUI Widget');
    expect(html).toContain('my-custom-tool');
    expect(html).toContain('window.ZavorthState');
  });

  it('generates system prompt markdown with template signatures', () => {
    const markdown = generatePrismPrompt({ format: 'markdown' });
    expect(markdown).toContain('# Zavorth PrismUI System Prompt');
    expect(markdown).toContain('metric-card');
    expect(markdown).toContain('chart-view');
    expect(markdown).toContain('window.ZavorthState.get');
  });

  it('filters system prompt by specified template list', () => {
    const markdown = generatePrismPrompt({
      format: 'markdown',
      templates: ['metric-card'],
    });

    expect(markdown).toContain('metric-card');
    expect(markdown).not.toContain('interactive-form');
  });

  it('generates system prompt in JSON format', () => {
    const jsonStr = generatePrismPrompt({ format: 'json' });
    const parsed = JSON.parse(jsonStr);
    expect(Array.isArray(parsed.templates)).toBe(true);
    expect(parsed.templates.length).toBeGreaterThanOrEqual(6);
  });

  it('executes handleWidgetScaffoldCommand successfully', async () => {
    const outputLines: string[] = [];
    const testDir = path.resolve(process.cwd(), '.tmp_test_widgets');

    const result = await handleWidgetScaffoldCommand({
      rawInput: 'zavorth widget scaffold --name test-node --output .tmp_test_widgets',
      commandName: 'widget',
      args: ['scaffold', '--name', 'test-node', '--output', '.tmp_test_widgets'],
      flags: { name: 'test-node', output: '.tmp_test_widgets' },
      writer: {
        line: (s: string) => outputLines.push(s),
      },
      resolveRuntime: async () => ({} as any),
    });

    expect(result.ok).toBe(true);
    expect(result.handled).toBe(true);

    const generatedFile = path.join(testDir, 'test-node.widget.html');
    expect(fs.existsSync(generatedFile)).toBe(true);

    // Clean up
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  it('registers widget and prompt in LazyCommandRegistry', () => {
    const registry = LazyCommandRegistry.getInstance();
    expect(registry.has('widget')).toBe(true);
    expect(registry.has('prompt')).toBe(true);

    const widgetDesc = registry.findDescriptor('widget');
    expect(widgetDesc).not.toBeNull();
    expect(widgetDesc?.id).toBe('widget');

    const promptDesc = registry.findDescriptor('prompt');
    expect(promptDesc).not.toBeNull();
    expect(promptDesc?.id).toBe('prompt');
  });
});
