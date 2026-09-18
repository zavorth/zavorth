import { loadZavorthYaml } from './zavorthYaml.js';

export interface AutomationsYamlSection {
  readonly goalLoopDaemonEnabled?: boolean;
  readonly goalLoopDaemonIntervalMs?: number;
  readonly goalLoopDaemonLeaseMs?: number;
  readonly goalLoopDaemonStaleAfterMs?: number;
  readonly goalLoopDaemonMaxItems?: number;
  readonly maintenanceAutomationEnabled?: boolean;
  readonly maintenanceAutomationHour?: number;
  readonly maintenanceAutomationMinute?: number;
  readonly maintenanceAutomationPriorityCooldownMs?: number;
  readonly maintenanceAutomationStateFile?: string;
  readonly maintenanceAutomationReportFile?: string;
  readonly automationDeliveryReportFile?: string;
  readonly automationWebhookOutboxFile?: string;
  readonly dailyReportEnabled?: boolean;
  readonly dailyReportHour?: number;
  readonly dailyReportMinute?: number;
  readonly dailyReportRoles?: string;
  readonly bridgeAutomationEnabled?: boolean;
  readonly bridgeAutomationDelaySeconds?: number;
  readonly bridgeAutomationMaxAttempts?: number;
  readonly cronDrainTimeoutMs?: number;
}

function pickString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function pickNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function pickBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function loadAutomationsYaml(projectRoot?: string): AutomationsYamlSection {
  const section = loadZavorthYaml(projectRoot).automations;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
    goalLoopDaemonEnabled: pickBoolean(section.goalLoopDaemonEnabled),
    goalLoopDaemonIntervalMs: pickNumber(section.goalLoopDaemonIntervalMs),
    goalLoopDaemonLeaseMs: pickNumber(section.goalLoopDaemonLeaseMs),
    goalLoopDaemonStaleAfterMs: pickNumber(section.goalLoopDaemonStaleAfterMs),
    goalLoopDaemonMaxItems: pickNumber(section.goalLoopDaemonMaxItems),
    maintenanceAutomationEnabled: pickBoolean(section.maintenanceAutomationEnabled),
    maintenanceAutomationHour: pickNumber(section.maintenanceAutomationHour),
    maintenanceAutomationMinute: pickNumber(section.maintenanceAutomationMinute),
    maintenanceAutomationPriorityCooldownMs: pickNumber(section.maintenanceAutomationPriorityCooldownMs),
    maintenanceAutomationStateFile: pickString(section.maintenanceAutomationStateFile),
    maintenanceAutomationReportFile: pickString(section.maintenanceAutomationReportFile),
    automationDeliveryReportFile: pickString(section.automationDeliveryReportFile),
    automationWebhookOutboxFile: pickString(section.automationWebhookOutboxFile),
    dailyReportEnabled: pickBoolean(section.dailyReportEnabled),
    dailyReportHour: pickNumber(section.dailyReportHour),
    dailyReportMinute: pickNumber(section.dailyReportMinute),
    dailyReportRoles: pickString(section.dailyReportRoles),
    bridgeAutomationEnabled: pickBoolean(section.bridgeAutomationEnabled),
    bridgeAutomationDelaySeconds: pickNumber(section.bridgeAutomationDelaySeconds),
    bridgeAutomationMaxAttempts: pickNumber(section.bridgeAutomationMaxAttempts),
    cronDrainTimeoutMs: pickNumber(section.cronDrainTimeoutMs),
  };
}
