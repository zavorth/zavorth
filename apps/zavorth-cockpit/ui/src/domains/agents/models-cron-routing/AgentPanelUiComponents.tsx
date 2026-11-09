import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { t } from "../../../lib/reactive/i18n.ts";

export interface AgentConfigState {
  configLoading: boolean;
  configSaving: boolean;
  configDirty: boolean;
  canUpdateConfig: boolean;
}

export function AgentPanelAction(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      class="btn btn--sm"
      disabled={props.disabled}
      onClick={() => props.onClick()}
      type="button"
    >
      {props.label}
    </button>
  );
}

export function renderAgentPanelFacts(
  factsList: ReadonlyArray<readonly [string, string | JSX.Element] | null>,
): JSX.Element {
  return (
    <dl class="settings-kv">
      <For each={factsList}>
        {(entry) =>
          entry ? (
            <>
              <dt>{t(entry[0])}</dt>
              <dd>{entry[1]}</dd>
            </>
          ) : undefined
        }
      </For>
    </dl>
  );
}
