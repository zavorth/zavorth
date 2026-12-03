import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import type { CanonicalMeetingBrowserRuntime } from '../../../domain/meeting/CanonicalMeetingRuntime.js';
import type { CanonicalMeetingMode } from '../../../domain/meeting/MeetingRuntimeContract.js';
import { loadMeetingConfiguration, meetingProviderCatalog } from '../../../domain/meeting/MeetingConfiguration.js';
import { getSharedMeetingRuntime } from '../../../domain/meeting/PluginMeetingAdapterHost.js';

type MeetingRuntimePort = Pick<
  CanonicalMeetingBrowserRuntime,
  'join' | 'leave' | 'status' | 'transcript' | 'setupProvider'
>;

export interface MeetingControlToolOptions {
  readonly workspacePath?: string;
  readonly runtime?: MeetingRuntimePort;
}

const ACTIONS = ['list', 'setup', 'join', 'status', 'transcript', 'leave'] as const;
const MODES: readonly CanonicalMeetingMode[] = ['agent', 'bidi', 'transcribe'];
const SETUP_ACTIONS = ['status', 'open-login', 'test'] as const;

/**
 * Chat-first operational surface for the canonical Meeting runtime. Provider
 * and voice identifiers are configured through the governed `meeting`
 * subsystem; this tool performs setup, join, status, transcript, and leave.
 */
export class MeetingControlTool extends BaseTool {
  public readonly name = 'meeting';
  public readonly description =
    'Operates the canonical Meeting runtime through Plugin OS. List providers, inspect setup, open a provider login, test readiness, join or leave a meeting, read status, and fetch transcript lines. Voice/STT/TTS provider identifiers and the default mode are configured through system_config subsystem "meeting"; credentials stay in the "providers" subsystem.';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: [...ACTIONS],
        description: 'Meeting operation to perform.',
      },
      providerId: {
        type: 'string',
        enum: meetingProviderCatalog().map((profile) => profile.id),
        description: 'Meeting provider. Optional for join when the URL identifies it.',
      },
      url: {
        type: 'string',
        description: 'Meeting URL for action=join.',
      },
      mode: {
        type: 'string',
        enum: [...MODES],
        description: 'Participation mode. Defaults to the configured mode or agent.',
      },
      agentId: {
        type: 'string',
        description: 'Agent identity used for participation and transcript attribution.',
      },
      setupAction: {
        type: 'string',
        enum: [...SETUP_ACTIONS],
        description: 'Setup operation: status (read-only), open-login, or test.',
      },
      sessionId: {
        type: 'string',
        description: 'Canonical Meeting session identifier for status, transcript, or leave.',
      },
      sinceIndex: {
        type: 'integer',
        minimum: 0,
        description: 'Return transcript lines starting at this zero-based index.',
      },
    },
    required: ['action'],
    additionalProperties: false,
  };

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'meeting',
      requiredTrustLevel: 'workspace_write',
      tags: ['meeting', 'browser', 'voice'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  private readonly workspacePath: string;
  private runtime?: MeetingRuntimePort;

  constructor(options?: MeetingControlToolOptions) {
    super();
    this.workspacePath = options?.workspacePath || process.cwd();
    this.runtime = options?.runtime;
  }

  async execute(
    args: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<string> {
    const action = requiredString(args, 'action');
    if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) {
      throw new Error(`Meeting action must be one of ${ACTIONS.join(', ')}.`);
    }

    if (action === 'list') {
      return json({
        availableProviders: meetingProviderCatalog().map((profile) => ({
          providerId: profile.id,
          label: profile.label,
          hosts: [...profile.hosts],
          capabilityId: `meeting.${profile.id}.runtime`,
        })),
        configuredProviders: Object.values(loadMeetingConfiguration(this.workspacePath).providers),
      });
    }

    const runtime = this.runtimeFor();
    if (action === 'setup') {
      const providerId = requiredString(args, 'providerId');
      const setupAction = parseSetupAction(args.setupAction);
      const mode = parseMode(args.mode) ?? this.configuredMode(providerId);
      return json(await runtime.setupProvider(providerId, setupAction, mode));
    }

    if (action === 'join') {
      const url = requiredString(args, 'url');
      const providerId = optionalString(args.providerId);
      const mode = parseMode(args.mode) ?? this.configuredMode(providerId);
      const agentId = optionalString(args.agentId)
        || optionalString(context?.agentId)
        || optionalString(context?.actorId)
        || 'zavorth';
      return json(await runtime.join({
        url,
        transport: 'chrome',
        mode,
        agentId,
        ...(providerId ? { providerId } : {}),
      }));
    }

    const sessionId = requiredString(args, 'sessionId');
    if (action === 'status') {
      return json(await runtime.status(sessionId));
    }
    if (action === 'transcript') {
      return json(await runtime.transcript(sessionId, {
        ...(args.sinceIndex !== undefined ? { sinceIndex: parseSinceIndex(args.sinceIndex) } : {}),
      }));
    }
    return json(await runtime.leave(sessionId));
  }

  private runtimeFor(): MeetingRuntimePort {
    if (!this.runtime) {
      this.runtime = getSharedMeetingRuntime(this.workspacePath);
    }
    return this.runtime;
  }

  private configuredMode(providerId?: string): CanonicalMeetingMode {
    const state = loadMeetingConfiguration(this.workspacePath);
    if (providerId) {
      return state.providers[providerId]?.mode ?? 'agent';
    }
    const configured = Object.values(state.providers);
    return configured.length === 1 ? configured[0]?.mode ?? 'agent' : 'agent';
  }
}

function requiredString(args: Record<string, unknown>, key: string): string {
  const value = optionalString(args[key]);
  if (!value) throw new Error(`Meeting ${key} is required.`);
  return value;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function parseMode(value: unknown): CanonicalMeetingMode | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === 'agent' || value === 'bidi' || value === 'transcribe') return value;
  throw new Error('Meeting mode must be agent, bidi, or transcribe.');
}

function parseSetupAction(value: unknown): (typeof SETUP_ACTIONS)[number] {
  if (value === undefined || value === null || value === '') return 'status';
  if (value === 'status' || value === 'open-login' || value === 'test') return value;
  throw new Error('Meeting setupAction must be status, open-login, or test.');
}

function parseSinceIndex(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Meeting sinceIndex must be a non-negative safe integer.');
  }
  return value;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
