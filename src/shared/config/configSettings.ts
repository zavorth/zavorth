import { CONTRACTS } from '../../contracts/registry.js';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ConfigAuditLedger } from './configAuditLedger.js';
import { ConfigWatchService } from './configWatch.js';
import { ConfigAutonomyStore } from './configApplyAutonomy.js';
import { sharedGovernanceMetrics } from '../../domain/observability/governanceMetrics.js';
import { normalizeText } from '../../domain/execution/infrastructure/actions/ZavorthActionHandlersCore.js';

/**
 * Declarative registry of conversationally-manageable settings.
 *
 * One entry per setting: canonical Zod schema, sensitivity, LLM-facing
 * description, reader and writer. No language matching anywhere — the LLM
 * translates the operator's request into { setting, value } using the
 * description; the registry validates and persists.
 *
 * Adding a setting is one entry in CONFIG_SETTINGS_REGISTRY. Nothing else.
 */

export const CONFIG_SETTINGS_CONTRACT_VERSION = CONTRACTS.CONFIG_SETTINGS;

export const CONFIG_SENSITIVITY_LEVELS = ['normal', 'sensitive'] as const;

export type ConfigSettingSensitivity = (typeof CONFIG_SENSITIVITY_LEVELS)[number];

export type ConfigSettingDefinition<T extends z.ZodTypeAny = z.ZodTypeAny> = {
  id: string;
  /** Where the value lives in cli-config.json. */
  configPath: [section: string, key: string];
  defaultValue: unknown;
  schema: T;
  sensitivity: ConfigSettingSensitivity;
  /** What the LLM reads to translate natural language into { setting, value }. */
  description: string;
  read: (root: string) => unknown;
  write: (root: string, value: z.infer<T>) => void;
};

const setArgsSchema = z.object({
  setting: z.string().min(1).max(120),
  value: z.unknown(),
});

export type ConfigSettingSetArgs = z.infer<typeof setArgsSchema>;

function readTrustField(root: string, key: string): unknown {
  const file = path.join(root, '.zavorth', 'cli-config.json');
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const trust = (parsed as Record<string, unknown>).trust;
      if (trust && typeof trust === 'object' && !Array.isArray(trust)) {
        return (trust as Record<string, unknown>)[key];
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function writeTrustField(root: string, key: string, value: unknown): void {
  const file = path.join(root, '.zavorth', 'cli-config.json');
  let config: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      config = parsed as Record<string, unknown>;
    }
  } catch {
    config = {};
  }
  const trust = (trustIsObject(config.trust)
    ? { ...(config.trust as Record<string, unknown>) }
    : {}) as Record<string, unknown>;
  trust[key] = value;
  config.trust = trust;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}

function trustIsObject(value: unknown): boolean {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/**
 * The registry. Each entry is the single source of truth for one setting:
 * schema (validation), sensitivity (governance), description (LLM contract),
 * read (status) and write (apply + audit + metrics are handled here once).
 */
export const CONFIG_SETTINGS_REGISTRY: Array<ConfigSettingDefinition<z.ZodTypeAny>> = [
  {
    id: 'trust.sandboxDefault',
    configPath: ['trust', 'sandboxDefault'],
    defaultValue: 'copy',
    schema: z.enum(['copy', 'worktree', 'auto']),
    sensitivity: 'normal',
    description: 'How workspace rehearsals are provisioned: "copy" duplicates the project folder (safe default, slower), "worktree" uses an instant git worktree, "auto" lets the runtime decide per run.',
    read: (root) => readTrustField(root, 'sandboxDefault'),
    write: (root, value) => writeTrustField(root, 'sandboxDefault', value),
  },
  {
    id: 'trust.executionSandbox',
    configPath: ['trust', 'executionSandbox'],
    defaultValue: 'auto',
    schema: z.enum(['auto', 'local-copy', 'container', 'microvm']),
    sensitivity: 'normal',
    description: 'Where potentially risky commands execute: "local-copy" on the host inside an isolated folder copy, "container" inside an isolated Docker container, "microvm" inside a Firecracker microVM (maximum isolation), "auto" decides per risk.',
    read: (root) => readTrustField(root, 'executionSandbox'),
    write: (root, value) => writeTrustField(root, 'executionSandbox', value),
  },
  {
    id: 'trust.approvalMode',
    configPath: ['trust', 'approvalMode'],
    defaultValue: 'manual',
    schema: z.enum(['manual', 'smart', 'off']),
    sensitivity: 'sensitive',
    description: 'How approvals are requested before risky actions: "manual" asks for everything, "smart" asks only for sensitive categories, "off" proceeds with receipts only. Sensitive: the operator authorizes via out-of-band approval token or active autonomy window.',
    read: (root) => readTrustField(root, 'approvalMode'),
    write: (root, value) => writeTrustField(root, 'approvalMode', value),
  },
  {
    id: 'trust.redactSecrets',
    configPath: ['trust', 'redactSecrets'],
    defaultValue: true,
    schema: z.boolean(),
    sensitivity: 'sensitive',
    description: 'Whether secrets are redacted from logs, receipts and model context. Sensitive: the operator authorizes via out-of-band approval token or active autonomy window. Disabling this weakens privacy.',
    read: (root) => readTrustField(root, 'redactSecrets'),
    write: (root, value) => writeTrustField(root, 'redactSecrets', value),
  },
];

export function findConfigSetting(id: string): ConfigSettingDefinition | null {
  const normalized = normalizeText(id).trim().toLowerCase();
  return CONFIG_SETTINGS_REGISTRY.find((entry) => entry.id.toLowerCase() === normalized) || null;
}

function acceptedValuesOf(schema: z.ZodTypeAny): string {
  const options = (schema as unknown as { options?: readonly unknown[] }).options;
  return Array.isArray(options)
    ? options.map((option) => String(option)).join(' | ')
    : 'schema-validated value';
}

export function configSettingsSchemaForLlm(): Array<{ id: string; sensitivity: ConfigSettingSensitivity; description: string; acceptedValues: string }> {
  return CONFIG_SETTINGS_REGISTRY.map((entry) => ({
    id: entry.id,
    sensitivity: entry.sensitivity,
    description: entry.description,
    acceptedValues: acceptedValuesOf(entry.schema),
  }));
}

export type ConfigSettingWriteOutcome = {
  ok: boolean;
  status: 'applied' | 'blocked' | 'invalid';
  rule: string;
  reasons: string[];
  settingId: string | null;
  previousValue: unknown;
  newValue: unknown;
};

/**
 * Single governed write path for every registered setting. Validation,
 * sensitivity, audit ledger, external-change watch and metrics are handled
 * here once — handlers only translate intent into (setting, value).
 */
export function writeConfigSetting(input: {
  root: string;
  settingId: string;
  value: unknown;
  channel: 'conversation' | 'cli' | 'dashboard' | 'api' | 'system';
  origin: 'operator' | 'agent' | 'system';
  actorId?: string | null;
  sourceSurface?: string | null;
  confirmationToken?: string | null;
  approvalTicketId?: string | null;
}): ConfigSettingWriteOutcome {
  const definition = findConfigSetting(input.settingId);
  if (!definition) {
    return {
      ok: false,
      status: 'invalid',
      rule: 'config-setting/unknown',
      reasons: [`Unknown setting "${input.settingId}". Known settings: ${CONFIG_SETTINGS_REGISTRY.map((entry) => entry.id).join(', ')}.`],
      settingId: null,
      previousValue: null,
      newValue: null,
    };
  }
  const parsed = definition.schema.safeParse(input.value);
  if (!parsed.success) {
    return {
      ok: false,
      status: 'invalid',
      rule: 'config-setting/invalid-value',
      reasons: [`Invalid value for ${definition.id}: ${parsed.error.issues.map((issue) => issue.message).join('; ')}.`, `Accepted: ${acceptedValuesOf(definition.schema)}.`],
      settingId: definition.id,
      previousValue: definition.read(input.root),
      newValue: input.value,
    };
  }

  const previousValue = definition.read(input.root);
  const field = definition.id;
  const audit = new ConfigAuditLedger({ projectRoot: input.root });
  const watch = new ConfigWatchService({ projectRoot: input.root });
  const _drift = watch.detectAndRecordExternalChange({
    ledger: audit,
    actorId: input.actorId || null,
    sourceSurface: input.sourceSurface || null,
  });

  const autonomyActive = definition.sensitivity === 'sensitive'
    && input.channel === 'conversation'
    && new ConfigAutonomyStore({ projectRoot: input.root }).isActive();
  if (definition.sensitivity === 'sensitive' && input.channel === 'conversation' && !input.approvalTicketId && !autonomyActive) {
    return {
      ok: false,
      status: 'blocked',
      rule: 'config-setting/sensitive-requires-out-of-band',
      reasons: [
        `${field} is sensitive: conversational writes require an out-of-band approval ticket.`,
        'Ask with requestApprovalTicket, or run zavorth config allow-agent-apply for a time-boxed autonomy window.',
      ],
      settingId: definition.id,
      previousValue,
      newValue: parsed.data,
    };
  }

  definition.write(input.root, parsed.data);
  watch.markWritten();
  audit.append({
    eventType: 'config.set',
    field,
    previousValue: previousValue == null ? null : String(previousValue),
    newValue: String(parsed.data),
    channel: input.channel,
    actorId: input.actorId || null,
    sourceSurface: input.sourceSurface || null,
    origin: input.origin,
    approvalTicketId: input.approvalTicketId || null,
    reason: autonomyActive
      ? 'Sensitivity: sensitive; applied under the operator agent-apply autonomy window.'
      : `Sensitivity: ${definition.sensitivity}.`,
  });
  sharedGovernanceMetrics().recordConfigWrite({ channel: input.channel, origin: input.origin });

  return {
    ok: true,
    status: 'applied',
    rule: 'config-setting/applied',
    reasons: [`${field} = ${String(parsed.data)} (sensitivity: ${definition.sensitivity}).`],
    settingId: definition.id,
    previousValue,
    newValue: parsed.data,
  };
}
