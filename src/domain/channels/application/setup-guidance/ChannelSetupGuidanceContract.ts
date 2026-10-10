/**
 * Channel setup guidance contract.
 *
 * Each channel adapter DECLARES its own setup guidance (env vars, apply
 * summary, next steps) at registration time. Central services consult the
 * declaration and never name a channel — a new channel works with zero
 * changes to central services.
 */

export type ChannelSetupEnvVar = {
  /** Env var key, e.g. 'TELEGRAM_BOT_TOKEN'. */
  key: string;
  /** Input field name whose value fills the env var. */
  inputField?: string;
  /** Existing env var used as fallback when the input field is empty. */
  envFallback?: string;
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
};

export function getChannelSetupEnvVarValue(
  guidance: ChannelSetupGuidance | null | undefined,
  key: string,
  values: Record<string, unknown> = {},
  readEnv: (name: string) => string | undefined = (name) => process.env[name],
): string {
  if (!guidance) return '';
  const declaration = guidance.envVars.find((entry) => entry.key === key);
  if (!declaration) return '';
  if (declaration.inputField) {
    const fromInput = String(values[declaration.inputField] ?? '').trim();
    if (fromInput) return fromInput;
  }
  if (declaration.envFallback) {
    const fromEnv = readEnv(declaration.envFallback);
    if (fromEnv && fromEnv.trim()) return fromEnv.trim();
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
  return guidance.applySummary['*'] ?? null;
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
  return [...(guidance.nextSteps['*'] ?? [])];
}
