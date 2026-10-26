import crypto from 'crypto';
import path from 'path';
import { config } from '../../../../shared/config/index.js';
import {
  upsertEnvFileValues,
} from './ChannelSetupGuideEnvSupport.js';
import type {
  ChannelSetupApplyInput,
  ChannelSetupApplyResult,
  ChannelSetupChannelId,
  ChannelSetupMode,
} from '../../domain/ChannelSetupGuideTypes.js';
import { normalizeChannelId as normalizeCanonicalChannelId } from '../../domain/normalizeChannelId.js';
import { getChannelSetupGuidanceRegistry } from '../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import {
  getChannelSetupEnvVarValue,
  getChannelSetupNextSteps,
  getChannelSetupSummary,
} from '../../application/setup-guidance/ChannelSetupGuidanceContract.js';
import type { ChannelSetupGuidance } from '../../application/setup-guidance/ChannelSetupGuidanceContract.js';

type ApplyChannelSetupInput = {
  envFilePath: string;
  projectRoot: string;
  input: ChannelSetupApplyInput;
  existsSync: typeof import('fs').existsSync;
  readFileSync: typeof import('fs').readFileSync;
  writeFileSync: typeof import('fs').writeFileSync;
  mkdirSync: typeof import('fs').mkdirSync;
};

export function applyChannelSetup({
  envFilePath,
  projectRoot,
  input,
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
}: ApplyChannelSetupInput): ChannelSetupApplyResult {
  const channelId = normalizeChannelId(input.channelId);
  const guidance = getChannelSetupGuidanceRegistry().get(channelId);
  const mode = normalizeMode(input.mode, guidance);
  const values = input.values || {};

  const envValues = buildEnvValues(projectRoot, channelId, mode, values, guidance);
  const envKeysWritten = upsertEnvFileValues(envFilePath, envValues, {
    existsSync,
    readFileSync,
    writeFileSync,
    mkdirSync,
  });
  const filesTouched = [envFilePath];
  filesTouched.push(...ensureFilesystemScaffolding({
    channelId,
    mode,
    values,
    envValues,
    projectRoot,
    existsSync,
    writeFileSync,
    mkdirSync,
  }));

  return {
    channelId,
    mode,
    summary: buildApplySummary(mode, guidance),
    envKeysWritten,
    filesTouched: Array.from(new Set(filesTouched)),
    nextSteps: buildNextSteps(mode, guidance),
  };
}

function buildEnvValues(
  projectRoot: string,
  channelId: ChannelSetupChannelId,
  mode: ChannelSetupMode,
  values: Record<string, string | undefined>,
  guidance: ChannelSetupGuidance | null,
): Record<string, string | undefined> {
  if (!guidance) {
    throw new Error(`Unsupported channel: ${channelId}.`);
  }
  const envValues: Record<string, string | undefined> = {};
  for (const declaration of guidance.envVars) {
    if (declaration.modes && !declaration.modes.includes(mode)) {
      continue;
    }
    envValues[declaration.key] = getChannelSetupEnvVarValue(
      guidance,
      declaration.key,
      values,
      undefined,
      projectRoot,
      mode,
    );
  }
  return envValues;
}

function ensureFilesystemScaffolding(input: {
  channelId: ChannelSetupChannelId;
  mode: ChannelSetupMode;
  values: Record<string, string | undefined>;
  envValues: Record<string, string | undefined>;
  projectRoot: string;
  existsSync: typeof import('fs').existsSync;
  writeFileSync: typeof import('fs').writeFileSync;
  mkdirSync: typeof import('fs').mkdirSync;
}): string[] {
  const {
    channelId,
    mode,
    values,
    envValues,
    projectRoot,
    existsSync,
    writeFileSync,
    mkdirSync,
  } = input;
  const touched: string[] = [];

  if (channelId === 'discord' && mode === 'bridge') {
    const secretFile = String(envValues['DISCORD_BRIDGE_SECRET_FILE'] || '').trim();
    mkdirSync(path.dirname(secretFile), { recursive: true });
    touched.push(path.dirname(secretFile));
    if (!existsSync(secretFile)) {
      const secret = String(values.bridgeSecret || '').trim() || crypto.randomBytes(24).toString('hex');
      writeFileSync(secretFile, `${secret}\n`, 'utf8');
      touched.push(secretFile);
    }
  }

  if (channelId === 'slack') {
    const outboxDir = String(values.outboxDir || config.slackOutboxDir || '').trim();
    const statusDir = path.dirname(String(values.statusFile || config.slackStatusFile || '').trim());
    if (outboxDir) {
      mkdirSync(outboxDir, { recursive: true });
      touched.push(outboxDir);
    }
    if (statusDir) {
      mkdirSync(statusDir, { recursive: true });
      touched.push(statusDir);
    }
  }

  if (channelId === 'whatsapp') {
    const outboxDir = String(values.outboxDir || config.whatsappOutboxDir || '').trim();
    const statusDir = path.dirname(String(values.statusFile || config.whatsappStatusFile || '').trim());
    if (outboxDir) {
      mkdirSync(outboxDir, { recursive: true });
      touched.push(outboxDir);
    }
    if (statusDir) {
      mkdirSync(statusDir, { recursive: true });
      touched.push(statusDir);
    }
    if (mode === 'baileys') {
      const sessionDir = pickValue(values.sessionDir, process.env.WHATSAPP_SESSION_DIR, path.resolve(projectRoot, 'data', 'whatsapp-session'));
      if (sessionDir) {
        mkdirSync(sessionDir, { recursive: true });
        touched.push(sessionDir);
      }
    }
  }

  if (channelId === 'instagram') {
    const outboxDir = String(values.outboxDir || config.instagramOutboxDir || '').trim();
    const statusDir = path.dirname(String(values.statusFile || config.instagramStatusFile || '').trim());
    if (outboxDir) {
      mkdirSync(outboxDir, { recursive: true });
      touched.push(outboxDir);
    }
    if (statusDir) {
      mkdirSync(statusDir, { recursive: true });
      touched.push(statusDir);
    }
  }

  if (channelId === 'signal' || channelId === 'imessage' || channelId === 'email') {
    const outboxDir = String(
      values.outboxDir
      || process.env[`${channelId.toUpperCase()}_OUTBOX_DIR`]
      || path.resolve(projectRoot, 'data', `${channelId}-bridge`, 'outbox'),
    ).trim();
    const statusFile = String(
      values.statusFile
      || process.env[`${channelId.toUpperCase()}_STATUS_FILE`]
      || path.resolve(projectRoot, 'data', 'runtime', `${channelId}-bridge-status.json`),
    ).trim();
    if (outboxDir) {
      mkdirSync(outboxDir, { recursive: true });
      touched.push(outboxDir);
    }
    if (statusFile) {
      mkdirSync(path.dirname(statusFile), { recursive: true });
      touched.push(path.dirname(statusFile));
    }
  }

  if (channelId === 'teams') {
    const statusFile = String(values.statusFile || process.env.TEAMS_STATUS_FILE || path.resolve(projectRoot, 'data', 'runtime', 'teams-status.json')).trim();
    if (statusFile) {
      mkdirSync(path.dirname(statusFile), { recursive: true });
      touched.push(path.dirname(statusFile));
    }
  }

  return touched;
}

function buildApplySummary(mode: ChannelSetupMode, guidance: ChannelSetupGuidance | null): string {
  return getChannelSetupSummary(guidance, mode) ?? 'Channel prepared.';
}

function buildNextSteps(mode: ChannelSetupMode, guidance: ChannelSetupGuidance | null): string[] {
  return getChannelSetupNextSteps(guidance, mode);
}

function pickValue(...candidates: Array<string | undefined | null>): string {
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null) {
      return String(candidate);
    }
  }
  return '';
}

function normalizeChannelId(value: string | null | undefined): ChannelSetupChannelId {
  const normalized = normalizeCanonicalChannelId(value);
  if (getChannelSetupGuidanceRegistry().has(normalized)) {
    return normalized as ChannelSetupChannelId;
  }
  throw new Error(`Unsupported channel: ${value}.`);
}

function normalizeMode(value: string | null | undefined, guidance: ChannelSetupGuidance | null): ChannelSetupMode {
  const normalized = String(value || '').trim().toLowerCase();
  if (guidance?.modes?.includes(normalized)) {
    return normalized as ChannelSetupMode;
  }
  throw new Error(`Unsupported channel mode: ${value}.`);
}
