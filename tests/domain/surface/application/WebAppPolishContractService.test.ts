import { WebAppPolishContractService } from '../../../../src/domain/surface/application/WebAppPolishContractService.js';
import { ZavorthControlDashboardAssetReader } from '../../../../src/domain/surface/presentation/zavorthControl/ZavorthControlDashboardAssetReader.js';

/**
 * The polish gate inspects the dashboard that actually ships at
 * assets/zavorth-control; the retired web-console shell was never served and
 * is gone.
 */
const dashboardReader = new ZavorthControlDashboardAssetReader({});
const DASHBOARD_HTML = dashboardReader.read('html');
const DASHBOARD_SCRIPT = dashboardReader.read('script');
const DASHBOARD_STYLES = dashboardReader.read('styles');

describe('WebAppPolishContractService', () => {
  it('passes against the current repository web/app polish contract', () => {
    const service = new WebAppPolishContractService();
    const snapshot = service.buildSnapshot();

    expect(snapshot.gate).toBe('web-app-polish');
    expect(snapshot.surface).toBe('web-app-polish');
    expect(snapshot.summary.ok).toBe(true);
    expect(snapshot.status).toBe('ready');
    expect(snapshot.requirements.map((requirement) => requirement.id)).toContain('control-session-lifecycle');
    expect(snapshot.nextRecommendedGate).toEqual(expect.objectContaining({
      stage: '43',
      title: 'Artifact And Replay Workbench',
    }));
  });

  it('exposes every shipped requirement against the served dashboard', () => {
    const service = new WebAppPolishContractService({
      html: DASHBOARD_HTML,
      script: DASHBOARD_SCRIPT,
      styles: DASHBOARD_STYLES,
      packageJson: packageJsonFixture(),
      existsSync: () => true,
      readFileSync: () => '',
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'requirement:control-session-lifecycle', status: 'pass' }),
      expect.objectContaining({ id: 'requirement:operator-terminal', status: 'pass' }),
      expect.objectContaining({ id: 'requirement:operational-mesh-sectors', status: 'pass' }),
    ]));
  });

  it('fails when the command palette loses its keyboard-first navigation', () => {
    const html = DASHBOARD_HTML
      .replace('id="cmd-input"', 'id="cmd-input-missing"')
      .replace('id="search-trigger"', 'id="search-trigger-missing"');
    const service = new WebAppPolishContractService({
      html,
      script: DASHBOARD_SCRIPT,
      styles: DASHBOARD_STYLES,
      packageJson: packageJsonFixture(),
      existsSync: () => true,
      readFileSync: () => '',
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(false);
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'requirement:product-command-palette',
        status: 'fail',
      }),
    ]));
  });

  it('fails when the control-session lifecycle disappears from the dashboard script', () => {
    const service = new WebAppPolishContractService({
      html: DASHBOARD_HTML,
      script: DASHBOARD_SCRIPT.replaceAll('renewControlSession', 'renewSessionMissing'),
      styles: DASHBOARD_STYLES,
      packageJson: packageJsonFixture(),
      existsSync: () => true,
      readFileSync: () => '',
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(false);
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'requirement:control-session-lifecycle',
        status: 'fail',
      }),
    ]));
  });

  it('fails when web polish package gates are not exposed', () => {
    const service = new WebAppPolishContractService({
      html: DASHBOARD_HTML,
      script: DASHBOARD_SCRIPT,
      styles: DASHBOARD_STYLES,
      packageJson: packageJsonFixture({
        'qa:web-app-polish': '',
      }),
      existsSync: () => true,
      readFileSync: () => '',
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(false);
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'package:qa:web-app-polish',
        status: 'fail',
      }),
    ]));
  });

  it('fails when the responsive layout contract disappears', () => {
    const service = new WebAppPolishContractService({
      html: DASHBOARD_HTML,
      script: DASHBOARD_SCRIPT,
      styles: DASHBOARD_STYLES.replaceAll('@media (max-width: 640px)', '@media (min-width: 641px)'),
      packageJson: packageJsonFixture(),
      existsSync: () => true,
      readFileSync: () => '',
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(false);
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'requirement:responsive-scannable-layout',
        status: 'fail',
      }),
    ]));
  });

  it('renders a human report with the next gate recommendation', () => {
    const service = new WebAppPolishContractService({
      html: DASHBOARD_HTML,
      script: DASHBOARD_SCRIPT,
      styles: DASHBOARD_STYLES,
      packageJson: packageJsonFixture(),
      existsSync: () => true,
      readFileSync: () => '',
      now: () => new Date('2026-04-24T00:00:00.000Z'),
    });

    const report = service.renderReport();

    expect(report).toContain('[web-app-polish] Web/App Polish');
    expect(report).toContain('Next recommended step: artifact-replay - Artifact And Replay Workbench');
  });
});

function packageJsonFixture(overrides: Record<string, string> = {}) {
  return {
    scripts: {
      'web-surface:check': 'node scripts/check-surface-syntax.mjs --target=web-components',
      'test:web:qa': 'jest tests/domain/surface/presentation/dashboard --runInBand',
      'test:web:smoke': 'node scripts/web-app-smoke.mjs',
      'qa:web-app-polish': 'npx tsx scripts/web-app-polish.ts --require-pass',
      ...overrides,
    },
  };
}