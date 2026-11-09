import { parseDateStringTimestampMs } from "@zavorth/normalization-core/number-coercion";
import type { JSX } from "@solidjs/web";
import { Errored, Loading, Show } from "solid-js";
import { formatUiError } from "../../../lib/format-error.ts";
import type { DreamingViewProperties } from "./AgentMemoryViewContracts.ts";

export function AgentMemoryReadBoundary(props: {
  read?: DreamingViewProperties["readStatus"];
  on?: unknown;
  fallback?: JSX.Element;
  errorClass?: string;
  children?: JSX.Element;
}) {
  return (
    <Errored
      fallback={(err) =>
        props.errorClass ? <div class={props.errorClass}>{formatUiError(err())}</div> : undefined
      }
    >
      <Loading on={props.on} fallback={props.fallback}>
        {props.read?.() && undefined}
        {props.children}
      </Loading>
    </Errored>
  );
}

export function formatCompactTimestamp(isoTimestampString: string): string {
  const timestampMs = parseDateStringTimestampMs(isoTimestampString);
  if (timestampMs === undefined) {
    return isoTimestampString;
  }
  return new Date(timestampMs).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function AgentDiaryEmptyState(props: {
  message: string;
  hint?: string;
  children?: JSX.Element;
}) {
  return (
    <div class="dreams-diary__empty">
      {props.children}
      <div class="dreams-diary__empty-text">{props.message}</div>
      <Show when={props.hint}>
        {(hintText) => <div class="dreams-diary__empty-hint">{hintText()}</div>}
      </Show>
    </div>
  );
}
