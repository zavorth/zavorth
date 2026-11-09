import type { JSX } from "@solidjs/web";
import { createMemo, Errored, For, isPending, latest, Loading } from "solid-js";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import type { AgentReadOutcome } from "../../../lib/agents/index.ts";
import { formatUiError } from "../../../lib/format-error.ts";

export type AgentReadPromise = Promise<AgentReadOutcome<unknown> | null> | null;

export function createAgentReadPending(readSourceAccessor: () => AgentReadPromise) {
  const readSignal = createMemo(() => readSourceAccessor() ?? undefined, { loadingValue: undefined });
  return createMemo(
    () => readSourceAccessor() !== null && (isPending(readSignal) || latest(readSignal) === undefined),
  );
}

function ReadOperationTerminalBoundary(props: { operationPromise: NonNullable<AgentReadPromise> }): JSX.Element {
  const completionSignal = createMemo(async () => {
    const operationResult = await props.operationPromise;
    if (operationResult?.error !== undefined) {
      throw new Error(operationResult.error);
    }
    return null;
  });
  return <>{completionSignal()}</>;
}

export function AgentReadNotice(props: {
  request: AgentReadPromise;
  style?: { "margin-top": string };
}): JSX.Element {
  return (
    <For each={props.request ? [props.request] : []}>
      {(activeRequest) => (
        <Errored
          fallback={(caughtError) => (
            <InlineAlert tone="danger" role="alert" style={props.style}>
              {formatUiError(caughtError())}
            </InlineAlert>
          )}
        >
          <Loading>
            <ReadOperationTerminalBoundary operationPromise={activeRequest} />
          </Loading>
        </Errored>
      )}
    </For>
  );
}
