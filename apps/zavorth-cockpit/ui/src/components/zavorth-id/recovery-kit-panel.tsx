// The recovery kit as Make reachable shows it once: the kit
// code and its facts, save options (download, print/PDF, copy) and
// the "saved" toggle. A save action that succeeds counts as saved.
import { createSignal, Show } from "solid-js";
import {
  downloadRecoveryKit,
  printRecoveryKit,
  type RecoveryKitDetails,
} from "../../lib/zavorth-id/kit-export.ts";
import { zavorthIdUiError, type ZavorthIdUiError } from "../../lib/zavorth-id/ui-error.ts";
import { t } from "../../lib/reactive/i18n.ts";
import { CopyButton } from "../solid/copy-button.tsx";
import { SettingsToggleRow } from "../solid/settings-ui.tsx";
import { ZavorthIdErrorMessage } from "./error-message.tsx";
import { RecoveryCodeField } from "./recovery-kit-form.tsx";

/** The kit, its save options and the "I've saved it" toggle. */
export function RecoveryKitPanel(props: {
  details: RecoveryKitDetails;
  saved: boolean;
  onSaved: (saved: boolean) => void;
}) {
  const [note, setNote] = createSignal<ZavorthIdUiError | null>(null);
  // Marks the kit saved after a save action, as ticking the box does.
  const save = async (action: () => boolean | Promise<boolean>) => {
    setNote(null);
    try {
      if (await action()) {
        props.onSaved(true);
      } else {
        setNote({ message: t("zavorthId.kitActionUnavailable"), detail: "" });
      }
    } catch (error) {
      setNote(zavorthIdUiError(error, "saveKit"));
    }
  };
  return (
    <>
      <div class="stack zavorth-id-kit">
        <strong>{t("zavorthId.kitHeading")}</strong>
        <RecoveryCodeField code={props.details.kit.text} />
        <div class="list zavorth-id-facts">
          <div>
            <span class="muted">{t("zavorthId.kitOwnerFingerprint")}</span>{" "}
            {props.details.kit.rootFingerprint}
          </div>
          <Show when={props.details.owner}>
            {(owner) => (
              <div>
                <span class="muted">{t("zavorthId.kitOwner")}</span> {owner()}
              </div>
            )}
          </Show>
          <div>
            <span class="muted">{t("zavorthId.kitZavorth")}</span> https://{props.details.hostname}
          </div>
          <div>
            <span class="muted">{t("zavorthId.kitCreated")}</span>{" "}
            {props.details.createdAt.toLocaleDateString()}
          </div>
        </div>
      </div>
      <div class="callout info secret-reveal__callout">{t("zavorthId.kitWarning")}</div>
      <div class="chip-row zavorth-id-kit__actions">
        <button
          type="button"
          class="btn btn--sm"
          onClick={() =>
            void save(() => {
              downloadRecoveryKit(props.details);
              return true;
            })
          }
        >
          {t("zavorthId.downloadKit")}
        </button>
        <button
          type="button"
          class="btn btn--sm"
          onClick={() => void save(() => printRecoveryKit(props.details))}
        >
          {t("zavorthId.printKit")}
        </button>
        <CopyButton text={props.details.kit.text} idleLabel={t("common.copy")} />
      </div>
      <Show when={note()}>
        {(message) => (
          <div class="secret-reveal__note" role="status">
            <ZavorthIdErrorMessage error={message()} />
          </div>
        )}
      </Show>
      <SettingsToggleRow
        title={t("zavorthId.kitSaved")}
        checked={props.saved}
        onChange={(next) => props.onSaved(next)}
      />
    </>
  );
}
