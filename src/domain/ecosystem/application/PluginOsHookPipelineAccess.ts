import type { ToolHookPipelineService } from '../../workspace/application/ToolHookPipelineService.js';

type HookPipelineHandle = Pick<ToolHookPipelineService, 'run' | 'registerListener'>;

let sharedHookPipeline: HookPipelineHandle | null = null;

export function setPluginOsHookPipeline(pipeline: HookPipelineHandle | null): void {
  sharedHookPipeline = pipeline;
}

export function getPluginOsHookPipeline(): HookPipelineHandle | null {
  return sharedHookPipeline;
}

export interface PluginOsHookRunResult {
  ok: boolean;
  vetoReason?: string;
  fatalAbort?: boolean;
  context: Record<string, unknown>;
}

export async function runPluginOsHook(input: {
  event: string;
  workspace?: string | null;
  context?: Record<string, unknown>;
  dryRun?: boolean;
}): Promise<PluginOsHookRunResult> {
  const initialContext = input.context || {};
  const pipeline = sharedHookPipeline;
  if (!pipeline) {
    return { ok: true, context: initialContext };
  }
  try {
    const result = await pipeline.run({
      event: input.event,
      workspace: input.workspace ?? null,
      context: initialContext,
      dryRun: input.dryRun === true,
    });
    return {
      ok: result.ok,
      vetoReason: result.vetoReason,
      fatalAbort: result.fatalAbort,
      context: result.context || initialContext,
    };
  } catch {
    /* plugin hooks must never break core runtime paths unless intentional veto */
    return { ok: true, context: initialContext };
  }
}
