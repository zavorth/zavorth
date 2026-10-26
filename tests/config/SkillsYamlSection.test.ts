import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import { loadSkillsYaml } from '../../src/shared/config/skillsGate.js';
import { loadCompanionYaml } from '../../src/shared/config/companionGate.js';
import { loadDesktopYaml } from '../../src/shared/config/desktopGate.js';
import { loadGatewayYaml, loadBridgeYaml } from '../../src/shared/config/gatewayGate.js';
import { loadComputerUseYaml } from '../../src/shared/config/computerUseGate.js';
import { loadObservabilityYaml } from '../../src/shared/config/observabilityGate.js';
import { loadAutomationsYaml } from '../../src/shared/config/automationsGate.js';
import { yamlFirst } from '../../src/shared/config/yamlPrecedence.js';

describe('zavorth.yml skills section', () => {
  it('parses governance, publish, learn and curator fields', () => {
    const parsed = ZavorthYamlSchema.parse({
      skills: {
        governanceMode: 'strict',
        operatorMode: true,
        publishDryRun: true,
        learnMinTools: 8,
        learnLoop: false,
        toolExposureIncludeMarketplace: true,
        curator: { enabled: false, llmMaxProposals: 3 },
        curation: { enabled: true, archiveAfterDays: 30 },
      },
    });
    expect(parsed.skills?.governanceMode).toBe('strict');
    expect(parsed.skills?.operatorMode).toBe(true);
    expect(parsed.skills?.learnMinTools).toBe(8);
    expect(parsed.skills?.learnLoop).toBe(false);
    expect(parsed.skills?.curator?.llmMaxProposals).toBe(3);
    expect(parsed.skills?.curation?.archiveAfterDays).toBe(30);
  });

  it('rejects non-positive numbers and non-boolean flags', () => {
    expect(() => ZavorthYamlSchema.parse({ skills: { learnMinTools: 0 } })).toThrow();
    expect(() => ZavorthYamlSchema.parse({ skills: { operatorMode: 'yes' } })).toThrow();
  });
});

describe('yamlFirst precedence', () => {
  it('yaml wins over env, env wins over fallback', () => {
    expect(yamlFirst('yaml', 'env', 'X', 's.k', (raw) => raw, 'fb')).toBe('yaml');
    expect(yamlFirst(null, 'env', 'X', 's.k', (raw) => raw, 'fb')).toBe('env');
    expect(yamlFirst(undefined, undefined, 'X', 's.k', (raw) => raw, 'fb')).toBe('fb');
  });

  it('treats empty string as unset (codebase || convention)', () => {
    expect(yamlFirst(null, '', 'X', 's.k', (raw) => raw || 'dflt', 'dflt')).toBe('dflt');
  });

  it('supports alias chains resolved by the caller', () => {
    const env = { PRIMARY: undefined, ALIAS: 'alias-value' } as Record<string, string | undefined>;
    const raw = env.PRIMARY ?? env.ALIAS;
    expect(yamlFirst(null, raw, 'PRIMARY', 's.k', (r) => r, 'fb')).toBe('alias-value');
  });
});

describe('section loaders pick every documented field (drift guard)', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-loader-fixture-'));
    await fs.promises.writeFile(
      path.join(root, 'zavorth.yml'),
      [
        'memory:',
        '  windowSize: 33',
        'computerUse:',
        '  enabled: true',
        '  profile: "trusted"',
        '  browserIsolation: "sidecar"',
        'observability:',
        '  debug: true',
        '  logLevel: "debug"',
        '  logRetentionDays: 14',
        'skills:',
        '  governanceMode: "strict"',
        '  operatorMode: true',
        '  allowForce: true',
        '  publishRepo: "https://example.com/repo"',
        '  publishDryRun: true',
        '  learnMinTools: 8',
        '  learnLlmCompact: true',
        '  learnLoop: false',
        '  learnNudgeCooldownMs: 60000',
        '  toolExposureIncludeMarketplace: true',
        '  toolExposureProfile: "strict"',
        '  registryUrl: "https://example.com/registry"',
        '  trustedDomains: "example.com"',
        '  trustProfile: "strict"',
        '  profileRoot: "/tmp/profiles"',
        '  catalogUrl: "https://example.com/catalog"',
        '  sourcePaths: "/tmp/src"',
        '  hotPathCache: false',
        '  curator:',
        '    enabled: false',
        '    llmMaxProposals: 3',
        '  curation:',
        '    enabled: true',
        '    archiveAfterDays: 30',
        'automations:',
        '  goalLoopDaemonEnabled: false',
        '  goalLoopDaemonIntervalMs: 30000',
        '  goalLoopDaemonLeaseMs: 60000',
        '  goalLoopDaemonStaleAfterMs: 120000',
        '  goalLoopDaemonMaxItems: 9',
        '  maintenanceAutomationEnabled: false',
        '  maintenanceAutomationHour: 6',
        '  maintenanceAutomationMinute: 15',
        '  maintenanceAutomationPriorityCooldownMs: 60000',
        '  maintenanceAutomationStateFile: "/tmp/maint-state.json"',
        '  maintenanceAutomationReportFile: "/tmp/maint-report.json"',
        '  automationDeliveryReportFile: "/tmp/delivery.jsonl"',
        '  automationWebhookOutboxFile: "/tmp/outbox.jsonl"',
        '  dailyReportEnabled: false',
        '  dailyReportHour: 18',
        '  dailyReportMinute: 45',
        '  dailyReportRoles: "ops,admin"',
        '  bridgeAutomationEnabled: false',
        '  bridgeAutomationDelaySeconds: 5',
        '  bridgeAutomationMaxAttempts: 7',
        '  cronDrainTimeoutMs: 9000',
        'gateway:',
        '  acpxBridgeEnabled: true',
        '  acpxBridgeServerId: "team-acp"',
        '  acpxBridgeStdioCommand: "/usr/bin/acp"',
        '  codexAcpBridgeEnabled: true',
        '  claudeCodeCliBridgeEnabled: true',
        '  aigatewayGatewayEnabled: false',
        '  externalAgentGatewayRegistry: "/tmp/registry.json"',
        '  firecrackerWslBridgeIdleMs: 60000',
        'bridge:',
        '  profileName: "ops"',
        '  windowTitle: "Ops Bridge"',
        '  mode: "cli"',
        '  reuseLiveSession: false',
        '  startNewConversationPerTask: true',
        '  autoCleanBeforeTask: true',
        '  cli: "zavorth-bridge"',
        '  mcpServer: "ops-mcp"',
        '  endpoint: "http://127.0.0.1:9999"',
        '  remoteSidecarEnabled: false',
        '  remoteDoctorRepairCooldownMinutes: 5',
        '  remoteDoctorFlappingWindowMinutes: 10',
        '  remoteDoctorFlappingThreshold: 7',
        'companion:',
        '  mobileLeaseTtlMs: 3600000',
        '  echoEdgeRateLimitWindowMs: 15000',
        '  meshBaseUrl: "https://mesh.local"',
        '  nodeId: "ops-node"',
        '  label: "Ops"',
        '  surface: "ops-surface"',
        '  heartbeatIntervalMs: 5000',
        '  capabilities: "device.info,files.read"',
        '  deviceModel: "OpsBox"',
        '  appVersion: "9.9"',
        '  networkType: "tailnet"',
        '  locationLabel: "HQ"',
        'desktop:',
        '  resourceHistoryMaxEntries: 120',
        '',
      ].join('\n'),
      'utf8',
    );
  });

  afterEach(async () => {
    try {
      await fs.promises.rm(root, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('loads skills, computerUse and observability sections from one fixture', () => {
    const skills = loadSkillsYaml(root);
    expect(skills.governanceMode).toBe('strict');
    expect(skills.operatorMode).toBe(true);
    expect(skills.allowForce).toBe(true);
    expect(skills.publishRepo).toBe('https://example.com/repo');
    expect(skills.publishDryRun).toBe(true);
    expect(skills.learnMinTools).toBe(8);
    expect(skills.learnLlmCompact).toBe(true);
    expect(skills.learnLoop).toBe(false);
    expect(skills.learnNudgeCooldownMs).toBe(60000);
    expect(skills.toolExposureIncludeMarketplace).toBe(true);
    expect(skills.toolExposureProfile).toBe('strict');
    expect(skills.registryUrl).toBe('https://example.com/registry');
    expect(skills.trustedDomains).toBe('example.com');
    expect(skills.trustProfile).toBe('strict');
    expect(skills.profileRoot).toBe('/tmp/profiles');
    expect(skills.catalogUrl).toBe('https://example.com/catalog');
    expect(skills.sourcePaths).toBe('/tmp/src');
    expect(skills.hotPathCache).toBe(false);
    expect(skills.curator?.enabled).toBe(false);
    expect(skills.curator?.llmMaxProposals).toBe(3);
    expect(skills.curation?.enabled).toBe(true);
    expect(skills.curation?.archiveAfterDays).toBe(30);

    const computerUse = loadComputerUseYaml(root);
    expect(computerUse.enabled).toBe(true);
    expect(computerUse.profile).toBe('trusted');
    expect(computerUse.browserIsolation).toBe('sidecar');

    const observability = loadObservabilityYaml(root);
    expect(observability.debug).toBe(true);
    expect(observability.logLevel).toBe('debug');
    expect(observability.logRetentionDays).toBe(14);

    const automations = loadAutomationsYaml(root);
    expect(automations.goalLoopDaemonEnabled).toBe(false);
    expect(automations.goalLoopDaemonIntervalMs).toBe(30000);
    expect(automations.goalLoopDaemonLeaseMs).toBe(60000);
    expect(automations.goalLoopDaemonStaleAfterMs).toBe(120000);
    expect(automations.goalLoopDaemonMaxItems).toBe(9);
    expect(automations.maintenanceAutomationEnabled).toBe(false);
    expect(automations.maintenanceAutomationHour).toBe(6);
    expect(automations.maintenanceAutomationMinute).toBe(15);
    expect(automations.maintenanceAutomationPriorityCooldownMs).toBe(60000);
    expect(automations.maintenanceAutomationStateFile).toBe('/tmp/maint-state.json');
    expect(automations.maintenanceAutomationReportFile).toBe('/tmp/maint-report.json');
    expect(automations.automationDeliveryReportFile).toBe('/tmp/delivery.jsonl');
    expect(automations.automationWebhookOutboxFile).toBe('/tmp/outbox.jsonl');
    expect(automations.dailyReportEnabled).toBe(false);
    expect(automations.dailyReportHour).toBe(18);
    expect(automations.dailyReportMinute).toBe(45);
    expect(automations.dailyReportRoles).toBe('ops,admin');
    expect(automations.bridgeAutomationEnabled).toBe(false);
    expect(automations.bridgeAutomationDelaySeconds).toBe(5);
    expect(automations.bridgeAutomationMaxAttempts).toBe(7);
    expect(automations.cronDrainTimeoutMs).toBe(9000);

    const gateway = loadGatewayYaml(root);
    expect(gateway.acpxBridgeEnabled).toBe(true);
    expect(gateway.acpxBridgeServerId).toBe('team-acp');
    expect(gateway.acpxBridgeStdioCommand).toBe('/usr/bin/acp');
    expect(gateway.codexAcpBridgeEnabled).toBe(true);
    expect(gateway.claudeCodeCliBridgeEnabled).toBe(true);
    expect(gateway.aigatewayGatewayEnabled).toBe(false);
    expect(gateway.externalAgentGatewayRegistry).toBe('/tmp/registry.json');
    expect(gateway.firecrackerWslBridgeIdleMs).toBe(60000);

    const bridge = loadBridgeYaml(root);
    expect(bridge.profileName).toBe('ops');
    expect(bridge.mode).toBe('cli');
    expect(bridge.reuseLiveSession).toBe(false);
    expect(bridge.startNewConversationPerTask).toBe(true);
    expect(bridge.autoCleanBeforeTask).toBe(true);
    expect(bridge.cli).toBe('zavorth-bridge');
    expect(bridge.mcpServer).toBe('ops-mcp');
    expect(bridge.endpoint).toBe('http://127.0.0.1:9999');
    expect(bridge.remoteSidecarEnabled).toBe(false);
    expect(bridge.remoteDoctorRepairCooldownMinutes).toBe(5);
    expect(bridge.remoteDoctorFlappingWindowMinutes).toBe(10);
    expect(bridge.remoteDoctorFlappingThreshold).toBe(7);
    expect(bridge.windowTitle).toBe('Ops Bridge');

    const companion = loadCompanionYaml(root);
    expect(companion.mobileLeaseTtlMs).toBe(3600000);
    expect(companion.echoEdgeRateLimitWindowMs).toBe(15000);
    expect(companion.meshBaseUrl).toBe('https://mesh.local');
    expect(companion.nodeId).toBe('ops-node');
    expect(companion.label).toBe('Ops');
    expect(companion.surface).toBe('ops-surface');
    expect(companion.heartbeatIntervalMs).toBe(5000);
    expect(companion.capabilities).toBe('device.info,files.read');
    expect(companion.deviceModel).toBe('OpsBox');
    expect(companion.appVersion).toBe('9.9');
    expect(companion.networkType).toBe('tailnet');
    expect(companion.locationLabel).toBe('HQ');

    const desktop = loadDesktopYaml(root);
    expect(desktop.resourceHistoryMaxEntries).toBe(120);
  });
});
