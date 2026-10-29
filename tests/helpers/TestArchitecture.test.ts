import { describe, it, expect, jest } from '@jest/globals';
import {
  buildMockTask,
  buildMockChannelMessage,
  buildMockTenantContext,
  buildMockApprovalRequest,
  buildMockReceipt,
  buildMockPlatformCapability,
  createMockProxy,
} from './index.js';

interface IExampleDomainService {
  findTask(id: string): Promise<{ id: string; name: string }>;
  executeOperation(count: number): boolean;
  unimplementedMethod(): Promise<string>;
}

describe('Test Architecture: Factories & Dynamic Mock Proxy', () => {
  it('builds valid mock domain objects with sensible defaults', () => {
    const task = buildMockTask({ type: 'custom-type' });
    expect(task.id).toMatch(/^task-/);
    expect(task.type).toBe('custom-type');
    expect(task.status).toBe('pending');

    const msg = buildMockChannelMessage({ channel: 'telegram', text: 'hello' });
    expect(msg.channel).toBe('telegram');
    expect(msg.text).toBe('hello');

    const tenant = buildMockTenantContext();
    expect(tenant.role).toBe('operator');

    const approval = buildMockApprovalRequest({ actionClass: 'irreversible' });
    expect(approval.actionClass).toBe('irreversible');
    expect(approval.decision).toBe('pending');

    const receipt = buildMockReceipt({ actor: 'Thea' });
    expect(receipt.actor).toBe('Thea');

    const capability = buildMockPlatformCapability({ platform: 'whatsapp' });
    expect(capability.platform).toBe('whatsapp');
  });

  it('supports overrides for any partial property', () => {
    const customTime = 123456789;
    const task = buildMockTask({ createdAt: customTime, status: 'completed' });
    expect(task.createdAt).toBe(customTime);
    expect(task.status).toBe('completed');
  });

  it('dynamic mock proxy intercepts unmocked methods safely without throwing', async () => {
    const serviceMock = createMockProxy<IExampleDomainService>({
      executeOperation: (count: number) => count > 0,
    });

    // Explicit override works
    expect(serviceMock.executeOperation(5)).toBe(true);
    expect(serviceMock.executeOperation(-1)).toBe(false);

    // Unimplemented method provisions a mock function on the fly without breaking
    const result = await serviceMock.unimplementedMethod();
    expect(result).toBeUndefined();

    // Inspection properties behave appropriately
    expect((serviceMock as any).then).toBeUndefined();
    expect(serviceMock.toString()).toBe('[object MockProxy]');
  });
});
