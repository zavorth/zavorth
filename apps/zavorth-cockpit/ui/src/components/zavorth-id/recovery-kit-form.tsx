import type { JSX } from "@solidjs/web";
import { createSignal, onSettled } from "solid-js";
import { registerZavorthIdDialogsEnglish } from "../../i18n/locales/en-zavorth-id-dialogs.ts";
import type { RecoveryKitDetails } from "../../lib/zavorth-id/kit-export.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { listen } from "../../lib/reactive/listener.ts";
import { zavorthNameFromHostname } from "./zavorth-name.ts";
import { OnePasswordKitSave } from "./onepassword-kit-save.tsx";

registerEnglishCatalog(registerZavorthIdDialogsEnglish);

/** Native credential form; submitting never substitutes for the owner's save confirmation. */
export function RecoveryKitForm(props: {
  details: RecoveryKitDetails;
  accountEmail?: string | null;
  saved: boolean;
  onContinue: () => void;
  children: JSX.Element;
}) {
  let username!: HTMLInputElement;
  let retired = false;
  // A posted task, not a timer: native submit listeners have microtask checkpoints
  // between them. Finish the whole event before the flow unmounts and scrubs fields.
  const submitTask = new MessageChannel();
  onSettled(() => {
    const stop = listen(submitTask.port1, "message", () => props.onContinue(), { once: true });
    submitTask.port1.start();
    return () => {
      stop();
      submitTask.port1.close();
      submitTask.port2.close();
    };
  });
  // Scrub detached DOM too: password managers may retain references to these fields.
  onSettled(() => () => {
    retired = true;
    username.value = "";
    username.defaultValue = "";
  });
  return (
    <>
      <OnePasswordKitSave details={props.details} accountEmail={props.accountEmail} />
      <form
        id="zavorth-recovery-kit"
        name="zavorth-recovery-kit"
        aria-label={t("zavorthId.kitTitle")}
        onSubmit={(event) => {
          event.preventDefault();
          if (retired || !props.saved) {
            return;
          }
          retired = true;
          submitTask.port2.postMessage(null);
        }}
      >
        <label class="field">
          <span>{t("zavorthId.kitAccount")}</span>
          <input
            ref={(element) => (username = element)}
            id="zavorth-recovery-kit-username"
            name="username"
            type="text"
            autocomplete="username"
            readonly
            value={
              props.accountEmail ||
              t("zavorthId.kitAccountFallback", {
                name: zavorthNameFromHostname(props.details.hostname),
              })
            }
          />
        </label>
        {props.children}
      </form>
    </>
  );
}

/** The importable OCK1 code, concealed until the owner explicitly reveals it. */
export function RecoveryCodeField(props: { code: string }) {
  const [shown, setShown] = createSignal(false);
  let input!: HTMLInputElement;
  // Do not clear on submit: extension listeners must see the exact code during that event.
  onSettled(() => () => {
    input.value = "";
    input.defaultValue = "";
    input.type = "password";
  });
  return (
    <div class="field">
      <label for="zavorth-recovery-kit-password">{t("zavorthId.kitRecoveryCode")}</label>
      <div class="row">
        <input
          ref={(element) => (input = element)}
          id="zavorth-recovery-kit-password"
          name="password"
          class="secret-reveal__code zavorth-id-kit__secret"
          type={shown() ? "text" : "password"}
          autocomplete="new-password"
          readonly
          spellcheck="false"
          value={props.code}
        />
        <button
          type="button"
          class="btn btn--sm"
          aria-controls="zavorth-recovery-kit-password"
          onClick={() => setShown((value) => !value)}
        >
          {t(shown() ? "zavorthId.kitHideCode" : "zavorthId.kitShowCode")}
        </button>
      </div>
      <p class="muted">{t("zavorthId.kitPasswordManagerHint")}</p>
    </div>
  );
}
