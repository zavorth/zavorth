import { describe, expect, it } from '@jest/globals';
import { IntraTurnCompactor } from '../../../../../../src/domain/execution/infrastructure/agent/flows/IntraTurnCompactor.js';
import { type ChatMessage } from '../../../../../../src/domain/providers/infrastructure/adapters/LLMAdapterContract.js';

describe('IntraTurnCompactor with PrismUI Widget turns', () => {
  it('compacts heavy widget_code in older assistant tool calls', () => {
    const hugeWidgetCode = '<div>' + 'A'.repeat(5000) + '</div><script>' + 'B'.repeat(5000) + '</script>';

    const messages: ChatMessage[] = [
      { role: 'system', content: 'System instruction' },
      { role: 'user', content: 'Show me the CPU dashboard' },
      {
        role: 'assistant',
        content: 'Rendering CPU dashboard widget...',
        toolCalls: [
          {
            id: 'call_1',
            type: 'function',
            function: {
              name: 'zavorth_show_widget',
              arguments: JSON.stringify({
                title: 'CPU Dashboard',
                template: 'html5-micro',
                widget_code: hugeWidgetCode,
              }),
            },
          },
        ],
      },
      {
        role: 'tool',
        name: 'zavorth_show_widget',
        content: JSON.stringify({
          success: true,
          widgetId: 'w_123',
          title: 'CPU Dashboard',
          template: 'html5-micro',
          renderedHtml: hugeWidgetCode,
        }),
      },
      // Subsequent turns (safe boundary)
      { role: 'user', content: 'What is the top process?' },
      { role: 'assistant', content: 'The top process is node.exe consuming 12% CPU.' },
      { role: 'user', content: 'Thanks!' },
      { role: 'assistant', content: 'You are welcome!' },
    ];

    const result = IntraTurnCompactor.compact(messages, {
      maxBudgetTokens: 500,
      preservedRecentTurns: 2,
    });

    expect(result.metrics.clearedToolOutputs).toBeGreaterThan(0);
    expect(result.metrics.compactedTokens).toBeLessThan(result.metrics.originalTokens);

    // Assistant call should have compacted widget_code marker
    const assistantMsg = result.compactedMessages[2];
    expect(assistantMsg.toolCalls).toBeDefined();
    const args = JSON.parse(assistantMsg.toolCalls![0].function.arguments);
    expect(args.widget_code).toContain('[COMPACTED_WIDGET_CODE');

    // Tool output should be compacted to summary envelope
    const toolMsg = result.compactedMessages[3];
    expect(toolMsg.content).toContain('PrismUI widget rendering complete');
  });
});
