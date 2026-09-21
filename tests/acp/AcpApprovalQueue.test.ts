import { AcpApprovalQueue } from '../../src/acp/AcpApprovalQueue.js';

function requestInput(sessionId = 's-1') {
  return {
    sessionId,
    type: 'file_size',
    message: 'The agent is trying to read a large file.',
    metadata: { path: 'big.bin' },
    toolName: 'Read',
  };
}

describe('AcpApprovalQueue', () => {
  it('should record requests as pending with identity and timestamps', () => {
    const queue = new AcpApprovalQueue({ now: () => new Date('2026-09-20T00:00:00.000Z') });
    const approval = queue.request(requestInput());

    expect(approval.id.length).toBeGreaterThan(0);
    expect(approval.status).toBe('pending');
    expect(approval.createdAt).toBe('2026-09-20T00:00:00.000Z');
    expect(approval.decidedAt).toBeNull();
    expect(approval.reoffered).toBe(false);
    expect(queue.size).toBe(1);
  });

  it('should decide at most once (first decision wins)', () => {
    const queue = new AcpApprovalQueue();
    const approval = queue.request(requestInput());

    expect(queue.decide(approval.id, true)).toBe(true);
    expect(queue.decide(approval.id, false)).toBe(false);
    expect(queue.decide('unknown-id', true)).toBe(false);
    expect(queue.pendingForSession('s-1')).toHaveLength(0);
  });

  it('should list pending approvals per session only', () => {
    const queue = new AcpApprovalQueue();
    const first = queue.request(requestInput('s-1'));
    queue.request(requestInput('s-2'));
    queue.decide(first.id, true);

    expect(queue.pendingForSession('s-1')).toHaveLength(0);
    expect(queue.pendingForSession('s-2')).toHaveLength(1);
  });

  it('should flag reoffered approvals without duplicating them', () => {
    const queue = new AcpApprovalQueue();
    const approval = queue.request(requestInput('s-9'));

    queue.markReoffered(approval.id);
    const pending = queue.pendingForSession('s-9');
    expect(pending).toHaveLength(1);
    expect(pending[0].reoffered).toBe(true);
    expect(queue.size).toBe(1);
  });
});
