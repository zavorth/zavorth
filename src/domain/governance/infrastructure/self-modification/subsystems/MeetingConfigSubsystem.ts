import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { logger } from '../../../../../logger.js';
import {
  applyMeetingProviderChange,
  loadMeetingConfigurationFile,
  meetingConfigurationPath,
  meetingProviderCatalog,
  normalizeMeetingConfigurationState,
  saveMeetingConfigurationFile,
  toMeetingRuntimeConfig,
  type MeetingConfigurationState,
  type MeetingProviderConfiguration,
  type MeetingProviderId,
} from '../../../../meeting/MeetingConfiguration.js';
import type { MeetingProviderRuntimeConfig } from '../../../../meeting/CanonicalMeetingRuntime.js';
import { getSharedMeetingRuntime } from '../../../../meeting/PluginMeetingAdapterHost.js';

export interface MeetingConfigSubsystemOptions {
  readonly projectRoot?: string;
  readonly persistencePath?: string;
  readonly initialState?: MeetingConfigurationState;
  /** Applies a governed provider selection to the shared Meeting runtime. */
  readonly configureRuntime?: (
    providerId: MeetingProviderId,
    config: MeetingProviderRuntimeConfig,
  ) => void | Promise<void>;
  /** Read-only readiness projection used by `describe` and `healthcheck`. */
  readonly readiness?: (state: MeetingConfigurationState) => {
    readonly ready: boolean;
    readonly message: string;
  };
}

/**
 * Governed Meeting configuration. It stores provider identifiers and
 * non-secret preferences only; API keys belong to the `providers` subsystem.
 * Joining and leaving remain operational tool actions, not configuration.
 */
export class MeetingConfigSubsystem implements SelfConfigSubsystem {
  public readonly id = 'meeting';
  public readonly sensitivity = 'critical' as const;

  private readonly projectRoot: string;
  private readonly persistencePath: string;
  private readonly configureRuntime: NonNullable<MeetingConfigSubsystemOptions['configureRuntime']>;
  private readonly readiness?: MeetingConfigSubsystemOptions['readiness'];
  private state: MeetingConfigurationState;

  constructor(options?: MeetingConfigSubsystemOptions) {
    this.projectRoot = path.resolve(options?.projectRoot || process.cwd());
    this.persistencePath = options?.persistencePath || meetingConfigurationPath(this.projectRoot);
    this.readiness = options?.readiness;
    this.configureRuntime = options?.configureRuntime || ((providerId, config) => {
      getSharedMeetingRuntime(this.projectRoot).configureProvider(providerId, config);
    });

    if (options?.initialState) {
      const validation = normalizeMeetingConfigurationState(options.initialState);
      if (validation.ok === false) {
        throw new Error(`Invalid initial Meeting configuration: ${validation.errors.join('; ')}`);
      }
      this.state = validation.state;
    } else {
      this.state = loadMeetingConfigurationFile(this.persistencePath);
    }
  }

  public describe(): SelfConfigDescription {
    const providers = Object.values(this.state.providers).map((config) => this.describeProvider(config));
    const readiness = this.readinessProjection();

    return {
      summary:
        'Configures Meeting provider selection, default mode, voice/STT/TTS provider identifiers, guest identity, and browser profile preferences. Credentials stay in the providers subsystem; joining and leaving are operational meeting actions.',
      state: {
        version: this.state.version,
        configuredProviders: providers.length,
        providers,
        availableProviders: meetingProviderCatalog().map((profile) => ({
          providerId: profile.id,
          label: profile.label,
          hosts: [...profile.hosts],
          capabilityId: `meeting.${profile.id}.runtime`,
        })),
        readiness,
      },
      changeSchema: {
        type: 'object',
        required: ['operation', 'providerId'],
        properties: {
          operation: {
            type: 'string',
            enum: ['set', 'remove'],
            description: 'Set or clear one Meeting provider selection.',
          },
          providerId: {
            type: 'string',
            enum: meetingProviderCatalog().map((profile) => profile.id),
            description: 'Installed Meeting provider to configure.',
          },
          mode: {
            type: 'string',
            enum: ['agent', 'bidi', 'transcribe'],
            description: 'Default participation mode for this provider.',
          },
          voiceProvider: {
            type: 'string',
            description: 'Realtime voice provider identifier for bidi mode. Empty string clears it.',
          },
          transcriptionProvider: {
            type: 'string',
            description: 'Streaming STT provider identifier for agent mode. Empty string clears it.',
          },
          ttsProvider: {
            type: 'string',
            description: 'TTS provider identifier for agent replies. Empty string clears it.',
          },
          toolPolicy: {
            type: 'string',
            enum: ['safe-read-only', 'owner', 'none'],
            description: 'Tool scope available to the Meeting agent. Empty string clears it.',
          },
          guestName: {
            type: 'string',
            description: 'Guest display name used when the meeting asks for one.',
          },
          autoJoin: {
            type: 'boolean',
            description: 'Whether the runtime may click the join control after admission.',
          },
          headless: {
            type: 'boolean',
            description: 'Whether the Meeting browser starts headless.',
          },
          profileDirectory: {
            type: 'string',
            description: 'Isolated browser profile directory. Relative paths resolve from the workspace.',
          },
          navigationTimeoutMs: {
            type: 'integer',
            minimum: 1_000,
            maximum: 600_000,
            description: 'Navigation timeout for the provider page.',
          },
          joinTimeoutMs: {
            type: 'integer',
            minimum: 1_000,
            maximum: 600_000,
            description: 'Admission timeout for the provider page.',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const result = applyMeetingProviderChange(this.state, change);
    return result.ok === false ? { ok: false, errors: [...result.errors] } : { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const previous = this.state;
    const result = applyMeetingProviderChange(previous, change);
    if (result.ok === false) {
      throw new Error(`Validation failed: ${result.errors.join('; ')}`);
    }

    saveMeetingConfigurationFile(this.persistencePath, result.state);
    this.state = result.state;

    if (result.operation === 'set' && result.config) {
      try {
        await this.configureRuntime(
          result.providerId,
          toMeetingRuntimeConfig(result.config, this.projectRoot),
        );
      } catch (error: unknown) {
        this.state = previous;
        saveMeetingConfigurationFile(this.persistencePath, previous);
        throw error;
      }
    } else if (result.operation === 'remove' && result.removed) {
      try {
        // Clearing the override returns the provider to plugin/runtime defaults
        // instead of leaving a stale in-memory selection after removal.
        await this.configureRuntime(result.providerId, {});
      } catch (error: unknown) {
        this.state = previous;
        saveMeetingConfigurationFile(this.persistencePath, previous);
        throw error;
      }
    }

    logger.info('[MeetingConfigSubsystem] Updated Meeting configuration', {
      providerId: result.providerId,
      operation: result.operation,
      removed: result.removed === true,
      mode: result.config?.mode,
      voiceProvider: result.config?.voiceProvider,
      transcriptionProvider: result.config?.transcriptionProvider,
      ttsProvider: result.config?.ttsProvider,
    });

    return {
      success: true,
      providerId: result.providerId,
      operation: result.operation,
      ...(result.removed !== undefined ? { removed: result.removed } : {}),
      ...(result.config ? { config: this.describeProvider(result.config) } : {}),
    };
  }

  public snapshot(): Record<string, unknown> {
    return {
      version: this.state.version,
      providers: cloneProviders(this.state.providers),
    };
  }

  public async restore(snapshot: Record<string, unknown>): Promise<void> {
    const validation = normalizeMeetingConfigurationState(snapshot);
    if (validation.ok === false) {
      throw new Error(`Invalid Meeting snapshot: ${validation.errors.join('; ')}`);
    }
    const previous = this.state;
    saveMeetingConfigurationFile(this.persistencePath, validation.state);
    this.state = validation.state;

    try {
      for (const providerId of Object.keys(previous.providers)) {
        if (!validation.state.providers[providerId]) {
          await this.configureRuntime(providerId as MeetingProviderId, {});
        }
      }
      for (const config of Object.values(validation.state.providers)) {
        await this.configureRuntime(config.providerId, toMeetingRuntimeConfig(config, this.projectRoot));
      }
    } catch (error: unknown) {
      this.state = previous;
      saveMeetingConfigurationFile(this.persistencePath, previous);
      throw error;
    }
  }

  public healthcheck(): boolean {
    const readiness = this.readinessProjection();
    return readiness ? readiness.ready : true;
  }

  private describeProvider(config: MeetingProviderConfiguration): Record<string, unknown> {
    const profile = meetingProviderCatalog().find((candidate) => candidate.id === config.providerId);
    return {
      providerId: config.providerId,
      label: profile?.label || config.providerId,
      mode: config.mode,
      voiceProvider: config.voiceProvider || null,
      transcriptionProvider: config.transcriptionProvider || null,
      ttsProvider: config.ttsProvider || null,
      toolPolicy: config.toolPolicy || 'safe-read-only',
      guestName: config.guestName || null,
      autoJoin: config.autoJoin ?? true,
      headless: config.headless ?? false,
      profileDirectory: config.profileDirectory || null,
      navigationTimeoutMs: config.navigationTimeoutMs || null,
      joinTimeoutMs: config.joinTimeoutMs || null,
    };
  }

  private readinessProjection(): { readonly ready: boolean; readonly message: string } | null {
    if (!this.readiness) return null;
    try {
      return this.readiness(this.state);
    } catch (error: unknown) {
      logger.warn('[MeetingConfigSubsystem] Meeting readiness projection failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        ready: false,
        message: 'Meeting readiness could not be evaluated; configuration remains persisted.',
      };
    }
  }
}

function cloneProviders(
  providers: Readonly<Record<string, MeetingProviderConfiguration>>,
): Record<string, MeetingProviderConfiguration> {
  return Object.fromEntries(
    Object.entries(providers).map(([key, value]) => [key, { ...value }]),
  );
}
