import path from 'node:path';
import { ZavorthCapabilityCertificationPackService } from '../services/ZavorthCapabilityCertificationPackService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthCapabilityCertificationPackService', () => {
  it('builds a complete certification snapshot across providers, channels, backends, skills and dashboard', async () => {
    const snapshot = await new ZavorthCapabilityCertificationPackService({
      now: () => new Date('2026-05-18T12:00:00.000Z'),
    }).buildSnapshot();

    expect(snapshot.contractVersion).toBe('zavorth-capability-certification-pack/1');
    expect(snapshot.surface).toBe('capability-certification-pack');
    expect(snapshot.providerCertification.missingRoutes).toEqual([]);
    expect(snapshot.providerCertification.routeCount).toBeGreaterThanOrEqual(80);
    expect(snapshot.gatewayMatrix.channels.map((channel) => channel.id)).toEqual(expect.arrayContaining([
      'telegram',
      'discord',
      'slack',
      'whatsapp',
      'signal',
      'email',
    ]));
    expect(snapshot.executionBackends.entries.map((backend) => backend.id)).toEqual(expect.arrayContaining([
      'local-supervised',
      'docker',
      'wsl',
      'ssh',
      'vercel-sandbox',
      'daytona',
      'generic-container',
    ]));
    expect(snapshot.skillEcosystem.nativeCategories).toHaveLength(10);
    expect(snapshot.safety).toEqual(expect.objectContaining({
      noLiveProviderClaimWithoutProof: true,
      noSkillMutationWithoutApproval: true,
      noExternalBackendLiveWithoutExplicitConfig: true,
      noZavorthControlStyleFork: true,
    }));
  });

  it('keeps configurable channels and backends explicit instead of claiming live status', async () => {
    const snapshot = await new ZavorthCapabilityCertificationPackService({
      env: {},
      now: () => new Date('2026-05-18T12:00:00.000Z'),
    }).buildSnapshot();

    expect(snapshot.gatewayMatrix.channels.find((channel) => channel.id === 'slack')?.status).toBe('configurable');
    expect(snapshot.executionBackends.entries.find((backend) => backend.id === 'ssh')?.status).toBe('not-configured');
    expect(snapshot.executionBackends.entries.every((backend) => backend.liveByDefault === false)).toBe(true);
  });

  it('blocks configured identity reference leaks', async () => {
    const fixtureRoot = path.resolve('zavorth-capability-certification-fixture');
    const fixturePath = (...parts: string[]) => normalize(path.join(fixtureRoot, ...parts));
    const files = new Map<string, string | null>([
      [fixturePath('src', 'clean.ts'), 'const model = "zavorth-default-model";'],
      [fixturePath('src', 'leak.ts'), `const ref = "${['legacy', 'agent', 'reference'].join('-')}";`],
      [fixturePath('scripts'), null],
      [fixturePath('tests'), null],
      [fixturePath('package.json'), '{}'],
    ]);
    const dirs = new Map<string, string[]>([
      [fixturePath('src'), ['clean.ts', 'leak.ts']],
      [fixturePath('scripts'), []],
      [fixturePath('tests'), []],
    ]);
    const service = new ZavorthCapabilityCertificationPackService({
      projectRoot: fixtureRoot,
      now: () => new Date('2026-05-18T12:00:00.000Z'),
      maturity: asPartial({
        buildSnapshot: () => ({
          status: 'needs-attention',
          summary: { dataLifecycleReleaseReady: true },
          distinctions: { identityScanClean: true, hostLiveCertificationHonest: true },
        }),
      }),
      existsSync: asPartial(((target: string) => files.has(normalize(target)) || dirs.has(normalize(target)))),
      readFileSync: asPartial(((target: string) => files.get(normalize(target)) || '')),
      readdirSync: asPartial(((target: string) => dirs.get(normalize(target)) || [])),
      statSync: asPartial(((target: string) => ({
        isDirectory: () => dirs.has(normalize(target)),
      }))),
    });

    const snapshot = await service.buildSnapshot();

    expect(snapshot.summary.conceptualExternalReferenceLeaks).toBe(1);
    expect(snapshot.safety.noConceptualExternalReferences).toBe(false);
    expect(snapshot.stages.find((stage) => stage.id === 'freeze-baseline')?.status).toBe('blocked');
  });
});

function normalize(value: string): string {
  return value.replace(/\\/g, '/');
}
