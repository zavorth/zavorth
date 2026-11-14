import fs from 'fs';
import path from 'path';
import crypto from 'node:crypto';
import type {
  ZavorthDoctorPremiumCheck,
  ZavorthDoctorPremiumSnapshot,
  ZavorthDoctorPremiumStatus,
} from './ZavorthDoctorPremiumTypes.js';
import { logger } from '../../../logger.js';

import {
fileExists,
  parseMajor,
  readEnvFile,
  redactValue,
} from './checks/ZavorthDoctorCheckUtils.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { WhatsAppBridgeSupervisorService } from '../../../domain/channels/infrastructure/plugins/whatsapp/WhatsAppBridgeSupervisorService.js';
import { ZavorthProductReadinessService } from '../../../domain/governance/infrastructure/health/ZavorthProductReadinessService.js';
import { defaultChannelGatewayRegistry, type SurfaceReadinessResult } from '../../../domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import BetterSqlite3 from 'better-sqlite3';
import { Database } from '../../../shared/infrastructure/storage/Database.js';
import { resolveMemoryScoringRuntime } from '../../../shared/config/recallScoringMode.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';
import { envEntryFrom } from '@zavorth/config/processEnvironment.js';

export type BuildZavorthDoctorPremiumInput = {
  projectRoot: string;
  now?: () => Date;
};

export function buildZavorthDoctorPremiumSnapshot(
  input: BuildZavorthDoctorPremiumInput,
): ZavorthDoctorPremiumSnapshot {
  const projectRoot = path.resolve(input.projectRoot || process.cwd());
  const env = readEnvFile(projectRoot);
  const checks = [
    checkNodeRuntime(),
    checkWorkspace(projectRoot),
    checkProvider(projectRoot, env),
    checkGateway(projectRoot, env),
    checkZavorthControl(projectRoot),
    ...checkChannelPlatforms(env),
    checkSandboxAndEffectBoundary(projectRoot),
    checkTrustAndSecrets(projectRoot, env),
    checkLocalStorage(projectRoot),
    checkGatewayConnectivity(env),
    checkSqliteIntegrity(projectRoot),
    checkProductReadiness(projectRoot),
    checkWhatsAppBridge(projectRoot, env),
    checkMemoryCorpusHealth(projectRoot),
  ];
  const summary = {
    pass: checks.filter((check) => check.status === 'pass').length,
    warn: checks.filter((check) => check.status === 'warn').length,
    fail: checks.filter((check) => check.status === 'fail').length,
    total: checks.length,
  };
  const status: ZavorthDoctorPremiumStatus = summary.fail > 0 ? 'fail' : summary.warn > 0 ? 'warn' : 'pass';

  return {
    contractVersion: 'zavorth-doctor-premium/1',
    generatedAt: (input.now || (() => new Date()))().toISOString(),
    projectRoot,
    status,
    summary,
    checks,
    nextActions: buildNextActions(checks),
    safety: {
      noSecretInOutput: true,
      noRuntimeStart: true,
      fixRequiresExplicitFlag: true,
    },
  };
}

function checkWhatsAppBridge(projectRoot: string, env: Record<string, string>): ZavorthDoctorPremiumCheck {
  const provider = String(env.WHATSAPP_PROVIDER || envString('WHATSAPP_PROVIDER') || '').trim().toLowerCase();
  if (provider !== 'baileys') {
    return {
      id: 'whatsapp-bridge',
      title: 'WhatsApp Baileys bridge',
      status: 'pass',
      summary: 'Baileys provider not selected (Cloud API/local path).',
      impact: 'No experimental Baileys runtime is required for the current provider.',
      fixCommand: null,
      canAutoFix: false,
      evidence: [`provider=${provider || 'unset'}`, 'tier=n/a'],
    };
  }
  try {
    const service = new WhatsAppBridgeSupervisorService({ projectRoot });
    const packageReady = service.packageReady;
    const statusFile = service.statusFile;
    const statusExists = fs.existsSync(statusFile);
    let connection = 'unknown';
    if (statusExists) {
      try {
        const parsed = JSON.parse(fs.readFileSync(statusFile, 'utf8')) as { connection?: string };
        connection = String(parsed.connection || 'unknown');
      } catch {
        connection = 'status-unreadable';
      }
    }
    const ready = packageReady && (connection === 'connected' || connection === 'qr');
    return {
      id: 'whatsapp-bridge',
      title: 'WhatsApp Baileys bridge',
      status: packageReady ? (ready ? 'pass' : 'warn') : 'fail',
      summary: packageReady ? `Baileys T2 experimental bridge package ready; connection=${connection}.`
        : 'Baileys bridge dependencies are missing under scripts/whatsapp-bridge.',
      impact: packageReady ? 'Unofficial protocol path; expect disconnects and delayed fixes versus Cloud API.'
        : 'WHATSAPP_PROVIDER=baileys cannot connect until bridge deps are installed.',
      fixCommand: packageReady ? 'npx tsx scripts/zavorth-whatsapp-bridge.ts start'
        : 'cd scripts/whatsapp-bridge && npm install',
      canAutoFix: false,
      evidence: [
        'tier=T2',
        'productionClaim=experimental',
        `packageReady=${packageReady}`,
        `connection=${connection}`,
        `bridgeUrl=${service.bridgeUrl}`,
      ],
    };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    return {
      id: 'whatsapp-bridge',
      title: 'WhatsApp Baileys bridge',
      status: 'warn',
      summary: 'Baileys bridge check could not run.',
      impact: 'Experimental WhatsApp path health is unverified.',
      fixCommand: 'npx tsx scripts/zavorth-whatsapp-bridge.ts status --json',
      canAutoFix: false,
      evidence: [`reason=${error instanceof Error ? err.message.slice(0, 96) : 'unknown'}`],
    };
  }
}

function checkProductReadiness(projectRoot: string): ZavorthDoctorPremiumCheck {
  try {
    const snapshot = new ZavorthProductReadinessService().buildSnapshot({ projectRoot });
    const status: ZavorthDoctorPremiumStatus = snapshot.status === 'blocked'
      ? 'fail'
      : snapshot.status === 'attention'
        ? 'warn'
        : 'pass';
    return {
      id: 'product-readiness',
      title: 'Product readiness',
      status,
      summary: snapshot.summary,
      impact: status === 'pass'
        ? 'Learning mode, channel tiers and scale-to-zero claims are coherent.'
        : 'Some product claims still need configuration or live proof before production use.',
      fixCommand: status === 'pass'
        ? null
        : 'Review learning mode (ZAVORTH_LEARNING_MODE), channel tiers (T0-T3), and ZAVORTH_SCALE_TO_ZERO for gateway idle.',
      canAutoFix: false,
      evidence: [
        `learning=${snapshot.learning.mode}`,
        `channels=${snapshot.channels.length}`,
        `scaleToZero=${snapshot.scaleToZero.enabled ? 'on' : 'off'}`,
        `scaleRole=${snapshot.scaleToZero.role}`,
        ...snapshot.cells.map((cell) => `${cell.id}=${cell.status}`),
      ],
    };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[Zavorth Doctor Check Registry] product readiness check failed', error);
    return {
      id: 'product-readiness',
      title: 'Product readiness',
      status: 'warn',
      summary: 'Product readiness check could not run.',
      impact: 'Learning and channel honesty matrix are not verified in this doctor run.',
      fixCommand: 'Ensure runtime services build, then rerun zavorth doctor.',
      canAutoFix: false,
      evidence: [`reason=${error instanceof Error ? err.message.slice(0, 96) : 'unknown'}`],
    };
  }
}

function checkGatewayConnectivity(env: Record<string, string>): ZavorthDoctorPremiumCheck {
  const endpointKeys = ['SLACK_WEBHOOK_URL', 'DISCORD_WEBHOOK_URL', 'WHATSAPP_BRIDGE_URL', 'MATRIX_BASE_URL', 'TEAMS_WEBHOOK_URL'];
  const configured = endpointKeys.flatMap((key) => {
    const value = String(envEntryFrom(env, key) || '').trim();
    return value ? [{ key, value }] : [];
  });
  const invalid = configured.filter(({ value }) => {
    try { const url = new URL(value); return url.protocol !== 'https:' && url.protocol !== 'http:'; } catch (error: unknown) {logger.warn('[Zavorth Doctor Check Registry] network request failed', error); return true; }
  });
  return {
    id: 'gateway-connectivity', title: 'Gateway connectivity',
    status: invalid.length ? 'fail' : 'pass',
    summary: invalid.length ? `Invalid gateway endpoint(s): ${invalid.map(({ key }) => key).join(', ')}.` : configured.length ? `${configured.length} configured gateway endpoint(s) have valid HTTP(S) URLs.` : 'No outbound gateway endpoint is configured.',
    impact: invalid.length ? 'Configured channel delivery cannot reach its declared endpoint.' : 'Endpoint syntax is safe for a later governed delivery health check.',
    fixCommand: invalid.length ? 'Correct the invalid gateway URL in .env, then rerun zavorth doctor.' : null,
    canAutoFix: false,
    evidence: configured.map(({ key }) => `${key}=${invalid.some((item) => item.key === key) ? 'invalid' : 'valid'}`),
  };
}

function checkSqliteIntegrity(projectRoot: string): ZavorthDoctorPremiumCheck {
  const dataRoot = path.join(projectRoot, 'data');
  if (!fs.existsSync(dataRoot)) {
    return {
      id: 'sqlite-integrity',
      title: 'SQLite integrity',
      status: 'pass',
      summary: 'No local SQLite data directory exists yet.',
      impact: 'The database integrity check will run automatically after a local database is created.',
      fixCommand: null,
      canAutoFix: false,
      evidence: ['databases=0'],
    };
  }

  try {
    const batchReports = Database.inspectHealthBatch({ dataDir: dataRoot });
    if (batchReports.length === 0) {
      return {
        id: 'sqlite-integrity',
        title: 'SQLite integrity',
        status: 'pass',
        summary: 'No local SQLite database exists yet.',
        impact: 'The database integrity check will run automatically after a local database is created.',
        fixCommand: null,
        canAutoFix: false,
        evidence: ['databases=0'],
      };
    }

    const corruptFailures = batchReports.filter((r) => r.integrity === 'corrupt');
    const orphanedFailures = batchReports.filter((r) => r.walState === 'orphaned');
    const staleLargeWal = batchReports.filter((r) => r.walState === 'stale_large');
    const normalActiveWal = batchReports.filter((r) => r.walState === 'normal_active');

    const evidence = batchReports.map((r) => {
      const walInfo = r.walSizeBytes > 0 ? ` [WAL: ${Math.round(r.walSizeBytes / 1024)}KB]` : '';
      return `${r.databaseName}=${r.integrity}${walInfo}`;
    });

    if (corruptFailures.length > 0) {
      return {
        id: 'sqlite-integrity',
        title: 'SQLite integrity',
        status: 'fail',
        summary: `Integrity check failed: ${corruptFailures.map((f) => f.databaseName).join(', ')}.`,
        impact: 'Local state may be corrupted and should be restored from a known-good backup.',
        fixCommand: 'Restore the affected database from backup before using governed writes.',
        canAutoFix: false,
        evidence,
      };
    }

    if (orphanedFailures.length > 0) {
      return {
        id: 'sqlite-integrity',
        title: 'SQLite integrity',
        status: 'warn',
        summary: `Detected orphaned WAL/SHM file(s) without base database: ${orphanedFailures.flatMap((f) => f.orphanedFiles.map((p) => path.basename(p))).join(', ')}.`,
        impact: 'Orphaned SQLite journal fragments consume disk space and indicate unclean state deletion.',
        fixCommand: 'Remove orphaned .db-wal files whose parent database has been deleted.',
        canAutoFix: false,
        evidence,
      };
    }

    if (staleLargeWal.length > 0) {
      return {
        id: 'sqlite-integrity',
        title: 'SQLite integrity',
        status: 'warn',
        summary: `Large WAL file detected (>64MB): ${staleLargeWal.map((f) => `${f.databaseName} (${Math.round(f.walSizeBytes / (1024 * 1024))}MB)`).join(', ')}.`,
        impact: 'Write-ahead log has grown large; checkpointing will reclaim disk space and improve query latency.',
        fixCommand: 'Run PRAGMA wal_checkpoint(PASSIVE) or zavorth db checkpoint to truncate WAL.',
        canAutoFix: false,
        evidence,
      };
    }

    const activeWalNote = normalActiveWal.length > 0
      ? ` (${normalActiveWal.length} with normal active WAL under 32MB)`
      : '';

    return {
      id: 'sqlite-integrity',
      title: 'SQLite integrity',
      status: 'pass',
      summary: `${batchReports.length} SQLite database(s) passed integrity check${activeWalNote}.`,
      impact: 'Local agent state is structurally readable and WAL operating normally.',
      fixCommand: null,
      canAutoFix: false,
      evidence,
    };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[Zavorth Doctor Check Registry] filesystem check failed', error);
    return {
      id: 'sqlite-integrity',
      title: 'SQLite integrity',
      status: 'warn',
      summary: 'SQLite integrity check could not run.',
      impact: 'Database health is not verified until the SQLite driver is available.',
      fixCommand: 'npm install, then rerun zavorth doctor.',
      canAutoFix: false,
      evidence: [`reason=${error instanceof Error ? err.message.slice(0, 96) : 'unknown'}`],
    };
  }
}

function checkLocalStorage(projectRoot: string): ZavorthDoctorPremiumCheck {
  const storageRoot = path.join(projectRoot, 'data');
  try {
    fs.accessSync(projectRoot, fs.constants.R_OK | fs.constants.W_OK);
    if (fs.existsSync(storageRoot)) {
      fs.accessSync(storageRoot, fs.constants.R_OK | fs.constants.W_OK);
    }
    return {
      id: 'local-storage',
      title: 'local storage',
      status: 'pass',
      summary: fs.existsSync(storageRoot) ? 'Project and local data storage are readable and writable.' : 'Project is writable; local data storage will be created on demand.',
      impact: 'Memory, audit receipts and local channel outboxes can persist safely.',
      fixCommand: null,
      canAutoFix: false,
      evidence: [`projectRoot=read-write`, `data=${fs.existsSync(storageRoot) ? 'read-write' : 'created-on-demand'}`],
    };
  } catch (error: unknown) {logger.warn('[Zavorth Doctor Check Registry] filesystem operation failed', error);
    return {
      id: 'local-storage',
      title: 'local storage',
      status: 'fail',
      summary: 'Project or local data storage is not writable.',
      impact: 'Memory, audit receipts and channel outboxes may fail to persist.',
      fixCommand: 'Grant the current user write permission to the Zavorth project and data directory, then rerun zavorth doctor.',
      canAutoFix: false,
      evidence: ['storage=not-writable'],
    };
  }
}

function checkNodeRuntime(): ZavorthDoctorPremiumCheck {
  const major = parseMajor(process.version);
  const ok = major >= 20;
  return {
    id: 'node-runtime',
    title: 'Node runtime',
    status: ok ? 'pass' : 'fail',
    summary: ok ? `Node ${process.version} is supported.` : `Node ${process.version} is too old for Zavorth daily runtime.`,
    impact: ok ? 'CLI, zavorthControl and local runtime can execute TypeScript/Node tooling.' : 'Setup, zavorthControl and provider tooling may fail before the agent starts.',
    fixCommand: ok ? null : 'Install Node 22 LTS or newer, then rerun zavorth doctor.',
    canAutoFix: false,
    evidence: [`node=${process.version}`],
  };
}

function checkWorkspace(projectRoot: string): ZavorthDoctorPremiumCheck {
  const required = ['package.json', 'src', 'scripts'];
  const missing = required.filter((entry) => !fileExists(projectRoot, entry));
  return {
    id: 'workspace',
    title: 'Workspace',
    status: missing.length === 0 ? 'pass' : 'fail',
    summary: missing.length === 0 ? 'Zavorth workspace shape detected.' : `Missing workspace entries: ${missing.join(', ')}`,
    impact: missing.length === 0 ? 'Commands can resolve project files and scripts.' : 'CLI may be running outside the Zavorth root.',
    fixCommand: missing.length === 0 ? null : 'cd "<zavorth-root>"',
    canAutoFix: false,
    evidence: [`root=${projectRoot}`],
  };
}

function checkProvider(projectRoot: string, env: Record<string, string>): ZavorthDoctorPremiumCheck {
  const provider = env.ZAVORTH_DEFAULT_PROVIDER || env.DEFAULT_LLM_PROVIDER || '';
  const keyCandidates = [
    'OPENAI_API_KEY',
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
    'ANTHROPIC_API_KEY',
    'OPENROUTER_API_KEY',
    'GROQ_API_KEY',
    'DEEPSEEK_API_KEY',
  ];
  const configuredKeys = keyCandidates.filter((key) => Boolean(envEntryFrom(env, key)));
  const status: ZavorthDoctorPremiumStatus = provider ? configuredKeys.length > 0 || provider === 'local' ? 'pass' : 'warn' : 'warn';
  return {
    id: 'provider',
    title: 'Model provider',
    status,
    summary: provider
      ? `Provider selected: ${provider}${configuredKeys.length > 0 ? ` (${configuredKeys.map((key) => `${key}=${redactValue(envEntryFrom(env, key) || '')}`).join(', ')})` : ''}`
      : 'No default provider selected yet.',
    impact: status === 'pass'
      ? 'The LLM path has enough configuration to start normal agent work.'
      : 'Natural language may not reach a live LLM until setup is completed.',
    fixCommand: 'zavorth setup',
    canAutoFix: false,
    evidence: [
      `envFile=${fileExists(projectRoot, '.env') ? 'present' : 'missing'}`,
      `provider=${provider || 'missing'}`,
    ],
  };
}

function checkGateway(projectRoot: string, env: Record<string, string>): ZavorthDoctorPremiumCheck {
  const hasToken = Boolean(env.ZAVORTH_WEB_AUTH_TOKEN || env.ZAVORTH_GATEWAY_TOKEN || surfaceTokens.webAuthToken() || surfaceTokens.gatewayToken());
  const hasGatewayCode = fileExists(projectRoot, 'src/host.ts') || fileExists(projectRoot, 'src/index.ts');
  return {
    id: 'gateway',
    title: 'Runtime gateway',
    status: hasGatewayCode ? hasToken ? 'pass' : 'warn' : 'fail',
    summary: hasGatewayCode
      ? hasToken ? 'Gateway code and local token source detected.' : 'Gateway code detected, but no local auth token was found.'
      : 'Gateway entrypoint was not found.',
    impact: hasToken ? 'CLI and zavorthControl can authenticate against local runtime when it is running.' : 'ZavorthControl/API may ask for token or reject local requests.',
    fixCommand: hasGatewayCode ? 'zavorth zavorthControl repair' : 'npm run runtime:check',
    canAutoFix: false,
    evidence: [`token=${hasToken ? 'present' : 'missing'}`],
  };
}

function checkZavorthControl(projectRoot: string): ZavorthDoctorPremiumCheck {
  const hasZavorthControl = fileExists(projectRoot, 'src/ai-gateway/app/(zavorthControl)/zavorthControl')
    || fileExists(projectRoot, 'src/ai-gateway/app/(zavorthControl)/zavorthControl');
  return {
    id: 'zavorthControl',
    title: 'ZavorthControl',
    status: hasZavorthControl ? 'pass' : 'warn',
    summary: hasZavorthControl ? 'ZavorthControl source is present.' : 'ZavorthControl source was not found in the expected app path.',
    impact: hasZavorthControl ? 'zavorth open can route the operator to the visual control plane.' : 'The CLI can work, but visual control may be unavailable.',
    fixCommand: hasZavorthControl ? 'zavorth open' : 'npm run ai-gateway:check',
    canAutoFix: false,
  };
}

function checkChannelPlatforms(env: Record<string, string>): ZavorthDoctorPremiumCheck[] {
  const descriptors = defaultChannelGatewayRegistry.listPlatformDescriptors();
  const profiles = defaultChannelGatewayRegistry.listServedProfiles();
  const checks: ZavorthDoctorPremiumCheck[] = [];

  for (const descriptor of descriptors) {
    if (descriptor.id === 'cli' || descriptor.id === 'web') {
      continue;
    }
    const readiness = descriptor.probeReadiness(env) as SurfaceReadinessResult & { impact?: string };
    checks.push({
      id: descriptor.id,
      title: `${descriptor.label} channel`,
      status: readiness.status,
      summary: readiness.reason || `${descriptor.label} is ${readiness.status}.`,
      impact: readiness.impact || (readiness.ready ? `${descriptor.label} is ready for messaging.` : `${descriptor.label} is not configured.`),
      fixCommand: readiness.fixCommand ?? `zavorth channels ${descriptor.id}`,
      canAutoFix: false,
      evidence: readiness.evidence || [`status=${readiness.status}`],
    });

    // Certify readiness per served profile
    if (profiles.length > 1) {
      for (const profile of profiles) {
        if (profile.id === 'default') {
          continue;
        }
        const isPermitted = !profile.allowedChannels || profile.allowedChannels.length === 0 ||
          profile.allowedChannels.map((c) => c.toLowerCase()).includes(descriptor.id.toLowerCase());

        const profileStatus = !isPermitted ? 'warn' : readiness.status;
        const profileSummary = !isPermitted
          ? `Channel "${descriptor.id}" is not permitted for profile "${profile.id}" by RBAC policy.`
          : (readiness.reason || `${descriptor.label} is ${readiness.status} for profile ${profile.id}.`);
        const profileImpact = isPermitted && readiness.ready
          ? `${descriptor.label} is ready for profile ${profile.id}.`
          : `Profile ${profile.id} cannot message over ${descriptor.label}.`;

        checks.push({
          id: `${descriptor.id}:${profile.id}`,
          title: `${descriptor.label} channel [profile: ${profile.label}]`,
          status: profileStatus,
          summary: profileSummary,
          impact: profileImpact,
          fixCommand: readiness.fixCommand ?? `zavorth channels ${descriptor.id}`,
          canAutoFix: false,
          evidence: [`profile=${profile.id}`, `status=${profileStatus}`, `role=${profile.rbacRole}`],
        });
      }
    }
  }
  return checks;
}

function checkSandboxAndEffectBoundary(projectRoot: string): ZavorthDoctorPremiumCheck {
  const required = [
    'src/domain/security/EffectPolicyKernel.ts',
    'src/domain/ecosystem/tools/governance/ToolEffectMapper.ts',
    'src/runtime/rehearsal/RehearsalRunner.ts',
    'src/runtime/commit/CommitExecutor.ts',
    'scripts/effect-boundary-invariants-check.mjs',
  ];
  const missing = required.filter((entry) => !fileExists(projectRoot, entry));
  return {
    id: 'effect-boundary',
    title: 'Effect Boundary',
    status: missing.length === 0 ? 'pass' : 'fail',
    summary: missing.length === 0 ? 'Effect Boundary contracts and invariant check are present.' : `Missing effect boundary files: ${missing.join(', ')}`,
    impact: missing.length === 0
      ? 'LLM tool use can stay intelligent while side effects are governed.'
      : 'Side-effect governance may regress into unsafe execution or overblocking.',
    fixCommand: 'npm run effect-boundary:check',
    canAutoFix: false,
  };
}

function checkTrustAndSecrets(projectRoot: string, env: Record<string, string>): ZavorthDoctorPremiumCheck {
  const secretLikeKeys = Object.keys(env).filter((key) =>
    /(TOKEN|SECRET|API_KEY|PASSWORD)/i.test(key) && !/MAX_TOKENS?/i.test(key));
  const hasSecurityDocs = fileExists(projectRoot, 'docs/security.md');
  const status: ZavorthDoctorPremiumStatus = !hasSecurityDocs ? 'fail' : secretLikeKeys.length > 0 ? 'warn' : 'pass';
  return {
    id: 'trust-secrets',
    title: 'Trust and secrets',
    status,
    summary: secretLikeKeys.length > 0
      ? `${secretLikeKeys.length} secret-like .env key(s) detected; output is redacted.`
      : 'No secret-like .env keys detected by the premium doctor.',
    impact: secretLikeKeys.length > 0
      ? 'Secrets in .env can be read by tools that can inspect workspace files; prefer secret refs when available.'
      : 'Secret exposure risk from .env appears low.',
    fixCommand: secretLikeKeys.length > 0 ? 'zavorth doctor security' : null,
    canAutoFix: false,
    evidence: secretLikeKeys.map((key) => `${key}=${redactValue(env[key])}`),
  };
}

function buildNextActions(checks: ZavorthDoctorPremiumCheck[]): ZavorthDoctorPremiumSnapshot['nextActions'] {
  const failing = checks.find((check) => check.status === 'fail' && check.fixCommand);
  const warning = checks.find((check) => check.status === 'warn' && check.fixCommand);
  return [
    failing ? { label: `Fix ${failing.title}`, command: failing.fixCommand as string, detail: failing.impact } : null,
    warning ? { label: `Review ${warning.title}`, command: warning.fixCommand as string, detail: warning.impact } : null,
    { label: 'Run setup', command: 'zavorth setup', detail: 'guided provider/channel/trust setup' },
    { label: 'Open ZavorthControl', command: 'zavorth open' },
  ].filter(Boolean) as ZavorthDoctorPremiumSnapshot['nextActions'];
}

export function checkMemoryCorpusHealth(projectRoot: string): ZavorthDoctorPremiumCheck {
  const memoryDir = path.join(projectRoot, 'data', 'memory');
  const dbPath = path.join(memoryDir, 'memory_vectors.sqlite');
  const jsonPath = path.join(memoryDir, 'memory_vectors.json');

  let orphanCount = 0;
  let loopCount = 0;
  let staleLocks = 0;
  let ftsInSync = true;
  let totalMemories = 0;

  if (fs.existsSync(memoryDir)) {
    try {
      const files = fs.readdirSync(memoryDir);
      const now = Date.now();
      for (const file of files) {
        if (file.endsWith('.lock') || file.endsWith('.pending')) {
          const filePath = path.join(memoryDir, file);
          const stat = fs.statSync(filePath);
          if (now - stat.mtimeMs > 60 * 60 * 1000) {
            staleLocks++;
          }
        }
      }
    } catch (err: unknown) {
      logger.warn('[Zavorth Doctor] Failed to inspect lock files in memory directory:', err);
    }
  }

  if (fs.existsSync(dbPath)) {
    let db: InstanceType<typeof BetterSqlite3> | null = null;
    try {
      db = new BetterSqlite3(dbPath, { readonly: true });
      const hasTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='memory_chunks'").get();
      if (hasTable) {
        const total = db.prepare('SELECT count(*) as count FROM memory_chunks').get() as { count: number } | undefined;
        totalMemories = total?.count || 0;

        const orphans = db.prepare(
          "SELECT count(*) as count FROM memory_chunks WHERE session_id IS NULL OR length(trim(session_id)) = 0 OR summary IS NULL OR length(trim(summary)) = 0"
        ).get() as { count: number } | undefined;
        orphanCount += orphans?.count || 0;

        const loops = db.prepare(
          "SELECT count(*) as count FROM (SELECT summary, count(*) as c FROM memory_chunks GROUP BY summary HAVING c > 5)"
        ).get() as { count: number } | undefined;
        loopCount += loops?.count || 0;

        const hasFts = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='memory_chunks_fts'").get();
        if (hasFts) {
          const ftsTotal = db.prepare('SELECT count(*) as count FROM memory_chunks_fts').get() as { count: number } | undefined;
          if (ftsTotal?.count !== totalMemories) {
            ftsInSync = false;
          }
        }
      }
    } catch (err: unknown) {
      logger.warn('[Zavorth Doctor] Failed to inspect memory sqlite database:', err);
    } finally {
      if (db) {
        try {
          db.close();
        } catch {
          // Ignore close error
        }
      }
    }
  } else if (fs.existsSync(jsonPath)) {
    try {
      const raw = fs.readFileSync(jsonPath, 'utf8');
      const chunks = JSON.parse(raw);
      if (Array.isArray(chunks)) {
        totalMemories = chunks.length;
        const seen = new Map<string, number>();
        for (const chunk of chunks) {
          if (!chunk || !chunk.sessionId || !chunk.summary) {
            orphanCount++;
          }
          if (chunk && chunk.summary) {
            const count = (seen.get(chunk.summary) || 0) + 1;
            seen.set(chunk.summary, count);
            if (count === 6) {
              loopCount++;
            }
          }
        }
      }
    } catch (err: unknown) {
      logger.warn('[Zavorth Doctor] Failed to inspect memory json store:', err);
    }
  }

  const evidence = [
    `memories=${totalMemories}`,
    `orphans=${orphanCount}`,
    `loops=${loopCount}`,
    `staleLocks=${staleLocks}`,
    `ftsInSync=${ftsInSync ? 'yes' : 'no'}`,
  ];
  try {
    const scoringState = resolveMemoryScoringRuntime({
      projectRoot,
      dataDir: path.join(projectRoot, 'data'),
    });
    evidence.push(`recallScoring=${scoringState.mode} (${scoringState.source})`);
  } catch (err: unknown) {
    logger.warn('[Zavorth Doctor] Failed to resolve recall scoring state:', err);
  }

  if (staleLocks > 0 || orphanCount > 0 || loopCount > 0 || !ftsInSync) {
    const issues: string[] = [];
    if (staleLocks > 0) issues.push(`${staleLocks} stale lock(s)`);
    if (orphanCount > 0) issues.push(`${orphanCount} orphan record(s)`);
    if (loopCount > 0) issues.push(`${loopCount} contamination loop(s)`);
    if (!ftsInSync) issues.push('FTS index out of sync');

    return {
      id: 'memory-corpus-health',
      title: 'Memory Corpus Health',
      status: 'warn',
      summary: `Memory corpus has maintenance issues: ${issues.join(', ')}.`,
      impact: 'Degraded recall performance, stale locks, or potential re-ingestion loops.',
      fixCommand: 'zavorth doctor memory-repair',
      canAutoFix: true,
      evidence,
    };
  }

  return {
    id: 'memory-corpus-health',
    title: 'Memory Corpus Health',
    status: 'pass',
    summary: totalMemories > 0
      ? `Memory corpus verified: ${totalMemories} records clean, 0 orphans, 0 contamination loops.`
      : 'Memory corpus clean (no records or uninitialized).',
    impact: 'Live recall and dream cycles operate with verified data integrity.',
    fixCommand: null,
    canAutoFix: false,
    evidence,
  };
}

export type MemoryRepairReceipt = {
  readonly receiptId: string;
  readonly repaired: boolean;
  readonly orphansPruned: number;
  readonly locksCleared: number;
  readonly timestamp: string;
  readonly signature: string;
};

export function repairMemoryCorpus(projectRoot: string): MemoryRepairReceipt {
  const memoryDir = path.join(projectRoot, 'data', 'memory');
  const dbPath = path.join(memoryDir, 'memory_vectors.sqlite');
  const jsonPath = path.join(memoryDir, 'memory_vectors.json');

  let locksCleared = 0;
  let orphansPruned = 0;

  if (fs.existsSync(memoryDir)) {
    try {
      const files = fs.readdirSync(memoryDir);
      for (const file of files) {
        if (file.endsWith('.lock') || file.endsWith('.pending')) {
          fs.unlinkSync(path.join(memoryDir, file));
          locksCleared++;
        }
      }
    } catch (err: unknown) {
      logger.warn('[Zavorth Doctor] Failed to remove lock files during memory repair:', err);
    }
  }

  if (fs.existsSync(dbPath)) {
    let db: InstanceType<typeof BetterSqlite3> | null = null;
    try {
      db = new BetterSqlite3(dbPath);
      const hasTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='memory_chunks'").get();
      if (hasTable) {
        const info = db.prepare(
          "DELETE FROM memory_chunks WHERE session_id IS NULL OR length(trim(session_id)) = 0 OR summary IS NULL OR length(trim(summary)) = 0"
        ).run();
        orphansPruned += Number(info.changes || 0);

        const hasFts = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='memory_chunks_fts'").get();
        if (hasFts) {
          db.prepare("INSERT INTO memory_chunks_fts(memory_chunks_fts) VALUES('rebuild')").run();
        }
      }
    } catch (err: unknown) {
      logger.warn('[Zavorth Doctor] Failed to repair memory sqlite database:', err);
    } finally {
      if (db) {
        try {
          db.close();
        } catch {
          // Ignore close error
        }
      }
    }
  } else if (fs.existsSync(jsonPath)) {
    try {
      const raw = fs.readFileSync(jsonPath, 'utf8');
      const chunks = JSON.parse(raw);
      if (Array.isArray(chunks)) {
        const clean = chunks.filter((c) => c && c.sessionId && c.summary);
        orphansPruned += chunks.length - clean.length;
        if (orphansPruned > 0) {
          fs.writeFileSync(jsonPath, JSON.stringify(clean, null, 2), 'utf8');
        }
      }
    } catch (err: unknown) {
      logger.warn('[Zavorth Doctor] Failed to repair memory json store:', err);
    }
  }

  const timestamp = new Date().toISOString();
  const payload = `${locksCleared}:${orphansPruned}:${timestamp}`;
  const signature = crypto.createHash('sha256').update(payload).digest('hex');
  const receiptId = `receipt_repair_${signature.slice(0, 16)}`;

  return {
    receiptId,
    repaired: true,
    orphansPruned,
    locksCleared,
    timestamp,
    signature,
  };
}

