import { TelegramPermissionLookupService } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramPermissionLookupService.js';
import type { PermissionRequest } from '../../../../../../../src/contracts/core/PermissionRequest.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function permission(id: string, status: PermissionRequest['status']): PermissionRequest {
  return asPartial({
    permission_id: id,
    status,
    executor: 'selfmod',
    kind: 'apply',
    reason: 'test request',
    requested_by: 'tester',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
}

function createService(pending: PermissionRequest[], all: PermissionRequest[]) {
  const calls: string[] = [];
  const service = new TelegramPermissionLookupService({
    permissionService: asPartial({
      listRequests: jest.fn(async (status: string, limit: number) => {
        calls.push(`list:${status}:${limit}`);
        return status === 'pending' ? pending : all;
      }),
      getRequest: jest.fn(async (id: string) => {
        calls.push(`get:${id}`);
        return all.find((entry) => entry.permission_id === id) ?? null;
      }),
    }),
  });
  return { service, calls };
}

describe('TelegramPermissionLookupService.resolvePermissionReference', () => {
  const pending = [
    permission('aaaa1111-0000-0000-0000-000000000001', 'pending'),
    permission('bbbb2222-0000-0000-0000-000000000002', 'pending'),
  ];
  const all = [...pending, permission('cccc3333-0000-0000-0000-000000000003', 'approved')];

  it('resolves human ordinals by position among pending approvals', async () => {
    const { service } = createService(pending, all);
    await expect(service.resolvePermissionReference('1')).resolves.toMatchObject({
      permission_id: 'aaaa1111-0000-0000-0000-000000000001',
    });
    await expect(service.resolvePermissionReference('2')).resolves.toMatchObject({
      permission_id: 'bbbb2222-0000-0000-0000-000000000002',
    });
  });

  it('accepts the #prefixed ordinal form decision cards may render', async () => {
    const { service } = createService(pending, all);
    await expect(service.resolvePermissionReference('#2')).resolves.toMatchObject({
      permission_id: 'bbbb2222-0000-0000-0000-000000000002',
    });
  });

  it('falls back to the full list when the pending queue is shorter than the ordinal', async () => {
    const { service } = createService([], all);
    await expect(service.resolvePermissionReference('1')).resolves.toMatchObject({
      permission_id: 'aaaa1111-0000-0000-0000-000000000001',
    });
  });

  it('rejects out-of-range ordinals with an honest error', async () => {
    const { service } = createService(pending, all);
    await expect(service.resolvePermissionReference('9')).rejects.toThrow(/out of range/);
  });

  it('never resolves a numeric reference as an id prefix', async () => {
    const { service, calls } = createService(pending, [
      permission('1abc0000-0000-0000-0000-000000000009', 'approved'),
      ...all,
    ]);
    // '1' is the pending ordinal, not the prefix of the id that starts with 1.
    await expect(service.resolvePermissionReference('1')).resolves.toMatchObject({
      permission_id: 'aaaa1111-0000-0000-0000-000000000001',
    });
    expect(calls).toContain('list:pending:40');
  });

  it('keeps exact id and prefix resolution for non-ordinal references', async () => {
    const { service } = createService(pending, all);
    await expect(
      service.resolvePermissionReference('aaaa1111-0000-0000-0000-000000000001'),
    ).resolves.toMatchObject({ permission_id: 'aaaa1111-0000-0000-0000-000000000001' });
    await expect(service.resolvePermissionReference('bbbb')).resolves.toMatchObject({
      permission_id: 'bbbb2222-0000-0000-0000-000000000002',
    });
  });

  it('requires a non-empty reference', async () => {
    const { service } = createService(pending, all);
    await expect(service.resolvePermissionReference('  ')).rejects.toThrow(/required/i);
  });
});
