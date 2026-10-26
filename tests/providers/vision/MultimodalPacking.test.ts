import { planImageDelivery } from '../../../src/domain/providers/infrastructure/vision/ImageInputRouter.js';
import type { ChatMessage } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

const image = { mimeType: 'image/png', data: 'aW1hZ2U=' };
const audio = { mimeType: 'audio/mpeg', data: 'YXVkaW8=' };

const mixedConversation: ChatMessage[] = [
  { role: 'user', content: 'describe this', inlineData: [image] },
  { role: 'assistant', content: 'sure' },
  { role: 'user', content: 'and this one', inlineData: [image, audio] },
];

describe('planImageDelivery', () => {
  it('packs the whole request natively when the model supports vision', () => {
    const plan = planImageDelivery(mixedConversation, 'auto', true);

    expect(plan.delivery).toBe('native');
    expect(plan.native).toBe(true);
    expect(plan.messagesWithImages).toEqual([0, 2]);
    expect(plan.imageCount).toBe(2);
    expect(plan.mode).toBe('auto');
    expect(plan.vision).toBe(true);
  });

  it('falls back to describer notes for the whole request without vision', () => {
    const plan = planImageDelivery(mixedConversation, 'auto', false);

    expect(plan.delivery).toBe('text');
    expect(plan.native).toBe(false);
    expect(plan.imageCount).toBe(2);
  });

  it('honors forced modes regardless of capabilities', () => {
    expect(planImageDelivery(mixedConversation, 'native', false).delivery).toBe('native');
    expect(planImageDelivery(mixedConversation, 'text', true).delivery).toBe('text');
  });

  it('reports an empty plan for text-only requests', () => {
    const plan = planImageDelivery([{ role: 'user', content: 'hello' }], 'auto', true);

    expect(plan.imageCount).toBe(0);
    expect(plan.messagesWithImages).toEqual([]);
  });

  it('ignores non-image attachments when counting', () => {
    const plan = planImageDelivery(
      [{ role: 'user', content: 'listen', inlineData: [audio] }],
      'auto',
      false,
    );

    expect(plan.imageCount).toBe(0);
    expect(plan.delivery).toBe('text');
  });
});
