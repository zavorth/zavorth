import type { AgentRunExecutionOptions } from '../AgentRunService.js';
import type { UniversalAgentRun } from '../UniversalAgentRuntimeTypes.js';

export function createAgentRunAbortError(message: string): Error {
  return Object.assign(new Error(message), { name: 'AbortError' });
}

export async function revalidateAgentRunExecutionAuthority(
  run: UniversalAgentRun,
  options: Pick<AgentRunExecutionOptions, 'signal' | 'authority'> = {},
): Promise<void> {
  if (options.signal?.aborted) {
    throw createAgentRunAbortError('Agent run execution was interrupted.');
  }
  if (options.authority && !(await options.authority.revalidate(run))) {
    throw createAgentRunAbortError('Agent run execution authority is no longer current.');
  }
}

export function combineAgentRunAbortSignals(
  first?: AbortSignal | null,
  second?: AbortSignal | null,
): AbortSignal | null {
  if (!first) {
    return second || null;
  }
  if (!second || first === second) {
    return first;
  }
  const any = AbortSignal.any;
  if (typeof any === 'function') {
    return any([first, second]);
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (first.aborted || second.aborted) {
    abort();
  } else {
    first.addEventListener('abort', abort, { once: true });
    second.addEventListener('abort', abort, { once: true });
  }
  return controller.signal;
}
