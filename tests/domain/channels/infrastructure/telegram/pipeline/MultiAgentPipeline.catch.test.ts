import { MultiAgentPipeline } from '../../../../../../src/domain/channels/infrastructure/telegram/pipeline/MultiAgentPipeline.js';
import { getI18nService } from '../../../../../../src/i18n/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const i18n = getI18nService();
let originalLocale: string;

beforeAll(() => {
  originalLocale = i18n.getLocale();
  i18n.setLocale('en');
});

afterAll(() => {
  i18n.setLocale(originalLocale);
});

describe('MultiAgentPipeline.runWorkflow failure path — phase U4', () => {
  it('never exposes err.message to the chat, composing the failure descriptor instead', async () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const rawMessage = `boom with secret ${liveSecret} and ECONNREFUSED 127.0.0.1:4311`;
    // The workflow runner absorbs a failing submit and publishes a resume
    // summary, so the pipeline failure path is entered when the workflow
    // cannot even be introduced to the chat.
    const reply = jest.fn()
      .mockRejectedValueOnce(new Error(rawMessage))
      .mockResolvedValue(undefined);

    const pipeline = new MultiAgentPipeline(asPartial({ submit: jest.fn() }));
    const ctx = asPartial({ reply });

    await pipeline.runWorkflow(ctx, 'ship', 'Feche a entrega', 'C:/repo');

    const lastReply = String(reply.mock.calls[reply.mock.calls.length - 1][0]);
    expect(lastReply).toContain('Reason:');
    expect(lastReply).toContain('Likely cause:');
    expect(lastReply).toContain('Next step:');
    expect(lastReply).toMatch(/Reference: err_[0-9a-f]{8}/);
    // The raw message and the live secret never reach the chat (LEI ZERO).
    expect(lastReply).not.toContain(rawMessage);
    expect(lastReply).not.toContain(liveSecret);
    expect(lastReply).not.toContain('ECONNREFUSED');
  });
});
