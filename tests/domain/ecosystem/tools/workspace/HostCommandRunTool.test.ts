import { HostCommandRunTool } from '../../../../../src/domain/ecosystem/tools/workspace/HostCommandRunTool.js';
import { Database } from '../../../../../src/shared/infrastructure/storage/Database.js';
import type { HostCommandApprovalService } from '../../../../../src/domain/governance/infrastructure/approvals/HostCommandApprovalService.js';
import type { HostCommandRunnerService } from '../../../../../src/application/services/HostCommandRunnerService.js';
import type { HostCommandPayloadCache } from '../../../../../src/application/services/HostCommandPayloadCache.js';

function createDependencyStubs(): {
  approvalService: HostCommandApprovalService;
  runnerService: HostCommandRunnerService;
  payloadCache: HostCommandPayloadCache;
} {
  return {
    approvalService: {} as HostCommandApprovalService,
    runnerService: {} as HostCommandRunnerService,
    payloadCache: { get: jest.fn(), delete: jest.fn() } as unknown as HostCommandPayloadCache,
  };
}

describe('HostCommandRunTool database fallback', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('falls back to the typed active database singleton when no database is injected', () => {
    const getActiveInstanceSpy = jest
      .spyOn(Database, 'getActiveInstance')
      .mockReturnValue(null);
    const stubs = createDependencyStubs();

    const tool = new HostCommandRunTool(undefined, stubs.approvalService, stubs.runnerService, stubs.payloadCache);

    expect(getActiveInstanceSpy).toHaveBeenCalledTimes(1);
    expect((tool as unknown as { db: Database | null }).db).toBeNull();
  });

  it('uses the existing active database instance without creating one', () => {
    const activeDb = {} as Database;
    const getActiveInstanceSpy = jest
      .spyOn(Database, 'getActiveInstance')
      .mockReturnValue(activeDb);
    const stubs = createDependencyStubs();

    const tool = new HostCommandRunTool(undefined, stubs.approvalService, stubs.runnerService, stubs.payloadCache);

    expect(getActiveInstanceSpy).toHaveBeenCalledTimes(1);
    expect((tool as unknown as { db: Database | null }).db).toBe(activeDb);
  });

  it('keeps an explicitly injected database and skips the singleton lookup', () => {
    const getActiveInstanceSpy = jest.spyOn(Database, 'getActiveInstance');
    const explicitDb = {} as Database;
    const stubs = createDependencyStubs();

    const tool = new HostCommandRunTool(explicitDb, stubs.approvalService, stubs.runnerService, stubs.payloadCache);

    expect(getActiveInstanceSpy).not.toHaveBeenCalled();
    expect((tool as unknown as { db: Database | null }).db).toBe(explicitDb);
  });
});
