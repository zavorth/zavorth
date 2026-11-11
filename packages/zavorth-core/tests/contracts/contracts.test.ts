import { describe, expect, it } from 'vitest';

import type {
  ActorRef,
  DomainResult,
  OperationReceipt,
  Page,
  PageRequest,
} from '../../src/contracts';

describe('domain result', () => {
  it('carries a value when the operation succeeded', () => {
    const result: DomainResult<number> = { ok: true, value: 42 };

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(42);
    }
  });

  it('carries a typed failure when the operation failed', () => {
    const result: DomainResult<number> = {
      ok: false,
      error: { code: 'not_allowed', message: 'The operator refused.' },
    };

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('not_allowed');
      expect(result.error.message).toBe('The operator refused.');
    }
  });
});

describe('pagination', () => {
  it('describes a page and the cursor that follows it', () => {
    const request: PageRequest = { limit: 20, cursor: 'cursor-1' };
    const page: Page<string> = { items: ['a', 'b'], nextCursor: 'cursor-2', total: 2 };

    expect(request.limit).toBe(20);
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBe('cursor-2');
    expect(page.total).toBe(2);
  });

  it('marks the end of a collection with a null cursor', () => {
    const page: Page<string> = { items: [], nextCursor: null };

    expect(page.nextCursor).toBeNull();
  });
});

describe('operation receipt', () => {
  it('describes who did what and when', () => {
    const actor: ActorRef = { kind: 'user', id: 'operator-1', label: 'Operator' };
    const receipt: OperationReceipt = {
      receiptId: 'receipt-1',
      issuedAt: 1_000,
      actor,
      summary: 'Granted a duration lease.',
    };

    expect(receipt.receiptId).toBe('receipt-1');
    expect(receipt.issuedAt).toBe(1_000);
    expect(receipt.actor.kind).toBe('user');
    expect(receipt.summary).toBe('Granted a duration lease.');
  });
});
