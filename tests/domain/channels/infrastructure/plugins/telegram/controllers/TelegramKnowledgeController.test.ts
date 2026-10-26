import { TelegramKnowledgeController } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramKnowledgeController';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramKnowledgeController', () => {
  it('saves a snippet through the snippet service', async () => {
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
    });
    const snippetService = asPartial({
      save: jest.fn().mockResolvedValue(undefined),
    });
    const controller = new TelegramKnowledgeController(asPartial({}), snippetService);

    await controller.handleSave(ctx, 'deploy npm run build', '42');

    expect(snippetService.save).toHaveBeenCalledWith('42', 'deploy', 'npm run build');
    expect(ctx.reply).toHaveBeenCalledWith('Snippet "deploy" saved.');
  });

  it('lists memory entries using the memory service', async () => {
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
    });
    const memoryService = asPartial({
      listAll: jest.fn().mockResolvedValue([
        { category: 'contexto', key: 'projeto', value: 'Zavorth' },
      ]),
    });
    const controller = new TelegramKnowledgeController(memoryService, asPartial({}));

    await controller.handleMemory(ctx, '42');

    expect(String(ctx.reply.mock.calls.map((c) => c?.[0]).join('\n'))).toContain('[contexto] projeto: Zavorth');
  });
});
