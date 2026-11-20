import {
  ZAVORTH_PRODUCT_DEMO_CONTRACT_VERSION,
  type ZavorthProductDemoConnectorCheck,
  type ZavorthProductDemoDoctorCheck,
  type ZavorthProductDemoQuickstartStep,
  type ZavorthProductDemoSnapshot,
  type ZavorthProductDemoStatus,
} from '../../contracts/release/ZavorthProductDemoContract.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export type ZavorthProductDemoRuntime = {
  now?: () => Date;
  env?: Record<string, string | undefined>;
  browserDemoPath?: string;
};

const QUICKSTART_STEPS: ZavorthProductDemoQuickstartStep[] = [
  {
    id: 'install',
    minute: '0-3',
    command: 'npm install',
    label: 'Install dependencies',
    outcome: 'local developer dependencies are available.',
    sideEffect: 'dependencies',
  },
  {
    id: 'setup-preview',
    minute: '3-4',
    command: 'zavorth start',
    label: 'Run the product start path',
    outcome: 'Zavorth previews setup, points to Home, shows connector doctor and keeps the visual demo optional.',
    sideEffect: 'none',
  },
  {
    id: 'open-home',
    minute: '4-6',
    command: 'zavorth go',
    label: 'Open Home',
    outcome: 'The local Home opens at /zavorthControl with Inbox, Tasks, Approvals, Receipts and Connectors.',
    sideEffect: 'local-runtime',
  },
  {
    id: 'run-demo',
    minute: '6-8',
    command: 'zavorth demo browser',
    label: 'Open the visual browser demo',
    outcome: 'A local browser-friendly demo shows Home, approvals, receipts and connector setup without requiring live secrets.',
    sideEffect: 'none',
  },
  {
    id: 'open-connector',
    minute: '8-10',
    command: 'zavorth connector doctor',
    label: 'Run connector doctor',
    outcome: 'Connector doctor shows which connectors are ready, which need setup, and which are blocked.',
    sideEffect: 'none',
  },
  {
    id: 'approve-task',
    minute: '10-12',
    command: 'zavorth approve',
    label: 'Approve a task',
    outcome: 'Approves a pending task and shows the receipt.',
    sideEffect: 'approval',
  },
  {
    id: 'run-task',
    minute: '12-15',
    command: 'zavorth task run "create a simple api"',
    label: 'Run a governed task',
    outcome: 'Runs a governed task with approval, execution and receipt.',
    sideEffect: 'task',
  },
  {
    id: 'check-receipts',
    minute: '15-16',
    command: 'zavorth receipts',
    label: 'Check receipts',
    outcome: 'Shows all receipts with status, duration and artifacts.',
    sideEffect: 'none',
  },
];

export class ZavorthProductDemoService {
  private readonly now: () => Date;
  private readonly env: Record<string, string | undefined>;
  private readonly browserDemoPath: string;

  constructor(runtime: ZavorthProductDemoRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.env = runtime.env || {};
    this.browserDemoPath = runtime.browserDemoPath || 'assets/zavorth-demo/index.html';
  }

  public buildSnapshot(): ZavorthProductDemoSnapshot {
    const generatedAt = new Date().toISOString();

    const connectors = this.buildConnectorChecklist();
    const doctor = this.buildDoctorChecks(connectors);
    const visualHome = {
      browserDemoCommand: 'zavorth demo browser',
      browserDemoPath: this.browserDemoPath,
      localVisualDemo: true,
    };
    const quickstart = QUICKSTART_STEPS;
    const missing = connectors.filter((c) => c.status !== 'live-ready').map((c) => c.id);
    const status: ZavorthProductDemoStatus = missing.length === 0 ? 'ready' : 'needs_setup';

    return {
      version: ZAVORTH_PRODUCT_DEMO_CONTRACT_VERSION,
      generatedAt: new Date().toISOString(),
      status,
      connectors,
      doctor,
      visualHome,
      quickstart,
      missing,
    };
  }

  private buildConnectorChecklist(): ZavorthProductDemoConnectorCheck[] {
    const channelIds = Object.values(CHANNEL_IDS);
    return channelIds.map((id) => ({
      id,
      label: id.charAt(0).toUpperCase() + id.slice(1),
      status: 'configured-only' as const,
      installCommand: `zavorth connector install ${id}`,
      setupCommand: `zavorth connector setup ${id}`,
      doctorCommand: `zavorth connector doctor ${id}`,
      lastChecked: new Date().toISOString(),
    }));
  }

  private buildDoctorChecks(connectors: ZavorthProductDemoConnectorCheck[]): ZavorthProductDemoDoctorCheck[] {
    return connectors.map((c) => ({
      connectorId: c.id,
      status: c.status,
      checks: [
        { name: 'Credentials', passed: false, details: 'Credentials not validated' },
        { name: 'Connectivity', passed: false, details: 'Connection not tested' },
        { name: 'Permissions', passed: false, details: 'Permissions not verified' },
      ],
      lastRun: new Date().toISOString(),
    });
  }

  public renderText(snapshot: ZavorthProductDemoSnapshot = this.buildSnapshot()): string {
    const lines = [
      'Zavorth Demo',
      `Version: ${snapshot.version}`,
      `Generated: ${snapshot.generatedAt}`,
      `Status: ${snapshot.status}`,
      '',
      'Connectors:',
      ...snapshot.connectors.map((c) => `  ${c.id}: ${c.status}`),
      '',
      'Doctor:',
      ...snapshot.doctor.map((d) => `  ${d.connectorId}: ${d.status}`),
      '',
      'Visual Home:',
      `  Browser Demo: ${snapshot.visualHome.browserDemoCommand} (${snapshot.visualHome.browserDemoPath})`,
      `  Local Visual Demo: ${snapshot.visualHome.localVisualDemo ? 'Enabled' : 'Disabled'}`,
      '',
      'Quickstart:',
      ...snapshot.quickstart.map((s) => `  [${s.minute}] ${s.command} - ${s.label}`),
      '',
      'Missing:',
      snapshot.missing.length > 0 ? snapshot.missing.map((m) => `  - ${m}`).join('\n') : '  None',
    ];
    return lines.join('\n');
  }

  public renderDoctor(snapshot: ZavorthProductDemoSnapshot = this.buildSnapshot()): string {
    const lines = [
      'Zavorth Demo Doctor',
      `Version: ${snapshot.version}`,
      `Generated: ${snapshot.generatedAt}`,
      '',
      'Connector Checks:',
      ...snapshot.doctor.map((d) => {
        const passed = d.checks.filter((c) => c.passed).length;
        const total = d.checks.length;
        return `  ${d.connectorId}: ${passed}/${total} checks passed`;
      }),
    ];
    return lines.join('\n');
  }
}