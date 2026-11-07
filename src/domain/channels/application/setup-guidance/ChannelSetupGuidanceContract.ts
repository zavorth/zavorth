/**
 * Channel setup guidance contract.
 *
 * Each channel adapter DECLARES its own setup guidance (env vars, apply
 * summary, next steps, prepare checklist, action hints) at registration
 * time. Central services consult the declaration and never name a
 * channel — a new channel works with zero changes to central services.
 */

import { connectorCredentials, secrets } from '@zavorth/config/credentials.js';
import type { PlatformReadiness, PlatformTransport } from '../../../../contracts/core/PlatformContract.js';

/** Default applied when a per-mode declaration does not cover the mode. */
export const CHANNEL_SETUP_WILDCARD_MODE = '*';

/** Fallback default written when neither the input field nor env resolve. */
export type ChannelSetupEnvVarFallback = string | ((projectRoot: string) => string);

export type ChannelSetupEnvVar = {
  /** Env var key, e.g. 'TELEGRAM_BOT_TOKEN'. */
  key: string;
  /** Input field name whose value fills the env var. */
  inputField?: string;
  /** Existing env var used as fallback when the input field is empty. */
  envFallback?: string;
  /** Additional env vars consulted in order after envFallback. */
  extraEnvFallbacks?: string[];
  /** Transport modes this env var is written in; omit for all modes. */
  modes?: string[];
  /** Transport modes where inputField is consulted; omit for all modes. */
  inputModes?: string[];
  /** Static value written verbatim (input and env are ignored). */
  value?: string;
  /** Static value chosen by transport mode ('*' fallback). */
  valuePerMode?: Partial<Record<string, string>>;
  /** Fallback written when input and env resolve empty. */
  fallback?: ChannelSetupEnvVarFallback;
  /** Per-mode fallback written when input and env resolve empty ('*' fallback). */
  fallbackPerMode?: Partial<Record<string, ChannelSetupEnvVarFallback>>;
  /**
   * Channel-declared resolver for channel-specific value semantics
   * (e.g. bridge secret file path normalization). Lives in the channel's
   * own declaration file so central services stay generic.
   */
  resolveValue?: (input: { projectRoot: string; values: Record<string, unknown> }) => string;
};

/** Operator action hint copy, variant by channel readiness. */
export type ChannelSetupActionHintVariant = {
  /** Copy when the channel reports readiness 'ready'. */
  ready?: string;
  /** Copy for any other readiness. */
  fallback?: string;
};

export type ChannelSetupGuidance = {
  /** Canonical channel id, e.g. 'telegram'. */
  channelId: string;
  /** Transport modes this channel supports, e.g. ['native', 'bridge']. */
  modes?: string[];
  /** Env vars written to the .env file during setup. */
  envVars: ChannelSetupEnvVar[];
  /** Operator-facing summary copy per transport mode. */
  applySummary?: Partial<Record<string, string>>;
  /** Operator-facing next-step copy per transport mode. */
  nextSteps?: Partial<Record<string, string[]>>;
  /** Operator-facing prepare checklist per resolved variant key ('*' fallback). */
  prepareChecklist?: Partial<Record<string, string[]>>;
  /**
   * Channel-declared checklist variant resolution (transport plus channel
   * note heuristics). Returns the prepareChecklist key to consult.
   */
  resolvePrepareChecklistKey?: (input: { transport: string; notes: string[] }) => string;
  /** Operator-facing action hint per transport ('*' fallback), readiness-variant. */
  actionHint?: Partial<Record<string, ChannelSetupActionHintVariant>>;
  /**
   * Declares that this channel's integration-hub probe runs through the
   * channel provider doctor instead of a transport-specific probe.
   */
  channelProviderProbe?: boolean;
  /**
   * Channel-declared probe checked target (integration hub). Receives the
   * doctor-resolved transport mode and the report fallback target; returns
   * the checked target or null to keep the fallback.
   */
  resolveProbeCheckedTarget?: (input: {
    mode: string;
    fallbackTarget: string | null;
  }) => string | null;
  /**
   * Channel-declared runtime readiness predicate consulted by the
   * integration hub doctor (own credentials, transport, and policy).
   */
  isRuntimeReady?: () => boolean;
};

export function getChannelSetupEnvVarValue(
  guidance: ChannelSetupGuidance | null | undefined,
  key: string,
  values: Record<string, unknown> = {},
  readEnv: (name: string) => string | undefined = (name) =>
    connectorCredentials.get(name) ?? secrets.get(name),
  projectRoot = '',
  mode = '',
): string {
  const declaration = guidance?.envVars.find((entry) => entry.key === key);
  if (!declaration) return '';
  if (mode && declaration.modes && !declaration.modes.includes(mode)) return '';
  if (declaration.resolveValue) {
    return declaration.resolveValue({ projectRoot, values });
  }
  if (declaration.value !== undefined) {
    return declaration.value;
  }
  if (declaration.valuePerMode) {
    const declared = declaration.valuePerMode[mode] ?? declaration.valuePerMode[CHANNEL_SETUP_WILDCARD_MODE];
    if (declared !== undefined) return declared;
  }
  if (declaration.inputField && (!declaration.inputModes || declaration.inputModes.includes(mode))) {
    const fromInput = String(values[declaration.inputField] ?? '').trim();
    if (fromInput) return fromInput;
  }
  const envFallbacks = [declaration.envFallback, ...(declaration.extraEnvFallbacks ?? [])];
  for (const fallbackKey of envFallbacks) {
    if (!fallbackKey) continue;
    const fromEnv = readEnv(fallbackKey);
    if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  }
  const fallback = declaration.fallbackPerMode?.[mode]
    ?? declaration.fallbackPerMode?.[CHANNEL_SETUP_WILDCARD_MODE]
    ?? declaration.fallback;
  if (fallback !== undefined) {
    return typeof fallback === 'function' ? fallback(projectRoot) : fallback;
  }
  return '';
}

export function getChannelSetupSummary(
  guidance: ChannelSetupGuidance | null | undefined,
  mode: string | null | undefined,
): string | null {
  if (!guidance?.applySummary) return null;
  if (mode) {
    const declared = guidance.applySummary[mode];
    if (declared) return declared;
  }
  return guidance.applySummary[CHANNEL_SETUP_WILDCARD_MODE] ?? null;
}

export function getChannelSetupNextSteps(
  guidance: ChannelSetupGuidance | null | undefined,
  mode: string | null | undefined,
): string[] {
  if (!guidance?.nextSteps) return [];
  if (mode) {
    const declared = guidance.nextSteps[mode];
    if (declared) return [...declared];
  }
  return [...(guidance.nextSteps[CHANNEL_SETUP_WILDCARD_MODE] ?? [])];
}

export function getChannelSetupPrepareChecklist(
  guidance: ChannelSetupGuidance | null | undefined,
  input: { transport: PlatformTransport | string | null | undefined; notes?: string[] },
): string[] {
  if (!guidance?.prepareChecklist) return [];
  const transport = String(input.transport || '');
  const notes = Array.isArray(input.notes) ? input.notes : [];
  const key = guidance.resolvePrepareChecklistKey
    ? guidance.resolvePrepareChecklistKey({ transport, notes })
    : transport;
  const declared = guidance.prepareChecklist[key] ?? guidance.prepareChecklist[CHANNEL_SETUP_WILDCARD_MODE];
  return declared ? [...declared] : [];
}

export function getChannelSetupActionHint(
  guidance: ChannelSetupGuidance | null | undefined,
  transport: PlatformTransport | string | null | undefined,
  readiness: PlatformReadiness | string | null | undefined,
): string | null {
  if (!guidance?.actionHint) return null;
  const variant = guidance.actionHint[String(transport || '')] ?? guidance.actionHint[CHANNEL_SETUP_WILDCARD_MODE];
  if (!variant) return null;
  if (readiness === 'ready') {
    return variant.ready ?? variant.fallback ?? null;
  }
  return variant.fallback ?? variant.ready ?? null;
}
