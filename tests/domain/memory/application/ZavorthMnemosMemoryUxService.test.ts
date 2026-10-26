import { ZavorthMnemosMemoryUxService } from '../../../../src/domain/memory/application/ZavorthMnemosMemoryUxService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthMnemosMemoryUxService', () => {
  it('builds dashboard, cli and telegram memory controls without mutation', () => {
    const service = new ZavorthMnemosMemoryUxService({
      now: () => new Date('2026-05-18T12:00:00.000Z'),
      lintService: {
        lint: () => (asPartial({
          status: 'passed',
          summary: { findings: 0 },
        })),
      },
      proceduralMemoryService: {
        list: () => (asPartial({
          summary: { total: 1 },
          rules: [{ status: 'active' }],
        })),
      },
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot).toEqual(expect.objectContaining({
      version: 'zavorth-mnemos-memory-ux-v1',
      generatedAt: '2026-05-18T12:00:00.000Z',
      status: 'ready',
      safety: expect.objectContaining({
        providerCall: false,
        networkCall: false,
        durableMutation: false,
        zavorthControlCanWriteMemory: false,
        cliWriteRequiresApproval: true,
        telegramWriteRequiresApproval: true,
        rawJsonHiddenByDefault: true,
      }),
    }));
    expect(snapshot.summary.surfaces).toEqual(['zavorthControl', 'cli', 'telegram']);
    expect(snapshot.panels.map((panel) => panel.title)).toEqual(expect.arrayContaining([
      'Memory Health',
      'Procedural Rules',
      'Wiki Query',
      'Revocation',
    ]));
  });

  it('formats compact CLI and Telegram summaries', () => {
    const service = new ZavorthMnemosMemoryUxService({
      lintService: { lint: () => (asPartial({ status: 'passed', summary: { findings: 0 } })) },
      proceduralMemoryService: { list: () => (asPartial({ summary: { total: 0 }, rules: [] })) },
    });

    expect(service.formatCli()).toContain('Mnemos Memory UX');
    expect(service.formatCli()).toContain('zavorth memory mnemos');
    expect(service.formatTelegram()).toContain('/mnemos');
    expect(service.formatTelegram()).toContain('Procedural');
  });

  it('promotes blocked lint to blocked UX status', () => {
    const service = new ZavorthMnemosMemoryUxService({
      lintService: { lint: () => (asPartial({ status: 'blocked', summary: { findings: 2 } })) },
      proceduralMemoryService: { list: () => (asPartial({ summary: { total: 0 }, rules: [] })) },
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.status).toBe('blocked');
    expect(snapshot.summary.lintFindings).toBe(2);
  });
});
