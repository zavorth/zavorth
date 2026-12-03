import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import type { BrowserRuntimeService } from '../../../domain/browser/BrowserRuntimeService.js';
import type { PlaywrightBrowserSession } from '../../../domain/browser/PlaywrightBrowserAdapters.js';
import { getSharedBrowserRuntime } from '../../../domain/browser/SharedBrowserRuntime.js';

type BrowserRuntimePort = Pick<
  BrowserRuntimeService<PlaywrightBrowserSession>,
  'status' | 'ensure' | 'release' | 'releaseIdle' | 'getConfig' | 'listSessions' | 'liveSessionCount' | 'pin'
>;

export interface BrowserRuntimeToolOptions {
  readonly runtime?: BrowserRuntimePort;
}

const ACTIONS = ['status', 'list', 'ensure', 'release', 'release_idle'] as const;

/**
 * Agent-facing management surface for the single shared browser runtime.
 * Provisioning/configuration stays in the governed `browser` subsystem;
 * navigation and extraction remain with the browser automation tools.
 */
export class BrowserRuntimeTool extends BaseTool {
  public readonly name = 'browser_runtime';
  public readonly description =
    'Inspects and manages the shared browser runtime used by Meeting, automation, extraction, QA, and Desktop. Returns backend readiness, live sessions, configuration, and can reserve or release a per-session browser handle. Installation, repair, backend, profiles, and resource limits are configured through system_config subsystem "browser" under approval.';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: [...ACTIONS],
        description: 'Runtime operation to perform.',
      },
      sessionId: {
        type: 'string',
        description: 'Session identifier for ensure or release.',
      },
      profileKey: {
        type: 'string',
        description: 'Isolated profile key for ensure. Sessions never switch profiles.',
      },
      purpose: {
        type: 'string',
        description: 'Human-readable purpose for the session.',
      },
      launchMode: {
        type: 'string',
        enum: ['headless', 'headed'],
        description: 'Override the configured launch mode for this session.',
      },
      profileDirectory: {
        type: 'string',
        description: 'Explicit isolated profile directory for consumers with a governed profile location.',
      },
      locale: {
        type: 'string',
        description: 'BCP-47 locale hint such as en or en-US.',
      },
      pin: {
        type: 'boolean',
        description: 'Protect the session from eviction while it remains active.',
      },
    },
    required: ['action'],
    additionalProperties: false,
  };

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'browser',
      requiredTrustLevel: 'workspace_write',
      tags: ['browser', 'runtime', 'sessions'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  private runtime?: BrowserRuntimePort;

  constructor(options?: BrowserRuntimeToolOptions) {
    super();
    this.runtime = options?.runtime;
  }

  async execute(args: Record<string, unknown>): Promise<string> {
    const action = requiredString(args, 'action');
    if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) {
      throw new Error(`browser_runtime action must be one of ${ACTIONS.join(', ')}.`);
    }
    const runtime = this.runtimeFor();

    if (action === 'status') {
      return json({
        status: await runtime.status(),
        config: runtime.getConfig(),
        liveSessions: runtime.liveSessionCount(),
      });
    }

    if (action === 'list') {
      return json({
        sessions: runtime.listSessions(),
        liveSessions: runtime.liveSessionCount(),
      });
    }

    if (action === 'release_idle') {
      return json({ releasedSessionIds: await runtime.releaseIdle() });
    }

    const sessionId = requiredString(args, 'sessionId');
    if (action === 'release') {
      return json({ sessionId, released: await runtime.release(sessionId) });
    }

    const profileDirectory = optionalString(args.profileDirectory);
    const locale = optionalString(args.locale);
    const handle = await runtime.ensure({
      sessionId,
      profileKey: requiredString(args, 'profileKey'),
      purpose: requiredString(args, 'purpose'),
      ...(args.launchMode === 'headless' || args.launchMode === 'headed'
        ? { launchMode: args.launchMode }
        : {}),
      ...(profileDirectory ? { profileDirectory } : {}),
      ...(locale ? { locale } : {}),
    });
    const pinned = args.pin === true && runtime.pin(sessionId);
    return json({ handle: handle.handle, pinned });
  }

  private runtimeFor(): BrowserRuntimePort {
    if (!this.runtime) {
      this.runtime = getSharedBrowserRuntime();
    }
    return this.runtime;
  }
}

function requiredString(args: Record<string, unknown>, key: string): string {
  const value = optionalString(args[key]);
  if (!value) throw new Error(`browser_runtime ${key} is required.`);
  return value;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
