import { describe, expect, it } from 'vitest';
import {
  InMemoryTieredBotMemoryRepository,
  TieredBotMemoryService,
} from '../../../src/domain/memory/application/TieredBotMemoryService';

describe('TieredBotMemoryService (Wave 2)', () => {
  it('enforces userControlled lock and optimistic revision checks', async () => {
    const service = new TieredBotMemoryService(new InMemoryTieredBotMemoryRepository(), 1024);
    const saved = await service.upsert({
      id: 'mem-style',
      botId: 'bot-1',
      content: 'Always answer concisely in Brazilian Portuguese.',
      tier: 'essential',
      actor: 'user',
      userControlled: true,
    });
    expect(saved.revision).toBe(1);

    await expect(
      service.upsert({
        id: 'mem-style',
        botId: 'bot-1',
        content: 'Overwrite by agent',
        tier: 'searchable',
        actor: 'agent',
      }),
    ).rejects.toThrow(/user-locked/i);

    await expect(
      service.upsert({
        id: 'mem-style',
        botId: 'bot-1',
        content: 'Updated by user',
        tier: 'essential',
        actor: 'user',
        expectedRevision: 99,
      }),
    ).rejects.toThrow(/Revision conflict/i);
  });

  it('enforces strict essential context byte budget and supports host-scoped retrieval', async () => {
    const service = new TieredBotMemoryService(new InMemoryTieredBotMemoryRepository(), 300);
    await service.upsert({
      id: 'mem-github',
      botId: 'bot-1',
      content: 'Use conventional commits on this repo.',
      tier: 'searchable',
      actor: 'user',
      hostScope: 'https://github.com/org/repo',
    });

    const hostMatches = await service.listForHost('bot-1', 'gist.github.com');
    expect(hostMatches).toHaveLength(1);
    expect(hostMatches[0]?.id).toBe('mem-github');

    await expect(
      service.upsert({
        id: 'mem-huge',
        botId: 'bot-1',
        content: 'x'.repeat(350),
        tier: 'essential',
        actor: 'agent',
      }),
    ).rejects.toThrow(/budget exceeded/i);
  });
});
