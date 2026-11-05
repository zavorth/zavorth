import { unifiedCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UnifiedCommandRegistry';
import { registerCanonicalCommands } from '../../../src/domain/execution/infrastructure/commands/commandCatalog';
import type { MemoryDoctorReport } from '../../../src/domain/memory/domain/doctor/MemoryDoctorTypes';

const mockAudit = jest.fn(async (): Promise<MemoryDoctorReport> => report);
const mockRepair = jest.fn(async (): Promise<MemoryDoctorReport> => report);

jest.mock('../../../src/bootstrap/memoryDoctorComposition.js', () => ({
  memoryDoctor: () => ({ audit: mockAudit, repair: mockRepair }),
}));

const report: MemoryDoctorReport = {
  checkedAt: '2026-02-01T00:00:00.000Z',
  findings: [
    {
      id: 'scope-index-health',
      status: 'ok',
      title: 'Scope index and columns',
      detail: 'The scope index exists and all 3 memory/memories carry a scope.',
      evidence: { totalRows: 3 },
      remediation: null,
      repaired: false,
    },
  ],
  summary: { total: 1, passed: 1, warnings: 0, failures: 0, repaired: 0 },
  repairs: [],
  skipped: ['mnemos-scope-collection'],
};

const CTX = {
  surface: {
    kind: 'cli' as const,
    locale: 'en',
    width: 80,
    sensoryModalities: ['streaming_text' as const],
    maxMessageLength: 4096,
  },
  args: [] as string[],
  flags: {},
  locale: 'en',
  userId: 'cli',
  sessionId: 'cli',
};

describe('zavorth doctor - the memory plane (Fase 1.6)', () => {
  beforeAll(() => {
    if (unifiedCommandRegistry.listAll().length === 0) {
      registerCanonicalCommands((descriptor) => unifiedCommandRegistry.register(descriptor));
    }
  });

  beforeEach(() => {
    mockAudit.mockClear();
    mockRepair.mockClear();
  });

  it('audits the memory plane when the operator asks for diagnostics', async () => {
    const result = await unifiedCommandRegistry.execute('doctor', CTX);

    expect(mockAudit).toHaveBeenCalledTimes(1);
    expect(mockRepair).not.toHaveBeenCalled();
    expect(result.data?.memory).toMatchObject({ skipped: ['mnemos-scope-collection'] });
  });

  it('repairs the memory plane when the operator asks for --fix', async () => {
    await unifiedCommandRegistry.execute('doctor', { ...CTX, args: ['--fix'] });

    expect(mockRepair).toHaveBeenCalledTimes(1);
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it('repairs the memory plane when the operator asks for --repair', async () => {
    await unifiedCommandRegistry.execute('doctor', { ...CTX, args: ['--repair'] });

    expect(mockRepair).toHaveBeenCalledTimes(1);
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it('names the checks it could not verify instead of hiding them', async () => {
    const result = await unifiedCommandRegistry.execute('doctor', CTX);
    const hint = result.blocks.find((block) => block.kind === 'hint');

    expect(hint).toMatchObject({ kind: 'hint' });
    expect((hint as { message: string }).message).toContain('mnemos-scope-collection');
  });
});
