import { SpeculativeToolActionBuffer, type SpeculativeToolCall } from '../../../../src/domain/execution/mission/SpeculativeToolActionBuffer.js';

describe('SpeculativeToolActionBuffer', () => {
  it('pre-executes safe read-only calls and caches the result', async () => {
    let executions = 0;
    const buffer = new SpeculativeToolActionBuffer(async (call) => {
      executions += 1;
      return { content: `result:${call.args.path}` };
    });

    const call: SpeculativeToolCall = {
      callId: 'c1',
      toolId: 'read_file',
      args: { path: 'a.txt' },
      tool: { id: 'read_file', risk: 'safe', requiresApproval: false, description: 'Read a file' },
    };

    const first = await buffer.offer(call);
    expect(first.status).toBe('executed');
    expect(first.committedFromCache).toBe(false);

    const second = await buffer.offer(call);
    expect(second.status).toBe('executed');
    expect(second.committedFromCache).toBe(true);
    expect(executions).toBe(1);
    expect(buffer.getCacheSize()).toBe(1);
  });

  it('queues mutable or high-risk calls instead of pre-executing them', async () => {
    let executions = 0;
    const buffer = new SpeculativeToolActionBuffer(async () => {
      executions += 1;
      return {};
    });

    const result = await buffer.offer({
      callId: 'c2',
      toolId: 'delete_record',
      args: { table: 'users' },
      tool: { id: 'delete_record', risk: 'danger', requiresApproval: true, description: 'Deletes data' },
    });

    expect(result.status).toBe('pending');
    expect(executions).toBe(0);
    expect(buffer.getPendingCount()).toBe(1);
    expect(buffer.getCacheSize()).toBe(0);
  });

  it('commits pending calls only when the trajectory wins', async () => {
    const executed: string[] = [];
    const buffer = new SpeculativeToolActionBuffer(async () => 'cached');

    await buffer.offer({
      callId: 'p1',
      toolId: 'write_file',
      args: { path: 'b.ts' },
      tool: { id: 'write_file', risk: 'attention', requiresApproval: false, description: 'Write' },
    });

    const committed = await buffer.commitPendingTrajectory(async (call) => {
      executed.push(call.toolId);
      return { written: true };
    });

    expect(committed).toHaveLength(1);
    expect(committed[0].callId).toBe('p1');
    expect(executed).toEqual(['write_file']);
    expect(buffer.getPendingCount()).toBe(0);
  });

  it('discards cache and queue when the branch is pruned', async () => {
    const buffer = new SpeculativeToolActionBuffer(async () => ({ data: 1 }));
    await buffer.offer({
      callId: 'c3',
      toolId: 'read_file',
      args: { path: 'a.txt' },
      tool: { id: 'read_file', risk: 'safe', requiresApproval: false, description: 'Read' },
    });
    expect(buffer.getCacheSize()).toBe(1);

    buffer.discardBranch();
    expect(buffer.getCacheSize()).toBe(0);
    expect(buffer.getPendingCount()).toBe(0);
  });
});
