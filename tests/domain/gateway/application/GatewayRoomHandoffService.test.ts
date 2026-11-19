import {
  GatewayRoomHandoffService,
  type GatewayRoomHandoffRecord,
} from '../../../../src/domain/gateway/application/GatewayRoomHandoffService.js';

describe('GatewayRoomHandoffService', () => {
  const groupId = 'group-handoff-1';
  const turnId = 'turn-handoff-1';

  it('records a handoff in the audit ledger', () => {
    const service = new GatewayRoomHandoffService({ maxDepth: 3, maxFanOut: 3 });

    const record = service.record({
      groupId,
      turnId,
      fromSessionId: 'session-a',
      toSessionId: 'session-b',
      reason: 'member handed off the conversation',
      depth: 1,
    });

    expect(record.fromSessionId).toBe('session-a');
    expect(record.toSessionId).toBe('session-b');
    expect(record.depth).toBe(1);
    expect(record.groupId).toBe(groupId);
    expect(record.turnId).toBe(turnId);
    expect(typeof record.id).toBe('string');
    expect(typeof record.at).toBe('string');
  });

  it('returns the audit ledger newest first', () => {
    const service = new GatewayRoomHandoffService();

    service.record({
      groupId,
      turnId: 'turn-1',
      fromSessionId: 'session-a',
      toSessionId: 'session-b',
      reason: 'first handoff',
      depth: 1,
    });
    service.record({
      groupId,
      turnId: 'turn-2',
      fromSessionId: 'session-b',
      toSessionId: 'session-c',
      reason: 'second handoff',
      depth: 2,
    });

    const audit = service.auditFor(groupId);
    expect(audit).toHaveLength(2);
    expect(audit[0].fromSessionId).toBe('session-b'); // newest first
    expect(audit[1].fromSessionId).toBe('session-a');
  });

  it('enqueues and dequeues a handoff', () => {
    const service = new GatewayRoomHandoffService();

    const entry = service.enqueue({
      groupId,
      turnId,
      fromSessionId: 'session-a',
      toSessionId: 'session-b',
      reason: 'target busy',
      depth: 1,
    });

    const queue = service.queueFor(groupId);
    expect(queue).toHaveLength(1);
    expect(queue[0].id).toBe(entry.id);

    const removed = service.dequeue(groupId, entry.id);
    expect(removed).toBe(true);

    const queueAfter = service.queueFor(groupId);
    expect(queueAfter).toHaveLength(0);
  });

  it('returns config with caps', () => {
    const service = new GatewayRoomHandoffService({ maxDepth: 5, maxFanOut: 2 });
    const config = service.configFor(groupId);
    expect(config.maxDepth).toBe(5);
    expect(config.maxFanOut).toBe(2);
  });

  it('isolates audit by group', () => {
    const service = new GatewayRoomHandoffService();

    service.record({
      groupId: 'group-a',
      turnId,
      fromSessionId: 'session-a',
      toSessionId: 'session-b',
      reason: 'handoff a',
      depth: 1,
    });
    service.record({
      groupId: 'group-b',
      turnId,
      fromSessionId: 'session-c',
      toSessionId: 'session-d',
      reason: 'handoff b',
      depth: 1,
    });

    expect(service.auditFor('group-a')).toHaveLength(1);
    expect(service.auditFor('group-b')).toHaveLength(1);
    expect(service.auditFor('group-c')).toHaveLength(0);
  });

  it('dequeue returns false for unknown entry', () => {
    const service = new GatewayRoomHandoffService();
    expect(service.dequeue(groupId, 'unknown-id')).toBe(false);
  });

  it('default caps are 3 and 3', () => {
    const service = new GatewayRoomHandoffService();
    const config = service.configFor(groupId);
    expect(config.maxDepth).toBe(3);
    expect(config.maxFanOut).toBe(3);
  });
});
