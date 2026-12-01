import type { MeetingParticipationReadiness } from './MeetingParticipationContract.js';

interface ConfiguredMeetingProvider {
  readonly id: string;
  hasCredentials(config: Readonly<Record<string, unknown>>): boolean;
  validateConfig?(config: Readonly<Record<string, unknown>>): string | undefined;
}

export function configuredMeetingProviderReadiness(
  provider: ConfiguredMeetingProvider,
  config: Readonly<Record<string, unknown>>,
): MeetingParticipationReadiness {
  const configurationError = provider.validateConfig?.(config);
  if (configurationError) {
    return { ready: false, code: 'realtime_unavailable', message: configurationError };
  }
  if (!provider.hasCredentials(config)) {
    return {
      ready: false,
      code: 'realtime_credentials_required',
      message: provider.id === 'openai'
        ? 'Configure OPENAI_API_KEY or an explicit provider apiKey. Credentials are never included in Meeting status or transcripts.'
        : `Configure credentials for the ${provider.id} provider.`,
    };
  }
  return {
    ready: true,
    message: `The ${provider.id} provider is configured. A real Meeting join must still verify its session and isolated browser audio.`,
  };
}
