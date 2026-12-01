import { For, Show, createMemo, createSignal, createUniqueId } from "solid-js";
import {
  buildSystemPromptLineage,
  type SystemPromptLineageEntry,
  type SystemPromptLineageStage,
  type SystemPromptLineageVocabulary,
} from "../../lib/system-prompt-lineage.ts";
import { Icon } from "./icon.tsx";
import "../../styles/system-prompt-lineage.css";

/**
 * Wording the host surface owns. The lineage view never invents labels, so Chat
 * and Usage can keep their own i18n namespaces while sharing one presentation.
 */
export type SystemPromptLineageCopy = {
  title: string;
  sources: string;
  stages: string;
  unknown: string;
  unknownNote: string;
  emptyNote: string;
  hashNote: string;
  conflict: string;
  chars: string;
  bytes: string;
  omitted: (count: number) => string;
  dispositions: Record<SystemPromptLineageEntry["disposition"], string>;
  outcomes: Record<NonNullable<SystemPromptLineageEntry["conflict"]>["outcome"], string>;
  /** Operator words for the closed protocol enums, shared by every surface. */
  vocabulary: SystemPromptLineageVocabulary;
};

/**
 * Producer fact: provider payload and wire stages record the byte weight
 * measured at the provider boundary, while prompt-string stages record the
 * character length of the rendered prompt. The unit belongs to the observed
 * scope, so the label follows the scope instead of guessing.
 */
function stageSizeUnit(scope: SystemPromptLineageStage["scope"]): "chars" | "bytes" {
  return scope === "provider-request-payload" || scope === "provider-wire-body"
    ? "bytes"
    : "chars";
}

/**
 * Recorded composition lineage for one system prompt, shown as a quiet
 * disclosure under the existing context breakdown.
 *
 * The projection is the only source of truth: a report without composition
 * keeps the surface unchanged, and a composition that cannot be read reports
 * "unknown" instead of inventing sources, stages, or provider receipts.
 */
export function SystemPromptLineage(props: {
  composition: unknown;
  copy: SystemPromptLineageCopy;
  compact?: boolean;
}) {
  const lineage = createMemo(() => buildSystemPromptLineage(props.composition));
  const [open, setOpen] = createSignal(false);
  const bodyId = `prompt-lineage-body-${createUniqueId()}`;
  return (
    <Show when={props.composition !== undefined}>
      <div class={["prompt-lineage", { "prompt-lineage--compact": props.compact === true }]}>
        <button
          type="button"
          class="prompt-lineage__toggle"
          aria-expanded={open() ? "true" : "false"}
          aria-controls={bodyId}
          onClick={() => setOpen((current) => !current)}
        >
          <Icon name="chevronRight" class="prompt-lineage__chevron" />
          <span class="prompt-lineage__title">{props.copy.title}</span>
          <Show when={!lineage().known}>
            <span class="prompt-lineage__badge">{props.copy.unknown}</span>
          </Show>
        </button>
        <Show when={open()}>
          <div class="prompt-lineage__body" id={bodyId}>
            <Show
              when={lineage().known}
              fallback={<p class="prompt-lineage__note">{props.copy.unknownNote}</p>}
            >
              <Show
                when={lineage().entries.length > 0 || lineage().stages.length > 0}
                fallback={<p class="prompt-lineage__note">{props.copy.emptyNote}</p>}
              >
                <Show when={lineage().entries.length > 0}>
                  <div class="prompt-lineage__section">
                    <div class="prompt-lineage__heading">
                      {props.copy.sources} ({lineage().entries.length})
                    </div>
                    <ul class="prompt-lineage__list">
                      <For each={lineage().entries} keyed={(entry) => entry.sequence}>
                        {(entry) => (
                          <li class="prompt-lineage__row">
                            <div class="prompt-lineage__head">
                              <span class="prompt-lineage__sequence">#{entry().sequence}</span>
                              <span class="prompt-lineage__id" title={entry().sourceId}>
                                {entry().sourceId}
                              </span>
                              <span
                                class={[
                                  "prompt-lineage__disposition",
                                  `prompt-lineage__disposition--${entry().disposition}`,
                                ]}
                              >
                                {props.copy.dispositions[entry().disposition]}
                              </span>
                            </div>
                            <div class="prompt-lineage__meta">
                              <span class="prompt-lineage__token">
                                {props.copy.vocabulary.layers[entry().layer]}
                              </span>
                              <span class="prompt-lineage__token">
                                {props.copy.vocabulary.stages[entry().stage]}
                              </span>
                              <Show when={entry().chars !== null}>
                                <span class="prompt-lineage__size">
                                  {entry().chars!.toLocaleString()} {props.copy.chars}
                                </span>
                              </Show>
                            </div>
                            <Show when={entry().conflict}>
                              {(conflict) => (
                                <div class="prompt-lineage__conflict">
                                  {props.copy.conflict}
                                  {" "}
                                  <span aria-hidden="true">·</span>{" "}
                                  <span class="prompt-lineage__conflict-key">{conflict().key}</span>
                                  {" "}
                                  <span aria-hidden="true">·</span>{" "}
                                  {props.copy.outcomes[conflict().outcome]}
                                  <Show when={conflict().winnerSourceId}>
                                    {(winner) => (
                                      <>
                                        {" "}
                                        <span aria-hidden="true">·</span>{" "}
                                        <span class="prompt-lineage__id" title={winner()}>
                                          {winner()}
                                        </span>
                                      </>
                                    )}
                                  </Show>
                                </div>
                              )}
                            </Show>
                          </li>
                        )}
                      </For>
                    </ul>
                    <Show when={lineage().omittedEntries > 0}>
                      <p class="prompt-lineage__note">
                        {props.copy.omitted(lineage().omittedEntries)}
                      </p>
                    </Show>
                  </div>
                </Show>
                <Show when={lineage().stages.length > 0}>
                  <div class="prompt-lineage__section">
                    <div class="prompt-lineage__heading">
                      {props.copy.stages} ({lineage().stages.length})
                    </div>
                    <ul class="prompt-lineage__list">
                      <For each={lineage().stages} keyed={(stage) => stage.sequence}>
                        {(stage) => (
                          <li class="prompt-lineage__row">
                            <div class="prompt-lineage__head">
                              <span class="prompt-lineage__sequence">#{stage().sequence}</span>
                              <span class="prompt-lineage__id">
                                {props.copy.vocabulary.stages[stage().stage]}
                              </span>
                              <span class="prompt-lineage__hash">{stage().hash}</span>
                            </div>
                            <div class="prompt-lineage__meta">
                              <span class="prompt-lineage__token">
                                {props.copy.vocabulary.scopes[stage().scope]}
                              </span>
                              <Show when={stage().submission !== null}>
                                <span class="prompt-lineage__token">
                                  {props.copy.vocabulary.submissions[stage().submission!]}
                                </span>
                              </Show>
                              <span class="prompt-lineage__size">
                                {stage().chars.toLocaleString()}{" "}
                                {stageSizeUnit(stage().scope) === "bytes"
                                  ? props.copy.bytes
                                  : props.copy.chars}
                              </span>
                            </div>
                          </li>
                        )}
                      </For>
                    </ul>
                    <Show when={lineage().omittedStages > 0}>
                      <p class="prompt-lineage__note">
                        {props.copy.omitted(lineage().omittedStages)}
                      </p>
                    </Show>
                    <p class="prompt-lineage__footnote">{props.copy.hashNote}</p>
                  </div>
                </Show>
              </Show>
            </Show>
          </div>
        </Show>
      </div>
    </Show>
  );
}
