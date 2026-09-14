import { ZavorthUniversalDynamicAdapter } from '../../src/providers/ZavorthUniversalDynamicAdapter.js';

describe('ZavorthUniversalDynamicAdapter - stdio protocol', () => {
  it('initializes with stdio protocol and custom stdio command', () => {
    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'local-stdio',
      baseUrl: 'stdio://node',
      apiKey: '',
      defaultModel: 'test-model',
      protocol: 'stdio',
      stdioCommand: process.execPath,
      stdioArgs: ['-e', 'process.stdout.write(JSON.stringify({ content: "PONG from stdio" }))'],
    });

    expect(adapter.name).toBe('local-stdio');
    expect(adapter.getProtocol()).toBe('stdio');
  });

  it('executes chat completion over stdio and parses JSON output', async () => {
    const script = `
      let input = '';
      process.stdin.on('data', (d) => input += d);
      process.stdin.on('end', () => {
        process.stdout.write(JSON.stringify({
          choices: [{ message: { content: "Hello from local process!" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 5, completion_tokens: 8 }
        }));
      });
    `;

    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'stdio-test',
      baseUrl: process.execPath,
      apiKey: '',
      defaultModel: 'mock-model',
      protocol: 'stdio',
      stdioCommand: process.execPath,
      stdioArgs: ['-e', script],
    });

    const response = await adapter.chat([{ role: 'user', content: 'hello' }], [], { timeoutMs: 5000 });
    expect(response.content).toBe('Hello from local process!');
    expect(response.finishReason).toBe('stop');
    expect(response.tokens?.output).toBe(8);
  });

  it('streams response chunks over stdio', async () => {
    const script = `
      process.stdout.write("chunk-1 ");
      process.stdout.write("chunk-2");
    `;

    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'stdio-stream-test',
      baseUrl: process.execPath,
      apiKey: '',
      defaultModel: 'mock-model',
      protocol: 'stdio',
      stdioCommand: process.execPath,
      stdioArgs: ['-e', script],
    });

    const events = [];
    for await (const event of adapter.streamChat([{ role: 'user', content: 'test' }])) {
      events.push(event);
    }

    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(events[0].type).toBe('start');
    const doneEvent = events.find((e) => e.type === 'done');
    expect(doneEvent).toBeDefined();
    expect(doneEvent?.accumulated).toContain('chunk-1 chunk-2');
  });

  it('honors cancellation signal on stdio child process', async () => {
    const script = `
      setTimeout(() => { process.stdout.write("late"); }, 10000);
    `;

    const adapter = new ZavorthUniversalDynamicAdapter({
      providerId: 'stdio-abort-test',
      baseUrl: process.execPath,
      apiKey: '',
      defaultModel: 'mock-model',
      protocol: 'stdio',
      stdioCommand: process.execPath,
      stdioArgs: ['-e', script],
    });

    const controller = new AbortController();
    controller.abort();

    await expect(
      adapter.chat([{ role: 'user', content: 'test' }], [], { signal: controller.signal, timeoutMs: 3000 }),
    ).rejects.toThrow('aborted');
  });
});
