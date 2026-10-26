import { ZavorthTokenEconomyPipeline } from '../../../src/application/tokens/ZavorthTokenEconomyPipeline.js';
import type { ChatMessage } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

describe('ZavorthTokenEconomyPipeline', () => {
  let pipeline: ZavorthTokenEconomyPipeline;

  beforeEach(() => {
    pipeline = new ZavorthTokenEconomyPipeline();
  });

  it('should filter ANSI escape sequences and progress lines from raw tool outputs', () => {
    const raw = '\u001b[32mSuccess:\u001b[0m\n[=====>    ] 50%\nBuilding assets...\nCompleted successfully.';
    const result = pipeline.filterToolOutput(raw);

    expect(result.text).not.toContain('\u001b[32m');
    expect(result.text).not.toContain('[=====>    ] 50%');
    expect(result.text).toContain('Success:');
    expect(result.text).toContain('Completed successfully.');
    expect(result.filteredLength).toBeLessThanOrEqual(result.originalLength);
  });

  it('should compress code blocks in markdown responses', () => {
    const markdown = 'Here is the code:\n```typescript\n// Some comment\nconst x = 1;\n\n\nconst y = 2;\n```';
    const result = pipeline.filterToolOutput(markdown, { compressCode: true, compressionMode: 'standard' });

    expect(result.text).toContain('```typescript');
    expect(result.text).not.toContain('// Some comment');
    expect(result.savingsPercentage).toBeGreaterThan(0);
  });

  it('should compact older tool messages when context budget is exceeded', () => {
    const messages: ChatMessage[] = [
      { role: 'system', content: 'You are Zavorth.' },
      { role: 'user', content: 'Run build command.' },
      {
        role: 'tool',
        toolName: 'bash',
        toolCallId: 'call_1',
        content: 'Long tool output '.repeat(200),
      },
      { role: 'assistant', content: 'Build finished. What next?' },
      { role: 'user', content: 'Check status.' },
    ];

    const result = pipeline.compactTurnMessages(messages, 500, {
      preservedRecentTurns: 2,
      largeOutputThresholdChars: 200,
    });

    expect(result.compacted).toBe(true);
    expect(result.compactedChars).toBeLessThan(result.originalChars);
    expect(result.clearedToolOutputs).toBeGreaterThan(0);
    expect(messages[0].role).toBe('system');
    expect(messages[messages.length - 1].content).toBe('Check status.');
  });

  it('should track cumulative metrics correctly', () => {
    pipeline.filterToolOutput('Sample test output 123');
    const metrics = pipeline.getMetrics();

    expect(metrics.totalProcessedChars).toBeGreaterThan(0);
    expect(metrics.totalToolOutputsFiltered).toBe(1);

    pipeline.resetMetrics();
    expect(pipeline.getMetrics().totalToolOutputsFiltered).toBe(0);
  });
});
