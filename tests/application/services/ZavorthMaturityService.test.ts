import fs from 'node:fs';
import path from 'node:path';

import { ZavorthMaturityService } from '../../../src/application/services/ZavorthMaturityService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


const NOW = new Date('2026-05-10T12:00:00.000Z');
const REPO_ROOT = path.resolve(__dirname, '../../../');

describe('ZavorthMaturityService', () => {
  it('builds a daily-use-ready maturity snapshot while keeping live production honest', () => {
    const service = buildService();

    const snapshot = service.buildSnapshot();

    expect(snapshot.contractVersion).toBe('zavorth-maturity.v1');
    expect(snapshot.status).toBe('needs-attention');
    expect(snapshot.summary.dailyUseReady).toBe(true);
    expect(snapshot.summary.productionLiveReady).toBe(false);
    expect(snapshot.summary.localsOrPartials).toBe(1);
    expect(snapshot.distinctions).toEqual(expect.objectContaining({
      contractReady: true,
      dailyUseReady: true,
      productionLiveReady: false,
      zavorthControlVisualQaClaimed: false,
      hostLiveCertificationHonest: true,
      dataLifecycleComplete: true,
    }));
    expect(snapshot.gates.map((gate) => gate.id)).toEqual(expect.arrayContaining([
      'channel-experience-contract',
      'contract-vs-live-boundary',
      'host-live-certification',
      'operational-maturity-matrix',
      'local-partial-truth-ledger',
      'zavorthControl-contract-and-visual-qa',
      'privacy-data-lifecycle',
      'operator-simplicity',
    ]));
  });

  it('blocks maturity when channel contracts fail', () => {
    const service = buildService({
      channelReleaseReady: false,
      channelBlockers: 2,
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.status).toBe('blocked');
    expect(snapshot.summary.dailyUseReady).toBe(false);
    expect(snapshot.gates.find((gate) => gate.id === 'channel-experience-contract')).toEqual(expect.objectContaining({
      status: 'blocked',
    }));
  });

  it('reports an incomplete channel snapshot as blocked instead of throwing', () => {
    const service = buildService({
      channelSnapshot: { summary: { releaseReady: true, certified: 2, total: 2, blockers: 0 } },
    });

    const snapshot = service.buildSnapshot();

    const channelGate = snapshot.gates.find((gate) => gate.id === 'channel-experience-contract');
    const visualGate = snapshot.gates.find((gate) => gate.id === 'zavorthControl-contract-and-visual-qa');
    expect(channelGate).toEqual(expect.objectContaining({ status: 'blocked' }));
    expect(channelGate?.evidence).toEqual(expect.arrayContaining(['zavorthControl=missing']));
    expect(visualGate).toEqual(expect.objectContaining({ status: 'blocked' }));
    expect(visualGate?.evidence).toEqual(expect.arrayContaining(['routes=missing']));
    expect(snapshot.status).toBe('blocked');
  });

  it('renders a compact maturity report', () => {
    const service = buildService();

    const report = service.renderReport();

    expect(report).toContain('Zavorth Product Maturity');
    expect(report).toContain('Status: needs-attention');
    expect(report).toContain('Local/partial routes explicit: 1');
  });
});

function buildService(options: {
  channelReleaseReady?: boolean;
  channelBlockers?: number;
  files?: Record<string, string>;
  /** Replaces the whole channel snapshot, for the incomplete-evidence path. */
  channelSnapshot?: Record<string, unknown>;
} = {}): ZavorthMaturityService {
  const files = options.files || defaultFiles();
  const projectRoot = path.resolve(path.sep, 'fixture', 'zavorth');
  return new ZavorthMaturityService({
    projectRoot,
    now: () => NOW,
    channelExperienceCertificationService: {
      buildSnapshot: () => asPartial(options.channelSnapshot ?? channelSnapshot({
        releaseReady: options.channelReleaseReady !== false,
        blockers: options.channelBlockers || 0,
      })),
    },
    liveReadinessCertificationService: {
      buildSnapshot: () => asPartial(liveSnapshot()),
    },
    hostLiveCertificationService: {
      buildSnapshot: () => asPartial(hostLiveSnapshot()),
    },
    dataLifecyclePolicyService: {
      buildSnapshot: () => asPartial(dataLifecycleSnapshot()),
    },
    dashboardVisualQaService: {
      buildSnapshot: () => asPartial(dashboardVisualQaSnapshot()),
    },
    operationalMaturityService: {
      validate: () => asPartial(operationalReport()),
    },
    existsSync: (targetPath: string) => fileOrDirectoryExists(projectRoot, targetPath, files),
    readFileSync: (targetPath: string) => {
      const key = toRelative(projectRoot, targetPath);
      if (!files[key]) {
        throw new Error(`missing fixture file: ${key}`);
      }
      return asPartial(files[key]);
    },
  });
}

function fileOrDirectoryExists(projectRoot: string, targetPath: string, files: Record<string, string>): boolean {
  const relative = toRelative(projectRoot, targetPath);
  if (files[relative]) {
    return true;
  }
  const prefix = relative ? `${relative}/` : '';
  return Object.keys(files).some((key) => key.startsWith(prefix));
}

function defaultFiles(): Record<string, string> {
  return {
    'package.json': JSON.stringify({ scripts: requiredScripts() }),
    'src/index.ts': 'export const name = "Zavorth";',
    'src/security/SensitiveDataGuard.ts': 'ok',
    'src/presentation/zavorth-control//lib/logExportRedaction.ts': 'ok',
    'src/presentation/zavorth-control//lib/db/backupSanitizer.ts': 'ok',
    'docs/security.md': 'ok',
  };
}

/**
 * Reads the operator scripts from the real package.json rather than keeping a
 * hand-maintained copy here. A copy is guaranteed to drift the next time a
 * script is renamed or archived, which is how this fixture came to advertise
 * `zavorth:dashboard-visual-qa` after the surface became zavorthControl.
 */
function requiredScripts(): Record<string, string> {
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'),
  ) as { scripts?: Record<string, string> };
  return packageJson.scripts ?? {};
}

function channelSnapshot(input: { releaseReady: boolean; blockers: number }) {
  return {
    contractVersion: 'channel-experience-certification.v1',
    summary: {
      releaseReady: input.releaseReady,
      blockers: input.blockers,
      certified: input.releaseReady ? 2 : 1,
      total: 2,
      requiredPassed: input.releaseReady ? 20 : 18,
      requiredTotal: 20,
    },
zavorthControlEvidence: {
        status: 'contract-ready',
        note: 'Fixture evidence.',
        routes: ['/api/web/channels'],
        requiredSurfaceItems: ['status card', 'actions'],
      },
    entries: [
      {
        channelId: 'telegram',
        readiness: 'ready',
        transport: 'native',
        implementationState: 'full',
      },
      {
        channelId: 'whatsapp',
        readiness: 'partial',
        transport: 'local',
        implementationState: 'partial',
      },
    ],
  };
}

function liveSnapshot() {
  return {
    status: 'certified',
    statement: {
      productionLiveRelease: 'not-claimed-without-operator-live-receipts',
    },
    policy: {
      noLiveIoDuringCertification: true,
    },
  };
}

function hostLiveSnapshot() {
  return {
    contractVersion: 'zavorth-host-live-certification.v1',
    summary: {
      total: 2,
      liveReady: 0,
      hostReady: 0,
contractOnly: 1,
        localOrPartial: 1,
        blocked: 0,
        productionLiveCertified: false,
      },
      entries: [],
      selected: null,
      distinctions: {
        contractReadyIsNotLive: true,
        noExternalSendDuringCertification: true,
        localsAndPartialsAreVisible: true,
        liveRequiresBoundedRecipients: true,
        liveRequiresProviderEvidence: true,
      },
    commands: {
      nextStep: 'Promover provider real.',
    },
  };
}

function dataLifecycleSnapshot() {
  return {
    contractVersion: 'zavorth-data-lifecycle.v1',
    summary: {
      total: 10,
      covered: 10,
      exportable: 10,
      deletable: 10,
      redactionCovered: 9,
      releaseReady: true,
    },
    issues: [],
    commands: {
      nextStep: 'Manter lifecycle.',
    },
  };
}

function dashboardVisualQaSnapshot() {
  return {
    contractVersion: 'zavorth-dashboard-visual-qa.v1',
    status: 'plan-ready',
    summary: {
      scenarios: 3,
      viewports: 2,
      artifactsPresent: 1,
      artifactsExpected: 4,
      evidenceReady: false,
    },
    commands: {
      nextStep: 'Gerar screenshots.',
    },
  };
}

function operationalReport() {
  return {
    ok: true,
    issues: [],
    snapshot: {
      schemaVersion: 'operational-maturity.v1',
      summary: { total: 7 },
      invariants: {
        nexusIsSurfaceOnly: true,
        echoIsEdgeLayerOnly: true,
      },
    },
  };
}

function toRelative(projectRoot: string, targetPath: string): string {
  return targetPath.replace(/\\/g, '/').replace(projectRoot.replace(/\\/g, '/'), '').replace(/^\/+/, '');
}
