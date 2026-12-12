import path from 'path';
import { parseEnvInt } from '../envParsers.js';

import {
  APPDATA_FALLBACK,
  LOCALAPPDATA_FALLBACK,
  USERPROFILE_FALLBACK,
  deriveExternalExecutorAgentId,
  parseList,
} from '../configHelpers.js';

import { ZavorthHomePathService } from '../../../application/services/ZavorthHomePathService.js';
import { loadSkillsYaml } from '../skillsGate.js';
import { loadBridgeYaml, loadGatewayYaml } from '../gatewayGate.js';
import { loadDesktopYaml } from '../desktopGate.js';
import { loadAutomationsYaml } from '../automationsGate.js';
import { loadVoiceYaml } from '../voiceGate.js';
import { yamlFirst } from '../yamlPrecedence.js';
import { loadZavorthYaml } from '../zavorthYaml.js';
import { logger } from '../../../logger.js';

let memoryWindowSizeDeprecationWarned = false;

function resolveMemoryWindowSize(projectRoot: string): number {
  try {
    const yamlValue = loadZavorthYaml(projectRoot).memory?.windowSize;
    if (typeof yamlValue === 'number' && Number.isFinite(yamlValue) && yamlValue > 0) {
      return Math.floor(yamlValue);
    }
  } catch (err: unknown) {
    logger.warn('[config] Failed to read memory.windowSize from zavorth.yml:', err);
  }
  if (process.env.MEMORY_WINDOW_SIZE !== undefined && !memoryWindowSizeDeprecationWarned) {
    memoryWindowSizeDeprecationWarned = true;
    logger.warn('[config] Deprecated env var: MEMORY_WINDOW_SIZE; set memory.windowSize in zavorth.yml instead.');
  }
  return parseEnvInt(process.env.MEMORY_WINDOW_SIZE, 20);
}

let bridgeMobileLeaseTtlDeprecationWarned = false;

function resolveBridgeMobileLeaseTtlMs(projectRoot: string): number {
  try {
    const yamlValue = loadZavorthYaml(projectRoot).companion?.mobileLeaseTtlMs;
    if (typeof yamlValue === 'number' && Number.isFinite(yamlValue) && yamlValue > 0) {
      return Math.floor(yamlValue);
    }
  } catch (err: unknown) {
    logger.warn('[config] Failed to read companion.mobileLeaseTtlMs from zavorth.yml:', err);
  }
  if (
    process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS !== undefined &&
    !bridgeMobileLeaseTtlDeprecationWarned
  ) {
    bridgeMobileLeaseTtlDeprecationWarned = true;
    logger.warn('[config] Deprecated env var: ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS; set companion.mobileLeaseTtlMs in zavorth.yml instead.');
  }
  return parseEnvInt(process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS, 2 * 60 * 60 * 1000);
}

const rotationWarned = new Set<string>();

function resolveRuntimeLogRotation(
  projectRoot: string,
  key: 'runtimeLogRotationMaxBytes' | 'runtimeLogRotationMaxFiles',
  envVar: string,
  fallback: number,
): number {
  try {
    const section = loadZavorthYaml(projectRoot).observability;
    const yamlValue = section?.[key];
    if (typeof yamlValue === 'number' && Number.isFinite(yamlValue) && yamlValue > 0) {
      return Math.floor(yamlValue);
    }
  } catch (err: unknown) {
    logger.warn('[config] Failed to read observability rotation from zavorth.yml:', err);
  }
  if (process.env[envVar] !== undefined && !rotationWarned.has(envVar)) {
    rotationWarned.add(envVar);
    logger.warn(`[config] Deprecated env var: ${envVar}; set observability.${key} in zavorth.yml instead.`);
  }
  return parseEnvInt(process.env[envVar], fallback);
}

export function buildRuntimePathConfig(projectRoot: string, publicTunnelStateFileFallback: string) {
  const skillsYaml = loadSkillsYaml(projectRoot);
  const bridgeYaml = loadBridgeYaml(projectRoot);
  const automationsYaml = loadAutomationsYaml(projectRoot);
  const homePaths = new ZavorthHomePathService({ projectRoot, env: process.env }).resolvePaths();
  const dataPath = (...segments: string[]) => path.join(homePaths.dataDir, ...segments);
  const runtimePath = (...segments: string[]) => path.join(homePaths.runtimeDir, ...segments);
  return {
    // Memory
    memoryWindowSize: resolveMemoryWindowSize(projectRoot),

    // Tokens
    maxTokens: parseEnvInt(process.env.MAX_TOKENS, 2000),

    // Video processing
    videoChunkConcurrency: parseEnvInt(process.env.VIDEO_CHUNK_CONCURRENCY, 2),
    videoContextRetentionDays: parseEnvInt(process.env.VIDEO_CONTEXT_RETENTION_DAYS, 30),
    videoContextMaxFiles: parseEnvInt(process.env.VIDEO_CONTEXT_MAX_FILES, 120),
    tempFileRetentionHours: parseEnvInt(process.env.TEMP_FILE_RETENTION_HOURS, 2),

    // Paths
    workspaceRoot: process.env.WORKSPACE_ROOT || projectRoot,
    defaultWorkspace: process.env.DEFAULT_WORKSPACE || projectRoot,
    zavorthHomeRoot: homePaths.homeRoot,
    dataDir: homePaths.dataDir,
    tmpDir: homePaths.tmpDir,
    runtimeDir: homePaths.runtimeDir,
    receiptsDir: homePaths.receiptsDir,
    credentialsDir: homePaths.credentialsDir,
    skillsDir: path.join(homePaths.homeRoot, '.agents', 'skills'),
    sttProvidersDir: yamlFirst(
      loadVoiceYaml().sttProvidersDir ?? null,
      process.env.ZAVORTH_STT_PROVIDERS_DIR,
      'ZAVORTH_STT_PROVIDERS_DIR',
      'voice.sttProvidersDir',
      (raw) => raw || path.join(homePaths.homeRoot, '.agents', 'stt-providers'),
      path.join(homePaths.homeRoot, '.agents', 'stt-providers'),
    ),
    ttsProvidersDir: yamlFirst(
      loadVoiceYaml().ttsProvidersDir ?? null,
      process.env.ZAVORTH_TTS_PROVIDERS_DIR,
      'ZAVORTH_TTS_PROVIDERS_DIR',
      'voice.ttsProvidersDir',
      (raw) => raw || path.join(homePaths.homeRoot, '.agents', 'tts-providers'),
      path.join(homePaths.homeRoot, '.agents', 'tts-providers'),
    ),
    skillsGovernanceMode: yamlFirst(skillsYaml.governanceMode ?? null, process.env.ZAVORTH_SKILLS_GOVERNANCE_MODE, 'ZAVORTH_SKILLS_GOVERNANCE_MODE', 'skills.governanceMode', (raw) => raw || 'casual', 'casual'),
    skillsCurationEnabled: yamlFirst(skillsYaml.curation?.enabled ?? null, process.env.ZAVORTH_SKILLS_CURATION_ENABLED, 'ZAVORTH_SKILLS_CURATION_ENABLED', 'skills.curation.enabled', (raw) => (raw || 'true').toLowerCase() !== 'false', true),
    skillsCurationArchiveAfterDays: yamlFirst(skillsYaml.curation?.archiveAfterDays ?? null, process.env.ZAVORTH_SKILLS_CURATION_ARCHIVE_AFTER_DAYS, 'ZAVORTH_SKILLS_CURATION_ARCHIVE_AFTER_DAYS', 'skills.curation.archiveAfterDays', (raw) => parseEnvInt(raw, 14), 14),
    skillsCurationBackup: yamlFirst(skillsYaml.curation?.backup ?? null, process.env.ZAVORTH_SKILLS_CURATION_BACKUP, 'ZAVORTH_SKILLS_CURATION_BACKUP', 'skills.curation.backup', (raw) => (raw || 'true').toLowerCase() !== 'false', true),
    skillsCuratorStateFile: yamlFirst(
      skillsYaml.curator?.stateFile ?? null,
      process.env.ZAVORTH_SKILLS_CURATOR_STATE_FILE,
      'ZAVORTH_SKILLS_CURATOR_STATE_FILE',
      'skills.curator.stateFile',
      (raw) => raw || runtimePath('skills-curator-state.json'),
      runtimePath('skills-curator-state.json'),
    ),
    skillsCuratorReportsDir: yamlFirst(
      skillsYaml.curator?.reportsDir ?? null,
      process.env.ZAVORTH_SKILLS_CURATOR_REPORTS_DIR,
      'ZAVORTH_SKILLS_CURATOR_REPORTS_DIR',
      'skills.curator.reportsDir',
      (raw) => raw || dataPath('skills', 'curator', 'reports'),
      dataPath('skills', 'curator', 'reports'),
    ),
    skillsCuratorIntervalHours: yamlFirst(skillsYaml.curator?.intervalHours ?? null, process.env.ZAVORTH_SKILLS_CURATOR_INTERVAL_HOURS, 'ZAVORTH_SKILLS_CURATOR_INTERVAL_HOURS', 'skills.curator.intervalHours', (raw) => parseFloat(raw || `${24 * 7}`), 24 * 7),
    skillsCuratorMinIdleHours: yamlFirst(skillsYaml.curator?.minIdleHours ?? null, process.env.ZAVORTH_SKILLS_CURATOR_MIN_IDLE_HOURS, 'ZAVORTH_SKILLS_CURATOR_MIN_IDLE_HOURS', 'skills.curator.minIdleHours', (raw) => parseFloat(raw || '2'), 2),
    skillsCuratorStaleAfterDays: yamlFirst(skillsYaml.curator?.staleAfterDays ?? null, process.env.ZAVORTH_SKILLS_CURATOR_STALE_AFTER_DAYS, 'ZAVORTH_SKILLS_CURATOR_STALE_AFTER_DAYS', 'skills.curator.staleAfterDays', (raw) => parseEnvInt(raw, 7), 7),
    skillsCuratorArchiveAfterDays: yamlFirst(
      skillsYaml.curator?.archiveAfterDays ?? null,
      process.env.ZAVORTH_SKILLS_CURATOR_ARCHIVE_AFTER_DAYS || process.env.ZAVORTH_SKILLS_CURATION_ARCHIVE_AFTER_DAYS,
      'ZAVORTH_SKILLS_CURATOR_ARCHIVE_AFTER_DAYS',
      'skills.curator.archiveAfterDays',
      (raw) => parseEnvInt(raw, 14),
      14,
    ),
    skillsCuratorLlmReviewEnabled: yamlFirst(
      skillsYaml.curator?.llmReviewEnabled ?? null,
      process.env.ZAVORTH_SKILLS_CURATOR_LLM_REVIEW_ENABLED,
      'ZAVORTH_SKILLS_CURATOR_LLM_REVIEW_ENABLED',
      'skills.curator.llmReviewEnabled',
      (raw) => (raw || 'false').toLowerCase() === 'true',
      false,
    ),
    skillsCuratorLlmProvider: yamlFirst(skillsYaml.curator?.llmProvider ?? null, process.env.ZAVORTH_SKILLS_CURATOR_LLM_PROVIDER, 'ZAVORTH_SKILLS_CURATOR_LLM_PROVIDER', 'skills.curator.llmProvider', (raw) => raw || '', ''),
    skillsCuratorLlmModel: yamlFirst(skillsYaml.curator?.llmModel ?? null, process.env.ZAVORTH_SKILLS_CURATOR_LLM_MODEL, 'ZAVORTH_SKILLS_CURATOR_LLM_MODEL', 'skills.curator.llmModel', (raw) => raw || '', ''),
    skillsCuratorLlmMaxProposals: yamlFirst(skillsYaml.curator?.llmMaxProposals ?? null, process.env.ZAVORTH_SKILLS_CURATOR_LLM_MAX_PROPOSALS, 'ZAVORTH_SKILLS_CURATOR_LLM_MAX_PROPOSALS', 'skills.curator.llmMaxProposals', (raw) => parseEnvInt(raw, 12), 12),
    dbPath: homePaths.dbPath,
    codexCliPath: process.env.CODEX_CLI_PATH || path.join(USERPROFILE_FALLBACK, '.codex', '.sandbox-bin', 'codex.exe'),
    codexSandbox: process.env.CODEX_SANDBOX || 'workspace-write',
    codexTimeoutSeconds: parseEnvInt(process.env.CODEX_TIMEOUT_SECONDS, 180),
    codexRemoteSessionTimeoutSeconds: parseEnvInt(process.env.CODEX_REMOTE_SESSION_TIMEOUT_SECONDS, 1800),
    codexRemoteSessionHeartbeatMs: parseEnvInt(process.env.CODEX_REMOTE_SESSION_HEARTBEAT_MS, 5000),
    codexRemoteSessionStaleMs: parseEnvInt(process.env.CODEX_REMOTE_SESSION_STALE_MS, 15000),
    externalExecutorCliPath:
      process.env.EXTERNAL_EXECUTOR_CLI_PATH ||
      (process.platform === 'win32'
        ? path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'wsl.exe')
        : 'external-executor'),
    externalExecutorTransport: process.env.EXTERNAL_EXECUTOR_TRANSPORT || (process.platform === 'win32' ? 'wsl' : 'direct'),
    externalExecutorCommand: process.env.EXTERNAL_EXECUTOR_COMMAND || 'external-executor',
    externalExecutorAgentId: process.env.EXTERNAL_EXECUTOR_AGENT_ID || deriveExternalExecutorAgentId(process.env.DEFAULT_WORKSPACE || projectRoot),
    externalExecutorThinking: process.env.EXTERNAL_EXECUTOR_THINKING || 'low',
    externalExecutorWslDistro: process.env.EXTERNAL_EXECUTOR_WSL_DISTRO || '',
    externalExecutorWslUser: process.env.EXTERNAL_EXECUTOR_WSL_USER || '',
    externalExecutorTimeoutSeconds: parseEnvInt(process.env.EXTERNAL_EXECUTOR_TIMEOUT_SECONDS, 240),
    zavorthBridgeCliPath: yamlFirst(bridgeYaml.cliPath ?? null, process.env.ZAVORTH_BRIDGE_CLI_PATH, 'ZAVORTH_BRIDGE_CLI_PATH', 'bridge.cliPath', (raw) => raw || path.join(LOCALAPPDATA_FALLBACK, 'Programs', 'ZavorthBridge', 'bin', 'zavorthBridge.cmd'), path.join(LOCALAPPDATA_FALLBACK, 'Programs', 'ZavorthBridge', 'bin', 'zavorthBridge.cmd')),
    zavorthBridgeMode: yamlFirst(bridgeYaml.mode ?? null, process.env.ZAVORTH_BRIDGE_MODE, 'ZAVORTH_BRIDGE_MODE', 'bridge.mode', (raw) => raw || 'agent', 'agent'),
    zavorthBridgeProfileName: yamlFirst(bridgeYaml.profileName ?? null, process.env.ZAVORTH_BRIDGE_PROFILE_NAME, 'ZAVORTH_BRIDGE_PROFILE_NAME', 'bridge.profileName', (raw) => raw || 'zavorth-model-test', 'zavorth-model-test'),
    zavorthBridgeReuseLiveSession: yamlFirst(bridgeYaml.reuseLiveSession ?? null, process.env.ZAVORTH_BRIDGE_REUSE_LIVE_SESSION, 'ZAVORTH_BRIDGE_REUSE_LIVE_SESSION', 'bridge.reuseLiveSession', (raw) => (raw || 'true').toLowerCase() !== 'false', true),
    zavorthBridgeStartNewConversationPerTask: yamlFirst(bridgeYaml.startNewConversationPerTask ?? null, process.env.ZAVORTH_BRIDGE_START_NEW_CONVERSATION_PER_TASK, 'ZAVORTH_BRIDGE_START_NEW_CONVERSATION_PER_TASK', 'bridge.startNewConversationPerTask', (raw) => (raw || 'false').toLowerCase() === 'true', false),
    zavorthBridgeAutoCleanBeforeTask: yamlFirst(bridgeYaml.autoCleanBeforeTask ?? null, process.env.ZAVORTH_BRIDGE_AUTO_CLEAN_BEFORE_TASK, 'ZAVORTH_BRIDGE_AUTO_CLEAN_BEFORE_TASK', 'bridge.autoCleanBeforeTask', (raw) => (raw || 'false').toLowerCase() === 'true', false),
    zavorthBridgePreferredModelDefault: process.env.ZAVORTH_BRIDGE_PREFERRED_MODEL || '',
    zavorthBridgeDir: dataPath('agent-bridge', 'zavorth-bridge'),
    zavorthBridgePromptDir: dataPath('agent-bridge', 'zavorth-bridge', 'handoffs'),
    zavorthBridgePendingDir: dataPath('agent-bridge', 'zavorth-bridge', 'pending'),
    zavorthBridgeResponseDir: dataPath('agent-bridge', 'zavorth-bridge', 'responses'),
    zavorthBridgeControlRequestDir: dataPath('agent-bridge', 'zavorth-bridge', 'control', 'requests'),
    zavorthBridgeControlResultDir: dataPath('agent-bridge', 'zavorth-bridge', 'control', 'results'),
    zavorthBridgeRuntimeDir: dataPath('agent-bridge', 'zavorth-bridge', 'runtime'),
    zavorthBridgePreferencesFile: dataPath('agent-bridge', 'zavorth-bridge', 'runtime', 'preferences.json'),
    zavorthBridgeBrainDir:
      process.env.ZAVORTH_BRIDGE_BRAIN_DIR ||
      path.join(USERPROFILE_FALLBACK, '.gemini', 'zavorthBridge', 'brain'),
    zavorthBridgeLogsDir:
      process.env.ZAVORTH_BRIDGE_LOGS_DIR ||
      path.join(APPDATA_FALLBACK, 'ZavorthBridge', 'logs'),
    zavorthBridgeAutomationEnabled: yamlFirst(automationsYaml.bridgeAutomationEnabled ?? null, process.env.ZAVORTH_BRIDGE_AUTOMATION_ENABLED, 'ZAVORTH_BRIDGE_AUTOMATION_ENABLED', 'automations.bridgeAutomationEnabled', (raw) => (raw || 'true').toLowerCase() !== 'false', true),
    zavorthBridgeAutomationDelaySeconds: yamlFirst(automationsYaml.bridgeAutomationDelaySeconds ?? null, process.env.ZAVORTH_BRIDGE_AUTOMATION_DELAY_SECONDS, 'ZAVORTH_BRIDGE_AUTOMATION_DELAY_SECONDS', 'automations.bridgeAutomationDelaySeconds', (raw) => parseEnvInt(raw, 18), 18),
    zavorthBridgeAutomationMaxAttempts: yamlFirst(automationsYaml.bridgeAutomationMaxAttempts ?? null, process.env.ZAVORTH_BRIDGE_AUTOMATION_MAX_ATTEMPTS, 'ZAVORTH_BRIDGE_AUTOMATION_MAX_ATTEMPTS', 'automations.bridgeAutomationMaxAttempts', (raw) => parseEnvInt(raw, 2), 2),
    zavorthBridgeWindowTitle: yamlFirst(loadBridgeYaml().windowTitle ?? null, process.env.ZAVORTH_BRIDGE_WINDOW_TITLE, 'ZAVORTH_BRIDGE_WINDOW_TITLE', 'bridge.windowTitle', (raw) => raw || 'ZavorthBridge', 'ZavorthBridge'),
    zavorthBridgeWindowStrategy: yamlFirst(loadBridgeYaml().windowStrategy ?? null, process.env.ZAVORTH_BRIDGE_WINDOW_STRATEGY, 'ZAVORTH_BRIDGE_WINDOW_STRATEGY', 'bridge.windowStrategy', (raw) => raw || 'reuse-window', 'reuse-window'),
    zavorthBridgeUiScriptPath: path.resolve(projectRoot, 'scripts', 'zavorth-bridge-window-automation-v2.ps1'),
    zavorthBridgeStartScriptPath: path.resolve(projectRoot, 'scripts', 'start-zavorth-bridge-debug.mjs'),
    zavorthBridgeAutoHotkeyPath:
      process.env.ZAVORTH_BRIDGE_AUTOHOTKEY_PATH ||
      path.join(LOCALAPPDATA_FALLBACK, 'Programs', 'AutoHotkey', 'v2', 'AutoHotkey64.exe'),
    zavorthBridgeAutoHotkeyScriptPath: path.resolve(projectRoot, 'scripts', 'zavorth-bridge-model-switch.ahk'),
    zavorthBridgeControlScriptPath: path.resolve(projectRoot, 'scripts', 'zavorth-bridge-control.ps1'),
    zavorthBridgeCaptureScriptPath: path.resolve(projectRoot, 'scripts', 'zavorth-bridge-window-capture.ps1'),
    zavorthBridgeAllowedModelsPath: path.resolve(projectRoot, 'config', 'zavorth-bridge-allowed-models.json'),
    zavorthBridgeControlLogsDir: path.resolve(projectRoot, 'data', 'zavorth-bridge-control', 'logs'),
    zavorthBridgePromptTimeoutSeconds: parseEnvInt(process.env.ZAVORTH_BRIDGE_PROMPT_TIMEOUT_SECONDS, 150),
    zavorthBridgeWorkspaceBootstrapTimeoutSeconds: parseEnvInt(process.env.ZAVORTH_BRIDGE_WORKSPACE_BOOTSTRAP_TIMEOUT_SECONDS, 20),
    zavorthBridgePromptCaptureDir: path.resolve(projectRoot, 'data', 'zavorth-bridge-prompt', 'captures'),
    zavorthBridgeStateDbPath:
      process.env.ZAVORTH_BRIDGE_STATE_DB_PATH ||
      path.join(APPDATA_FALLBACK, 'ZavorthBridge', 'User', 'globalStorage', 'state.vscdb'),
    zavorthBridgeControlRuntimeDir: path.resolve(projectRoot, 'data', 'zavorth-bridge-control', 'runtime'),
    mailboxBridgeDir:
      process.env.ZAVORTH_MAILBOX_DIR || dataPath('agent-bridge', 'mailbox'),
    mailboxInboxDir:
      process.env.ZAVORTH_MAILBOX_INBOX_DIR ||
      path.join(process.env.ZAVORTH_MAILBOX_DIR || dataPath('agent-bridge', 'mailbox'), 'inbox'),
    mailboxProcessedDir:
      process.env.ZAVORTH_MAILBOX_PROCESSED_DIR ||
      path.join(process.env.ZAVORTH_MAILBOX_DIR || dataPath('agent-bridge', 'mailbox'), 'processed'),
    mailboxRejectedDir:
      process.env.ZAVORTH_MAILBOX_REJECTED_DIR ||
      path.join(process.env.ZAVORTH_MAILBOX_DIR || dataPath('agent-bridge', 'mailbox'), 'rejected'),
    mailboxRuntimeDir:
      process.env.ZAVORTH_MAILBOX_RUNTIME_DIR ||
      path.join(process.env.ZAVORTH_MAILBOX_DIR || dataPath('agent-bridge', 'mailbox'), 'runtime'),
    mailboxSeenDir:
      process.env.ZAVORTH_MAILBOX_SEEN_DIR ||
      path.join(
        process.env.ZAVORTH_MAILBOX_RUNTIME_DIR ||
          path.join(process.env.ZAVORTH_MAILBOX_DIR || dataPath('agent-bridge', 'mailbox'), 'runtime'),
        'seen',
      ),
    mailboxStatusFile:
      process.env.ZAVORTH_MAILBOX_STATUS_FILE ||
      path.join(
        process.env.ZAVORTH_MAILBOX_RUNTIME_DIR ||
          path.join(process.env.ZAVORTH_MAILBOX_DIR || dataPath('agent-bridge', 'mailbox'), 'runtime'),
        'last-status.txt',
      ),
    mailboxLegacyPath:
      process.env.ZAVORTH_MAILBOX_PATH ||
      dataPath('agent-bridge', 'mailbox', 'legacy', 'caixa_zavorthBridge.txt'),
    remoteModeScriptPath: path.resolve(projectRoot, 'scripts', 'remote-mode.ps1'),
    remoteModeStateFile: runtimePath('remote-mode-state.json'),
    operatorModeStateFile: runtimePath('operator-mode-state.json'),
    dailyReportStateFile: runtimePath('daily-report-state.json'),
    operationalModeStateFile: runtimePath('operational-mode-state.json'),
    runtimeDiagnosticsFile: runtimePath('runtime-diagnostics.json'),
    integrationHubStateFile:
      process.env.ZAVORTH_INTEGRATION_HUB_STATE_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'integration-hub-state.json'),
    integrationHubSecretsFile:
      process.env.ZAVORTH_INTEGRATION_HUB_SECRETS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'integration-hub-secrets.json'),
    integrationHubDoctorReportFile:
      process.env.ZAVORTH_INTEGRATION_HUB_DOCTOR_REPORT_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'integration-hub-doctor-last.json'),
    integrationHubProbeStateFile:
      process.env.ZAVORTH_INTEGRATION_HUB_PROBE_STATE_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'integration-hub-probes.json'),
    integrationHubProbeTimeoutMs: parseEnvInt(
      process.env.ZAVORTH_INTEGRATION_HUB_PROBE_TIMEOUT_MS,
      6000,
    ),
    securityAuditStatusFile:
      process.env.ZAVORTH_SECURITY_AUDIT_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'security-audit-last.json'),
    securityAuditTrailDir:
      process.env.ZAVORTH_SECURITY_AUDIT_TRAIL_DIR ||
      path.resolve(projectRoot, 'data', 'runtime', 'security-audit-trail'),
    securityPreflightStatusFile:
      process.env.ZAVORTH_SECURITY_PREFLIGHT_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'security-preflight-last.json'),
    telemetryEventsFile:
      process.env.ZAVORTH_TELEMETRY_EVENTS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'telemetry-events.jsonl'),
    evalHistoryFile:
      process.env.ZAVORTH_EVAL_HISTORY_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'eval-history.json'),
    lastPublishStatusFile:
      process.env.ZAVORTH_LAST_PUBLISH_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'last-publish.json'),
    publishHistoryFile:
      process.env.ZAVORTH_PUBLISH_HISTORY_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'publish-history.json'),
    publishArchiveDir:
      process.env.ZAVORTH_PUBLISH_ARCHIVE_DIR ||
      path.resolve(projectRoot, 'data', 'publish-archives'),
    maintenanceStatusFile:
      process.env.ZAVORTH_MAINTENANCE_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'maintenance-last.json'),
    maintenanceAutomationStateFile: yamlFirst(
      automationsYaml.maintenanceAutomationStateFile ?? null,
      process.env.ZAVORTH_MAINTENANCE_AUTOMATION_STATE_FILE,
      'ZAVORTH_MAINTENANCE_AUTOMATION_STATE_FILE',
      'automations.maintenanceAutomationStateFile',
      (raw) => raw || path.resolve(projectRoot, 'data', 'runtime', 'maintenance-automation-state.json'),
      path.resolve(projectRoot, 'data', 'runtime', 'maintenance-automation-state.json'),
    ),
    maintenanceAutomationReportFile: yamlFirst(
      automationsYaml.maintenanceAutomationReportFile ?? null,
      process.env.ZAVORTH_MAINTENANCE_AUTOMATION_REPORT_FILE,
      'ZAVORTH_MAINTENANCE_AUTOMATION_REPORT_FILE',
      'automations.maintenanceAutomationReportFile',
      (raw) => raw || path.resolve(projectRoot, 'data', 'runtime', 'maintenance-recurring-last.json'),
      path.resolve(projectRoot, 'data', 'runtime', 'maintenance-recurring-last.json'),
    ),
    automationDeliveryReportFile: yamlFirst(
      automationsYaml.automationDeliveryReportFile ?? null,
      process.env.ZAVORTH_AUTOMATION_DELIVERY_REPORT_FILE,
      'ZAVORTH_AUTOMATION_DELIVERY_REPORT_FILE',
      'automations.automationDeliveryReportFile',
      (raw) => raw || path.resolve(projectRoot, 'data', 'runtime', 'automation-deliveries.jsonl'),
      path.resolve(projectRoot, 'data', 'runtime', 'automation-deliveries.jsonl'),
    ),
    automationWebhookOutboxFile: yamlFirst(
      automationsYaml.automationWebhookOutboxFile ?? null,
      process.env.ZAVORTH_AUTOMATION_WEBHOOK_OUTBOX_FILE,
      'ZAVORTH_AUTOMATION_WEBHOOK_OUTBOX_FILE',
      'automations.automationWebhookOutboxFile',
      (raw) => raw || path.resolve(projectRoot, 'data', 'runtime', 'automation-webhook-outbox.jsonl'),
      path.resolve(projectRoot, 'data', 'runtime', 'automation-webhook-outbox.jsonl'),
    ),
    nodeMeshSmokeReportFile:
      process.env.ZAVORTH_NODE_MESH_SMOKE_REPORT_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'node-mesh-smoke-last.json'),
    nodeMeshSmokeMaxAgeMs: parseEnvInt(
      process.env.ZAVORTH_NODE_MESH_SMOKE_MAX_AGE_MS,
      43200000,
    ),
    systemOverlordSmokeReportFile:
      process.env.ZAVORTH_SYSTEM_OVERLORD_SMOKE_REPORT_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'system-overlord-smoke-last.json'),
    systemOverlordSmokeMaxAgeMs: parseEnvInt(
      process.env.ZAVORTH_SYSTEM_OVERLORD_SMOKE_MAX_AGE_MS,
      43200000,
    ),
    channelProviderDoctorReportFile:
      process.env.ZAVORTH_CHANNEL_PROVIDER_DOCTOR_REPORT_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'channel-provider-doctor-last.json'),
    channelProviderDoctorMaxAgeMs: parseEnvInt(
      process.env.ZAVORTH_CHANNEL_PROVIDER_DOCTOR_MAX_AGE_MS,
      43200000,
    ),
    remoteTransportDoctorReportFile:
      process.env.ZAVORTH_REMOTE_TRANSPORT_DOCTOR_REPORT_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'remote-transport-doctor-last.json'),
    remoteTransportDoctorMaxAgeMs: parseEnvInt(
      process.env.ZAVORTH_REMOTE_TRANSPORT_DOCTOR_MAX_AGE_MS,
      43200000,
    ),
    supervisedReloadReportFile:
      process.env.ZAVORTH_SUPERVISED_RELOAD_REPORT_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'supervised-reload-last.json'),
    supervisedReloadNotificationFile:
      process.env.ZAVORTH_SUPERVISED_RELOAD_NOTIFICATION_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'supervised-reload-pending-notification.json'),
    autoRepairReportFile:
      process.env.ZAVORTH_AUTOREPAIR_REPORT_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'autorepair-last.json'),
    zavorthBridgeRemoteDoctorReportFile:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_REMOTE_DOCTOR_REPORT_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-bridge-remote-doctor-last.json'),
    zavorthBridgeRemoteDoctorHistoryFile:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_REMOTE_DOCTOR_HISTORY_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-bridge-remote-doctor-history.json'),
    zavorthBridgeRemoteDoctorRepairCooldownMinutes: yamlFirst(bridgeYaml.remoteDoctorRepairCooldownMinutes ?? null, process.env.ZAVORTH_ZAVORTH_BRIDGE_REMOTE_DOCTOR_REPAIR_COOLDOWN_MINUTES, 'ZAVORTH_ZAVORTH_BRIDGE_REMOTE_DOCTOR_REPAIR_COOLDOWN_MINUTES', 'bridge.remoteDoctorRepairCooldownMinutes', (raw) => parseEnvInt(raw, 10), 10),
    zavorthBridgeRemoteDoctorFlappingWindowMinutes: yamlFirst(bridgeYaml.remoteDoctorFlappingWindowMinutes ?? null, process.env.ZAVORTH_ZAVORTH_BRIDGE_REMOTE_DOCTOR_FLAPPING_WINDOW_MINUTES, 'ZAVORTH_ZAVORTH_BRIDGE_REMOTE_DOCTOR_FLAPPING_WINDOW_MINUTES', 'bridge.remoteDoctorFlappingWindowMinutes', (raw) => parseEnvInt(raw, 20), 20),
    zavorthBridgeRemoteDoctorFlappingThreshold: yamlFirst(bridgeYaml.remoteDoctorFlappingThreshold ?? null, process.env.ZAVORTH_ZAVORTH_BRIDGE_REMOTE_DOCTOR_FLAPPING_THRESHOLD, 'ZAVORTH_ZAVORTH_BRIDGE_REMOTE_DOCTOR_FLAPPING_THRESHOLD', 'bridge.remoteDoctorFlappingThreshold', (raw) => parseEnvInt(raw, 3), 3),
    zavorthBridgeMobileLeaseTtlMs: resolveBridgeMobileLeaseTtlMs(projectRoot),
    zavorthBridgeMobileLeaseFile:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-bridge-mobile-lease.json'),
    zavorthBridgeMobileLeaseHistoryFile:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_HISTORY_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-bridge-mobile-lease-history.jsonl'),
    zavorthBridgePublicTunnelEnabled:
      (process.env.ZAVORTH_ZAVORTH_BRIDGE_PUBLIC_TUNNEL_ENABLED || 'true').toLowerCase() !== 'false',
    zavorthBridgePublicTunnelCliPath:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_PUBLIC_TUNNEL_CLI_PATH || 'cloudflared',
    zavorthBridgePublicTunnelReadyTimeoutMs: parseEnvInt(
      process.env.ZAVORTH_ZAVORTH_BRIDGE_PUBLIC_TUNNEL_READY_TIMEOUT_MS,
      15000,
    ),
    zavorthBridgePublicTunnelStateFile:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_PUBLIC_TUNNEL_STATE_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-bridge-public-tunnel.json'),
    zavorthBridgePublicTunnelLogFile:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_PUBLIC_TUNNEL_LOG_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-bridge-public-tunnel.log'),
    zavorthBridgePublicTunnelHostScriptPath:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_PUBLIC_TUNNEL_HOST_SCRIPT_PATH ||
      path.resolve(projectRoot, 'scripts', 'zavorth-bridge-public-tunnel-host.mjs'),
    zavorthPublicTunnelEnabled:
      (process.env.ZAVORTH_PUBLIC_TUNNEL_ENABLED || 'true').toLowerCase() !== 'false',
    zavorthPublicTunnelCliPath:
      process.env.ZAVORTH_PUBLIC_TUNNEL_CLI_PATH || 'cloudflared',
    zavorthPublicTunnelReadyTimeoutMs: parseEnvInt(
      process.env.ZAVORTH_PUBLIC_TUNNEL_READY_TIMEOUT_MS,
      15000,
    ),
    zavorthPublicTunnelStateFile:
      process.env.ZAVORTH_PUBLIC_TUNNEL_STATE_FILE ||
      publicTunnelStateFileFallback,
    zavorthPublicTunnelLogFile:
      process.env.ZAVORTH_PUBLIC_TUNNEL_LOG_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-public-tunnel.log'),
    zavorthPublicTunnelHostScriptPath:
      process.env.ZAVORTH_PUBLIC_TUNNEL_HOST_SCRIPT_PATH ||
      path.resolve(projectRoot, 'scripts', 'public-tunnel-host.mjs'),
    AIGatewayGatewayReadyTimeoutMs: parseEnvInt(
      process.env.ZAVORTH_AIGateway_GATEWAY_READY_TIMEOUT_MS,
      15000,
    ),
    AIGatewayGatewayStatusFile:
      process.env.ZAVORTH_AIGateway_GATEWAY_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'ai-gateway-last.json'),
    AIGatewaySyncStatusFile:
      process.env.ZAVORTH_AIGateway_SYNC_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'AIGateway-sync-last.json'),
    ZavorthTerminalSyncStatusFile:
      process.env.ZAVORTH_ZAVORTH_BRIDGE_REMOTE_SYNC_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-terminal-sync-last.json'),
    AIGatewayCompatibilityStatusFile:
      process.env.ZAVORTH_AIGateway_COMPAT_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'AIGateway-compat-last.json'),
    AIGatewayOverlayFile:
      process.env.ZAVORTH_AIGateway_OVERLAY_FILE ||
      path.resolve(projectRoot, 'config', 'AIGateway-overlay.json'),
    AIGatewayGatewayEntrypointFile:
      process.env.ZAVORTH_AIGateway_GATEWAY_ENTRYPOINT_FILE ||
      path.resolve(projectRoot, 'scripts', 'start-ai-gateway-runtime.mjs'),
    maintenanceAutomationEnabled: yamlFirst(automationsYaml.maintenanceAutomationEnabled ?? null, process.env.ZAVORTH_MAINTENANCE_AUTOMATION_ENABLED, 'ZAVORTH_MAINTENANCE_AUTOMATION_ENABLED', 'automations.maintenanceAutomationEnabled', (raw) => (raw || 'true').toLowerCase() !== 'false', true),
    maintenanceAutomationHour: yamlFirst(automationsYaml.maintenanceAutomationHour ?? null, process.env.ZAVORTH_MAINTENANCE_AUTOMATION_HOUR, 'ZAVORTH_MAINTENANCE_AUTOMATION_HOUR', 'automations.maintenanceAutomationHour', (raw) => parseEnvInt(raw, 4), 4),
    maintenanceAutomationMinute: yamlFirst(automationsYaml.maintenanceAutomationMinute ?? null, process.env.ZAVORTH_MAINTENANCE_AUTOMATION_MINUTE, 'ZAVORTH_MAINTENANCE_AUTOMATION_MINUTE', 'automations.maintenanceAutomationMinute', (raw) => parseEnvInt(raw, 30), 30),
    maintenanceAutomationPriorityCooldownMs: yamlFirst(automationsYaml.maintenanceAutomationPriorityCooldownMs ?? null, process.env.ZAVORTH_MAINTENANCE_AUTOMATION_PRIORITY_COOLDOWN_MS, 'ZAVORTH_MAINTENANCE_AUTOMATION_PRIORITY_COOLDOWN_MS', 'automations.maintenanceAutomationPriorityCooldownMs', (raw) => parseEnvInt(raw, 3600000), 3600000),
    dailyReportEnabled: yamlFirst(automationsYaml.dailyReportEnabled ?? null, process.env.ZAVORTH_DAILY_REPORT_ENABLED, 'ZAVORTH_DAILY_REPORT_ENABLED', 'automations.dailyReportEnabled', (raw) => (raw || 'true').toLowerCase() !== 'false', true),
    dailyReportHour: yamlFirst(automationsYaml.dailyReportHour ?? null, process.env.ZAVORTH_DAILY_REPORT_HOUR, 'ZAVORTH_DAILY_REPORT_HOUR', 'automations.dailyReportHour', (raw) => parseEnvInt(raw, 9), 9),
    dailyReportMinute: yamlFirst(automationsYaml.dailyReportMinute ?? null, process.env.ZAVORTH_DAILY_REPORT_MINUTE, 'ZAVORTH_DAILY_REPORT_MINUTE', 'automations.dailyReportMinute', (raw) => parseEnvInt(raw, 0), 0),
    dailyReportRoles: yamlFirst(
      typeof automationsYaml.dailyReportRoles === 'string' && automationsYaml.dailyReportRoles.trim() !== ''
        ? parseList(automationsYaml.dailyReportRoles)
        : null,
      process.env.ZAVORTH_DAILY_REPORT_ROLES,
      'ZAVORTH_DAILY_REPORT_ROLES',
      'automations.dailyReportRoles',
      (raw) => parseList(raw),
      parseList('admin'),
    ),
    capabilityLifecycleStateFile:
      process.env.ZAVORTH_CAPABILITY_LIFECYCLE_STATE_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'capability-lifecycle-state.json'),
    modeEscalationStateFile:
      process.env.ZAVORTH_MODE_ESCALATION_STATE_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'mode-escalation-state.json'),
    desktopResourceLatestFile:
      process.env.ZAVORTH_DESKTOP_RESOURCE_LATEST_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'desktop-resource-latest.json'),
    desktopResourceHistoryFile:
      process.env.ZAVORTH_DESKTOP_RESOURCE_HISTORY_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'desktop-resource-history.jsonl'),
    desktopResourceHistoryMaxEntries: yamlFirst(loadDesktopYaml().resourceHistoryMaxEntries ?? null, process.env.ZAVORTH_DESKTOP_RESOURCE_HISTORY_MAX_ENTRIES, 'ZAVORTH_DESKTOP_RESOURCE_HISTORY_MAX_ENTRIES', 'desktop.resourceHistoryMaxEntries', (raw) => parseEnvInt(raw, 60), 60),
    companionsStateFile:
      process.env.ZAVORTH_COMPANIONS_STATE_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'companions-state.json'),
    workspaceLoadProfilesFile:
      process.env.ZAVORTH_WORKSPACE_LOAD_PROFILES_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'workspace-load-profiles.json'),
    workspaceProfilesDir: path.resolve(projectRoot, 'data', 'workspace-profiles'),
    operationalMemoryDir: path.resolve(projectRoot, 'data', 'operational-memory'),
    vendorMirrorDir: path.resolve(projectRoot, 'data', 'vendor-mirrors'),
    vendorWorktreeDir: path.resolve(projectRoot, 'data', 'vendor-worktrees'),
    AIGatewaySidecarWorktreeDir:
      process.env.AIGateway_SIDECAR_WORKTREE_DIR ||
      path.resolve(projectRoot, 'data', 'vendor-worktrees', 'AIGateway'),
    AIGatewaySidecarLogFile:
      process.env.AIGateway_SIDECAR_LOG_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'AIGateway-sidecar.log'),
    AIGatewaySidecarStatusFile:
      process.env.AIGateway_SIDECAR_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'AIGateway-sidecar.json'),
    ZavorthTerminalSidecarWorktreeDir:
      process.env.ZAVORTH_BRIDGE_REMOTE_SIDECAR_WORKTREE_DIR ||
      path.resolve(projectRoot, 'apps', 'zavorth-terminal'),
    ZavorthTerminalSidecarLogFile:
      process.env.ZAVORTH_BRIDGE_REMOTE_SIDECAR_LOG_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-terminal-sidecar.log'),
    ZavorthTerminalSidecarStatusFile:
      process.env.ZAVORTH_BRIDGE_REMOTE_SIDECAR_STATUS_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'zavorth-terminal-sidecar.json'),
    capabilityPluginsDir: process.env.ZAVORTH_CAPABILITY_PLUGINS_DIR || path.resolve(projectRoot, 'config', 'capability-plugins'),
    mcpServersManifestPath:
      process.env.ZAVORTH_MCP_SERVERS_MANIFEST_PATH ||
      path.resolve(projectRoot, 'config', 'mcp-servers.json'),
    hostSupervisorLockFile: path.resolve(projectRoot, 'data', 'runtime', 'host-supervisor.lock.json'),
    hostAutoRepairStateFile: path.resolve(projectRoot, 'data', 'runtime', 'host-autorepair-state.json'),
    processLockFile:
      process.env.ZAVORTH_PROCESS_LOCK_FILE ||
      (process.env.ZAVORTH_HOME
        ? path.resolve(process.env.ZAVORTH_HOME, 'data', 'runtime', 'zavorth-runtime.lock.json')
        : runtimePath('zavorth-runtime.lock.json')),
    telegramProcessLockFile: path.resolve(projectRoot, 'data', 'runtime', 'telegram-bot.lock.json'),
    gatewaySessionLedgerDir:
      process.env.ZAVORTH_GATEWAY_SESSION_LEDGER_DIR ||
      path.resolve(projectRoot, 'data', 'runtime', 'gateway-session-ledger'),
    selfmodPreviewDir:
      process.env.ZAVORTH_SELFMOD_PREVIEW_DIR ||
      path.resolve(projectRoot, 'tmp', 'selfmod-previews'),
    selfmodGoalPreviewDir:
      process.env.ZAVORTH_SELFMOD_GOAL_PREVIEW_DIR ||
      path.resolve(projectRoot, 'tmp', 'selfmod-goal-previews'),
    selfmodHistoryDir:
      process.env.ZAVORTH_SELFMOD_HISTORY_DIR ||
      path.resolve(projectRoot, 'data', 'runtime', 'selfmod-history'),
    selfmodShadowWorkspaceDir:
      process.env.ZAVORTH_SELFMOD_SHADOW_WORKSPACE_DIR ||
      path.resolve(projectRoot, 'tmp', 'selfmod-shadow-workspaces'),
    selfmodPatternMemoryFile:
      process.env.ZAVORTH_SELFMOD_PATTERN_MEMORY_FILE ||
      path.resolve(projectRoot, 'data', 'runtime', 'selfmod-pattern-memory.json'),
    selfmodJournalDir:
      process.env.ZAVORTH_SELFMOD_JOURNAL_DIR ||
      path.resolve(projectRoot, 'data', 'runtime', 'selfmod-journal'),
    supervisedLauncherScriptPath: path.resolve(projectRoot, 'scripts', 'launch-zavorth-supervised.ps1'),
    supervisedReloadRequestScriptPath: path.resolve(projectRoot, 'scripts', 'request-supervised-reload.ps1'),
    supervisedAutoRepairRequestScriptPath: path.resolve(projectRoot, 'scripts', 'request-supervised-autorepair.ps1'),
    windowsSessionStatusScriptPath: path.resolve(projectRoot, 'scripts', 'windows-session-status.ps1'),
    stitchArtifactsDir: path.resolve(projectRoot, 'data', 'artifacts', 'stitch'),
    stitchTimeoutSeconds: parseEnvInt(process.env.STITCH_TIMEOUT_SECONDS, 240),
    debugToolLoop: parseEnvInt(process.env.ZAVORTH_DEBUG_TOOLLOOP, 0) === 1,
    compressContext: parseEnvInt(process.env.ZAVORTH_COMPRESS_CONTEXT, 0) === 1,
    honeypotUserAlerts: (process.env.ZAVORTH_HONEYPOT_USER_ALERTS || '').toLowerCase() === 'true',
    stitchDefaultDeviceType: process.env.STITCH_DEFAULT_DEVICE_TYPE || 'AGNOSTIC',
    stitchDefaultModelId: process.env.STITCH_DEFAULT_MODEL_ID || '',
    autoRepairMaxAttempts: parseEnvInt(process.env.ZAVORTH_AUTOREPAIR_MAX_ATTEMPTS, 2),
    autoRepairPlannerConfidenceThreshold: parseFloat(
      process.env.ZAVORTH_AUTOREPAIR_PLANNER_CONFIDENCE_THRESHOLD || '0.45',
    ),
    backupRetentionDays: parseEnvInt(process.env.ZAVORTH_BACKUP_RETENTION_DAYS, 7),
    backupRetentionCount: parseEnvInt(process.env.ZAVORTH_BACKUP_RETENTION_COUNT, 3),
    runtimeMaintenanceIntervalMs: parseEnvInt(
      process.env.ZAVORTH_RUNTIME_MAINTENANCE_INTERVAL_MS,
      15 * 60 * 1000,
    ),
    goalLoopDaemonEnabled: yamlFirst(automationsYaml.goalLoopDaemonEnabled ?? null, process.env.ZAVORTH_GOAL_LOOP_DAEMON_ENABLED, 'ZAVORTH_GOAL_LOOP_DAEMON_ENABLED', 'automations.goalLoopDaemonEnabled', (raw) => (raw || 'true').toLowerCase() !== 'false', true),
    goalLoopDaemonIntervalMs: yamlFirst(automationsYaml.goalLoopDaemonIntervalMs ?? null, process.env.ZAVORTH_GOAL_LOOP_DAEMON_INTERVAL_MS, 'ZAVORTH_GOAL_LOOP_DAEMON_INTERVAL_MS', 'automations.goalLoopDaemonIntervalMs', (raw) => parseEnvInt(raw, 15000), 15000),
    goalLoopDaemonLeaseMs: yamlFirst(automationsYaml.goalLoopDaemonLeaseMs ?? null, process.env.ZAVORTH_GOAL_LOOP_DAEMON_LEASE_MS, 'ZAVORTH_GOAL_LOOP_DAEMON_LEASE_MS', 'automations.goalLoopDaemonLeaseMs', (raw) => parseEnvInt(raw, 5 * 60 * 1000), 5 * 60 * 1000),
    goalLoopDaemonStaleAfterMs: yamlFirst(automationsYaml.goalLoopDaemonStaleAfterMs ?? null, process.env.ZAVORTH_GOAL_LOOP_DAEMON_STALE_AFTER_MS, 'ZAVORTH_GOAL_LOOP_DAEMON_STALE_AFTER_MS', 'automations.goalLoopDaemonStaleAfterMs', (raw) => parseEnvInt(raw, 10 * 60 * 1000), 10 * 60 * 1000),
    goalLoopDaemonMaxItems: yamlFirst(automationsYaml.goalLoopDaemonMaxItems ?? null, process.env.ZAVORTH_GOAL_LOOP_DAEMON_MAX_ITEMS, 'ZAVORTH_GOAL_LOOP_DAEMON_MAX_ITEMS', 'automations.goalLoopDaemonMaxItems', (raw) => parseEnvInt(raw, 5), 5),
    userModelDaemonEnabled: (process.env.ZAVORTH_USER_MODEL_DAEMON_ENABLED || 'true').toLowerCase() !== 'false',
    userModelDaemonIntervalMs: parseEnvInt(process.env.ZAVORTH_USER_MODEL_DAEMON_INTERVAL_MS, 5 * 60 * 1000),
    userModelDaemonMinTurns: parseEnvInt(process.env.ZAVORTH_USER_MODEL_DAEMON_MIN_TURNS, 5),
    userModelDaemonEnableLlmReasoning: (process.env.ZAVORTH_USER_MODEL_DAEMON_ENABLE_LLM || 'true').toLowerCase() !== 'false',
    userModelDaemonLlmProvider: process.env.ZAVORTH_USER_MODEL_DAEMON_LLM_PROVIDER || undefined,
    userModelDaemonLlmModel: process.env.ZAVORTH_USER_MODEL_DAEMON_LLM_MODEL || undefined,
    userModelDaemonLlmMaxPasses: parseEnvInt(process.env.ZAVORTH_USER_MODEL_DAEMON_LLM_MAX_PASSES, 3),
    runtimeLogRotationMaxBytes: resolveRuntimeLogRotation(projectRoot, 'runtimeLogRotationMaxBytes', 'ZAVORTH_RUNTIME_LOG_ROTATION_MAX_BYTES', 25 * 1024 * 1024),
    runtimeLogRotationMaxFiles: resolveRuntimeLogRotation(projectRoot, 'runtimeLogRotationMaxFiles', 'ZAVORTH_RUNTIME_LOG_ROTATION_MAX_FILES', 5),
    visualSmokeMaxBytes: parseEnvInt(process.env.ZAVORTH_VISUAL_SMOKE_MAX_BYTES, 1024 * 1024 * 1024),
    visualSmokeTtlMs: parseEnvInt(process.env.ZAVORTH_VISUAL_SMOKE_TTL_MS, 24 * 60 * 60 * 1000),

    // Audio
    whisperModelPath: yamlFirst(
      loadVoiceYaml().whisperModelPath ?? null,
      process.env.ZAVORTH_WHISPER_MODEL_PATH,
      'ZAVORTH_WHISPER_MODEL_PATH',
      'voice.whisperModelPath',
      (raw) => raw,
      '',
    ),
    ttsVoice: yamlFirst(loadVoiceYaml().ttsVoice ?? null, process.env.TTS_VOICE, 'TTS_VOICE', 'voice.ttsVoice', (raw) => raw || 'en-US-JennyNeural', 'en-US-JennyNeural'),
    ttsVoiceEnglish: yamlFirst(
      loadVoiceYaml().ttsVoiceEn ?? null,
      process.env.TTS_VOICE_EN || process.env.ZAVORTH_AUDIO_TTS_EDGE_VOICE_EN,
      'TTS_VOICE_EN',
      'voice.ttsVoiceEn',
      (raw) => raw || '',
      '',
    ),
    ttsVoiceSpanish: yamlFirst(
      loadVoiceYaml().ttsVoiceEs ?? null,
      process.env.TTS_VOICE_ES || process.env.ZAVORTH_AUDIO_TTS_EDGE_VOICE_ES,
      'TTS_VOICE_ES',
      'voice.ttsVoiceEs',
      (raw) => raw || '',
      '',
    ),
    ttsVoicesByLanguage: loadVoiceYaml().ttsVoicesByLanguage ?? {},
  };
}
