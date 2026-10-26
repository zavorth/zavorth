import type { ChatMessage } from '../../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  LlmScheduleResolverService,
  type ScheduleResolverLlmRuntime,
} from '../../../../../../src/domain/execution/application/services/scheduling/LlmScheduleResolverService';

type ChatCall = { messages: ChatMessage[] };

function makeResolver(replies: Array<string | Error>): {
  resolver: LlmScheduleResolverService;
  calls: ChatCall[];
} {
  const calls: ChatCall[] = [];
  let index = 0;
  const chat = jest.fn(async (messages: ChatMessage[]) => {
    calls.push({ messages: messages.map((message) => ({ ...message })) });
    const reply = replies[Math.min(index, replies.length - 1)];
    index += 1;
    if (reply instanceof Error) throw reply;
    return { content: reply };
  });
  const llmRuntime = { chat } as unknown as ScheduleResolverLlmRuntime;
  return { resolver: new LlmScheduleResolverService({ llmRuntime }), calls };
}

describe('LlmScheduleResolverService', () => {
  it('resolves a canonical interval reply on the first attempt', async () => {
    const { resolver, calls } = makeResolver(['{"kind":"interval","intervalMs":900000}']);

    const result = await resolver.resolveScheduleIntent('a cada 15 minutos');

    expect(result).not.toBeNull();
    expect(result?.kind).toBe('interval');
    expect(result?.normalized).toBe('{"kind":"interval","intervalMs":900000}');
    expect(result?.label).toBe('interval 900000ms');
    expect(calls).toHaveLength(1);
    expect(calls[0].messages[0]).toEqual({ role: 'system', content: expect.stringContaining('JSON object') });
    expect(calls[0].messages[1]).toEqual({ role: 'user', content: expect.stringContaining('a cada 15 minutos') });
  });

  it('retries with a corrective prompt after invalid output', async () => {
    const { resolver, calls } = makeResolver(['não consigo interpretar', '{"kind":"calendar_day","targetHour":9,"targetMinute":30}']);

    const result = await resolver.resolveScheduleIntent('toda manhã às 9h30');

    expect(result?.kind).toBe('calendar_day');
    expect(result?.localTime).toBe('09:30');
    expect(calls).toHaveLength(2);
    const users = calls[1].messages.filter((message) => message.role === 'user');
    expect(users[users.length - 1]?.content).toContain('previous reply was invalid');
  });

  it('extracts a JSON object embedded in prose', async () => {
    const { resolver } = makeResolver(['Claro! {"kind":"cron","cron":"0 9 * * *"} qualquer coisa']);

    const result = await resolver.resolveScheduleIntent('9am every day');

    expect(result?.kind).toBe('cron');
    expect(result?.cron).toBe('0 9 * * *');
  });

  it('throws llm-invalid-output when every attempt is invalid', async () => {
    const { resolver, calls } = makeResolver(['lixo', 'lixo de novo']);

    await expect(resolver.resolveScheduleIntent('algo impossível')).rejects.toMatchObject({
      code: 'llm-invalid-output',
    });
    expect(calls).toHaveLength(2);
  });

  it('throws unresolved when the model answers UNSUPPORTED', async () => {
    const { resolver, calls } = makeResolver(['UNSUPPORTED']);

    await expect(resolver.resolveScheduleIntent('some impossible request')).rejects.toMatchObject({
      code: 'unresolved',
    });
    expect(calls).toHaveLength(1);
  });

  it('throws llm-unavailable when the model call fails', async () => {
    const { resolver } = makeResolver([new Error('providers offline')]);

    await expect(resolver.resolveScheduleIntent('every hour')).rejects.toMatchObject({
      code: 'llm-unavailable',
      message: expect.stringContaining('providers offline'),
    });
  });

  it('throws unresolved for an empty request without calling the model', async () => {
    const { resolver, calls } = makeResolver([]);

    await expect(resolver.resolveScheduleIntent('   ')).rejects.toMatchObject({ code: 'unresolved' });
    expect(calls).toHaveLength(0);
  });
});
