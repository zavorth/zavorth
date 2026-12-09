import type { AvatarMood } from './ProceduralAvatar';

export interface ToolMoodContext {
  readonly isStreaming?: boolean | undefined;
  readonly activeToolName?: string | undefined;
  readonly isWaitingApproval?: boolean | undefined;
  readonly hasError?: boolean | undefined;
}

const TOOL_CATEGORY_RULES: ReadonlyArray<{
  readonly mood: AvatarMood;
  readonly tokens: readonly string[];
}> = [
  { mood: 'searching', tokens: ['search', 'grep', 'find', 'glob', 'lookup', 'query', 'read'] },
  { mood: 'browsing', tokens: ['browser', 'web', 'fetch', 'http', 'url', 'scrape', 'navigate'] },
  { mood: 'editing', tokens: ['edit', 'write', 'patch', 'replace', 'create_file', 'format'] },
  { mood: 'running', tokens: ['exec', 'shell', 'bash', 'terminal', 'command', 'test', 'build', 'run'] },
  { mood: 'delegating', tokens: ['subagent', 'delegate', 'swarm', 'spawn', 'agent_comms', 'handoff'] },
];

/**
 * Pure resolver mapping live agent runtime activity into a semantic `AvatarMood`
 * so `ProceduralAvatar` reflects real work without hardcoded UI branching.
 */
export function resolveAvatarMoodForTool(ctx: ToolMoodContext): AvatarMood {
  if (ctx.hasError) return 'failed';
  if (ctx.isWaitingApproval) return 'waiting';

  const normalizedTool = (ctx.activeToolName ?? '').trim().toLowerCase();
  if (normalizedTool.length > 0) {
    for (const rule of TOOL_CATEGORY_RULES) {
      if (rule.tokens.some((token) => normalizedTool.includes(token))) {
        return rule.mood;
      }
    }
    return 'working';
  }

  return ctx.isStreaming ? 'thinking' : 'idle';
}
