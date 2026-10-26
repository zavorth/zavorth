import os from 'os';
import path from 'path';
import { ZavorthSelfHealingReceiptService } from '../../../src/application/services/ZavorthSelfHealingReceiptService.js';
import { ZavorthSelfHealingUxService } from '../../../src/application/services/ZavorthSelfHealingUxService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthSelfHealingReceiptService', () => {
  it('writes redacted receipts and projects them into Experience receipts', () => {
    const service = new ZavorthSelfHealingReceiptService({
      now: () => new Date('2026-05-21T12:00:00.000Z'),
      storePath: path.join(os.tmpdir(), `zavorth-self-healing-receipt-${Date.now()}.jsonl`),
    });
    const projection = new ZavorthSelfHealingUxService().buildProjection({
      attempted: 'Call provider',
      error: new Error('quota failed for OPENAI_API_KEY=sk-secret-value-1234567890'),
      snapshot: asPartial({
        agent: { providerLabel: 'openai', modelLabel: 'gpt-test' },
        health: { status: 'attention', summary: 'quota', warnings: [] },
      }),
      providerMatrix: asPartial({
        entries: [{ id: 'gemini', status: 'ready', defaultRouteAllowed: true }],
      }),
    });

    const receipt = service.append({
      projection,
      status: 'applied',
      applied: true,
      fallbackProvider: 'gemini',
      summary: 'Recovered with fallback OPENAI_API_KEY=sk-secret-value-1234567890',
    });
    const projected = service.toExperienceReceipts(1);

    expect(receipt.rawSecretsSerialized).toBe(false);
    expect(JSON.stringify(receipt)).not.toContain('sk-secret-value');
    expect(projected[0]).toEqual(expect.objectContaining({
      id: receipt.id,
      source: 'self-healing',
      status: 'ready',
    }));
  });
});
