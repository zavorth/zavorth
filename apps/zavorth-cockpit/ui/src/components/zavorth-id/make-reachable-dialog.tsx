import "../../styles/secret-reveal.css";
// The name step uses SettingsRow, whose styles load with the Settings pages.
import "../../styles/settings.css";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { registerZavorthIdDialogsEnglish } from "../../i18n/locales/en-zavorth-id-dialogs.ts";
import { registerZavorthIdEnglish } from "../../i18n/locales/en-zavorth-id.ts";
import { requestZavorthIdLinkCode } from "../../lib/zavorth-id/account.ts";
import {
  announceOwnerDeviceKey,
  ensureOwnerDeviceSigner,
} from "../../lib/zavorth-id/device-key.ts";
import { zavorthIdFeatureSignal } from "../../lib/zavorth-id/feature-lifetime.ts";
import type { RecoveryKitDetails } from "../../lib/zavorth-id/kit-export.ts";
import {
  LINK_STEPS,
  runLinkSteps,
  type LinkStep,
  type LinkStepState,
} from "../../lib/zavorth-id/link-steps.ts";
import { createZavorthIdCeremony, linkCodePageUrl } from "../../lib/zavorth-id/link.ts";
import type {
  ZavorthIdLinkPreparation,
  ZavorthIdPublication,
  ZavorthIdSignedIn,
  ZavorthIdStatusResult,
} from "../../lib/zavorth-id/types.ts";
import { zavorthIdUiError, type ZavorthIdUiError } from "../../lib/zavorth-id/ui-error.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { withPromiseModalHost } from "../promise-modal-host.ts";
import { Icon } from "../solid/icon.tsx";
import { SettingsRow } from "../solid/settings-ui.tsx";
import { zavorthNameFromHostname } from "./zavorth-name.ts";
import { ZavorthIdErrorMessage } from "./error-message.tsx";
import { RecoveryKitForm } from "./recovery-kit-form.tsx";
import { RecoveryKitPanel } from "./recovery-kit-panel.tsx";

registerEnglishCatalog(registerZavorthIdDialogsEnglish);
registerEnglishCatalog(registerZavorthIdEnglish);

type Step =
  | { kind: "name" }
  | { kind: "ownerKey"; preparation: ZavorthIdLinkPreparation }
  | { kind: "kit"; preparation: ZavorthIdLinkPreparation; details: RecoveryKitDetails }
  | { kind: "linking"; hostname: string }
  | { kind: "done"; hostname: string; publication: ZavorthIdPublication | null }
  | { kind: "error"; message: ZavorthIdUiError };

// The step when it is of `kind`, otherwise false (for <Match when>).
function stepOfKind<K extends Step["kind"]>(
  step: Step,
  kind: K,
): Extract<Step, { kind: K }> | false {
  if (step.kind !== kind) {
    return false;
  }
  // SAFETY: the discriminant was just compared with kind.
  return step as Extract<Step, { kind: K }>;
}

// A linking step's warning or failure message, if it has one.
function stepMessage(state: LinkStepState): string | undefined {
  return "message" in state ? state.message : undefined;
}

// Whether the zavorth's outbound relay connection is up (zavorthId.status tunnel).
async function readRelayOnline(client: GatewayBrowserClient): Promise<boolean> {
  const result = await client.request<ZavorthIdStatusResult>("zavorthId.status", {});
  const tunnel = result.status.tunnel;
  return result.status.state === "on" && tunnel?.state === "running" && tunnel.relayOnline === true;
}

// Publication codes distinguish temporary outages from setup and security refusals.
function publicationError(publication: ZavorthIdPublication | null): ZavorthIdUiError {
  if (publication?.state === "failed") {
    const mapped = zavorthIdUiError(publication, "setup");
    if (publication.retryable === true) {
      return { ...mapped, message: `${mapped.message} ${t("zavorthId.setupRetrying")}` };
    }
    return ["unavailable", "registration_unavailable"].includes(publication.code)
      ? { ...mapped, message: t("zavorthId.publicationStopped") }
      : mapped;
  }
  return {
    message: t(
      publication?.state === "needs_enrollment_code"
        ? "zavorthId.doneNeedsLinkCode"
        : "zavorthId.publicationPending",
    ),
    detail: "",
  };
}

// The mark of a linking step: waiting, running, done or a problem.
function stepMark(state: LinkStepState["state"]): string {
  return state === "done" ? "✓" : state === "running" ? "…" : state === "waiting" ? "○" : "!";
}

// The chip style of a linking step's mark.
function stepChip(state: LinkStepState["state"]): string {
  return state === "done"
    ? "chip chip-ok"
    : state === "warning" || state === "failed"
      ? "chip chip-warn"
      : "chip";
}

/** The address Discovery offers for a zavorth name (zavorthId.authority check_name). */
type NameCheck = { name: string; accountTag: string; hostname: string; available: boolean };

// The name offered until the owner types one.
const DEFAULT_ZAVORTH_NAME = "zavorth";

/**
 * "Make reachable" (spec section 4; onboarding mockup steps 5-8): the owner
 * names the zavorth (Discovery assigns "<name>-<account tag>.<loader domain>" for
 * the link code's account); reads what the owner key is; gets the recovery kit
 * and Continue unlocks only after a save action or the confirmation; then four
 * linking steps run in view: signing with the owner key, pinning it on the
 * zavorth, registration (possession proof and address reservation) and the relay
 * connection. Only signed statements reach the Gateway. Resolves true once linked.
 * When the Control UI is signed in to Zavorth ID, the link code comes from the
 * account; otherwise (or if that fails) the owner pastes one.
 */
export function showMakeReachableDialog(params: {
  client: GatewayBrowserClient;
  loaderDomain: string;
  signedIn?: ZavorthIdSignedIn | null;
}): Promise<boolean> {
  const ceremony = createZavorthIdCeremony();
  // Closes when the feature turns off; the kit's secrets are dropped however it closes.
  const lifetime = { signal: zavorthIdFeatureSignal(), value: false };
  return withPromiseModalHost<boolean>(lifetime, (modal) => {
    modal.render(() => {
      const [step, setStep] = createSignal<Step>({ kind: "name" });
      const [saved, setSaved] = createSignal(false);
      const [preparing, setPreparing] = createSignal(false);
      const [enrollmentCode, setEnrollmentCode] = createSignal("");
      const [name, setName] = createSignal(DEFAULT_ZAVORTH_NAME);
      const [check, setCheck] = createSignal<NameCheck | null>(null);
      const [nameError, setNameError] = createSignal<ZavorthIdUiError | null>(null);
      const [codeFromAccount, setCodeFromAccount] = createSignal(false);
      const [codeNote, setCodeNote] = createSignal<string | null>(null);
      const [codeError, setCodeError] = createSignal<ZavorthIdUiError | null>(null);
      const nameRequest = () => ({
        enrollmentCode: enrollmentCode().trim(),
        name: name().trim().toLowerCase(),
      });
      // Asks the Gateway (and through it Discovery) whether the name is free.
      const checkName = async (code = enrollmentCode()) => {
        setCheck(null);
        setNameError(null);
        if (!code.trim() || !nameRequest().name) {
          return;
        }
        try {
          setCheck(
            await params.client.request<NameCheck>("zavorthId.authority", {
              action: "check_name",
              ...nameRequest(),
              enrollmentCode: code.trim(),
            }),
          );
        } catch (error) {
          setNameError(zavorthIdUiError(error, "setup"));
        }
      };
      // Fills the link code from the signed-in account, then checks the default name.
      const fillCodeFromAccount = async (signedIn: ZavorthIdSignedIn) => {
        const account = signedIn.email ?? t("zavorthId.accountFallback");
        try {
          const code = await requestZavorthIdLinkCode(params.client, signedIn);
          setEnrollmentCode(code);
          setCodeFromAccount(true);
          setCodeNote(t("zavorthId.signedInLinkCode", { account }));
          // Solid writes settle later; check the acquired code, not the stale signal.
          await checkName(code);
        } catch (error) {
          setCodeError(zavorthIdUiError(error, "linkCode"));
        }
      };
      // The account is fixed for this dialog; prefill once it has rendered.
      const signedIn = params.signedIn;
      if (signedIn) {
        queueMicrotask(() => void fillCodeFromAccount(signedIn));
      }
      // Records the address the owner root will sign; Discovery assigns it at registration.
      // One preparation runs at a time, and only the name step accepts its answer, so a
      // late answer never returns the dialog to a step that would make another kit.
      // A plain flag, so a second click in the same tick sees the first one.
      let prepareRunning = false;
      const prepare = async () => {
        if (prepareRunning) {
          return;
        }
        prepareRunning = true;
        setPreparing(true);
        setNameError(null);
        try {
          const preparation = await params.client.request<ZavorthIdLinkPreparation>(
            "zavorthId.authority",
            { action: "prepare", ...nameRequest() },
          );
          if (step().kind === "name") {
            setStep({ kind: "ownerKey", preparation });
          }
        } catch (error) {
          setNameError(zavorthIdUiError(error, "setup"));
        } finally {
          prepareRunning = false;
          setPreparing(false);
        }
      };
      const finish = (linked: boolean) => {
        ceremony.discard();
        modal.finish(linked);
      };
      const createKit = async (preparation: ZavorthIdLinkPreparation) => {
        try {
          const kit = await ceremony.createKit();
          const owner = params.signedIn?.email ?? params.signedIn?.name ?? null;
          // A new kit has not been saved, whatever happened to an earlier one.
          setSaved(false);
          setStep({
            kind: "kit",
            preparation,
            details: { kit, hostname: preparation.hostname, owner, createdAt: new Date() },
          });
        } catch (error) {
          setStep({ kind: "error", message: zavorthIdUiError(error, "setup") });
        }
      };
      const [linkStates, setLinkStates] = createSignal<Record<LinkStep, LinkStepState>>(
        // SAFETY: fromEntries over every LINK_STEPS id builds a complete record.
        Object.fromEntries(LINK_STEPS.map((id) => [id, { state: "waiting" }])) as Record<
          LinkStep,
          LinkStepState
        >,
      );
      // The four honest linking steps (lib/zavorth-id/link-steps.ts).
      const link = async (preparation: ZavorthIdLinkPreparation) => {
        setStep({ kind: "linking", hostname: preparation.hostname });
        let signed: Awaited<ReturnType<typeof ceremony.sign>> | undefined;
        try {
          const publication = await runLinkSteps(
            {
              sign: async () => {
                // Stored before commit, so a lost answer cannot lose the admitted key.
                const device = await ensureOwnerDeviceSigner(preparation.zavorth_id);
                signed = await ceremony.sign(preparation, device, t("zavorthId.thisBrowser"));
                // The owner key is no longer needed once the statements are signed.
                ceremony.discard();
              },
              commit: async () => {
                const result = await params.client.request<{
                  publication: ZavorthIdPublication | null;
                }>("zavorthId.authority", {
                  action: "commit",
                  ...signed,
                  enrollmentCode: nameRequest().enrollmentCode,
                });
                announceOwnerDeviceKey();
                return result.publication;
              },
              relayOnline: () => readRelayOnline(params.client),
            },
            {
              notPublished: (outcome) => publicationError(outcome).message,
              relayOffline: t("zavorthId.stepRelayOffline"),
            },
            (id, state) => setLinkStates((current) => ({ ...current, [id]: state })),
          );
          setStep({ kind: "done", hostname: preparation.hostname, publication });
        } catch (error) {
          ceremony.discard();
          setStep({ kind: "error", message: zavorthIdUiError(error, "setup") });
        }
      };
      const cancel = (event: Event) => {
        // The kit is shown once: closing before linking discards it, so confirm intent.
        if (step().kind === "linking") {
          event.preventDefault();
          return;
        }
        finish(step().kind === "done");
      };
      return (
        <zavorth-modal-dialog
          label={t("zavorthId.dialogTitle")}
          description={t("zavorthId.dialogDescription")}
          onModal-cancel={cancel}
        >
          <div class="exec-approval-card">
            <div class="secret-reveal__header">
              <Show when={step().kind === "done"}>
                <span class="secret-reveal__status" aria-hidden="true">
                  <Icon name="check" />
                </span>
              </Show>
              <div class="exec-approval-title">{t("zavorthId.dialogTitle")}</div>
            </div>
            <Switch>
              <Match when={step().kind === "name"}>
                <div class="secret-reveal__body">
                  <p>{t("zavorthId.nameBody")}</p>
                </div>
                <Show when={codeNote()}>
                  {(note) => (
                    <p class="secret-reveal__note" role="status">
                      {note()}
                    </p>
                  )}
                </Show>
                <Show when={codeError()}>
                  {(error) => (
                    <div class="callout danger" role="alert">
                      <ZavorthIdErrorMessage error={error()} />
                    </div>
                  )}
                </Show>
                <Show when={!codeFromAccount()}>
                  <SettingsRow
                    title={t("zavorthId.enrollmentCode")}
                    description={t("zavorthId.enrollmentCodeHint")}
                    control={
                      <input
                        class="settings-input"
                        type="text"
                        aria-label={t("zavorthId.enrollmentCode")}
                        autocomplete="off"
                        spellcheck="false"
                        value={enrollmentCode()}
                        onInput={(event) => {
                          setEnrollmentCode(event.currentTarget.value);
                          setCheck(null);
                        }}
                        onChange={() => void checkName()}
                      />
                    }
                  />
                  <a
                    class="btn btn--sm"
                    href={linkCodePageUrl(params.loaderDomain)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("zavorthId.getLinkCode")}
                  </a>
                </Show>
                <SettingsRow
                  title={t("zavorthId.zavorthName")}
                  description={t("zavorthId.zavorthNameHint")}
                  control={
                    <input
                      class="settings-input"
                      type="text"
                      aria-label={t("zavorthId.zavorthName")}
                      autocomplete="off"
                      spellcheck="false"
                      maxlength={57}
                      value={name()}
                      onInput={(event) => {
                        setName(event.currentTarget.value);
                        setCheck(null);
                      }}
                      onChange={() => void checkName()}
                    />
                  }
                />
                <Show when={check()}>
                  {(checked) => (
                    <p class="secret-reveal__note" role="status">
                      {checked().available
                        ? t("zavorthId.nameAvailable", { host: checked().hostname })
                        : t("zavorthId.nameTaken", { host: checked().hostname })}
                    </p>
                  )}
                </Show>
                <Show when={nameError()}>
                  {(message) => (
                    <div class="callout danger" role="alert">
                      <ZavorthIdErrorMessage error={message()} />
                    </div>
                  )}
                </Show>
                <zavorth-modal-actions class="exec-approval-actions">
                  <button type="button" class="btn" onClick={() => finish(false)}>
                    {t("common.cancel")}
                  </button>
                  <button
                    type="button"
                    class="btn primary"
                    disabled={
                      preparing() ||
                      !nameRequest().enrollmentCode ||
                      !nameRequest().name ||
                      check()?.available === false
                    }
                    onClick={() => void prepare()}
                  >
                    {t("zavorthId.continue")}
                  </button>
                </zavorth-modal-actions>
              </Match>
              <Match when={stepOfKind(step(), "ownerKey")}>
                {(ownerKey) => (
                  <>
                    <div class="secret-reveal__body zavorth-id-owner-key">
                      <p>
                        <strong>{t("zavorthId.ownerKeyTitle")}</strong>
                      </p>
                      <p>{t("zavorthId.ownerKeyBody")}</p>
                    </div>
                    <zavorth-modal-actions class="exec-approval-actions">
                      <button type="button" class="btn" onClick={() => finish(false)}>
                        {t("common.cancel")}
                      </button>
                      <button
                        type="button"
                        class="btn primary"
                        autofocus
                        onClick={() => void createKit(ownerKey().preparation)}
                      >
                        {t("zavorthId.createOwnerKey")}
                      </button>
                    </zavorth-modal-actions>
                  </>
                )}
              </Match>
              <Match when={stepOfKind(step(), "kit")}>
                {(kitStep) => (
                  <RecoveryKitForm
                    details={kitStep().details}
                    accountEmail={params.signedIn?.email}
                    saved={saved()}
                    onContinue={() => void link(kitStep().preparation)}
                  >
                    <div class="secret-reveal__body">
                      <p>
                        <strong>{t("zavorthId.kitTitle")}</strong>
                      </p>
                      <p>{t("zavorthId.kitBody")}</p>
                    </div>
                    <RecoveryKitPanel
                      details={kitStep().details}
                      saved={saved()}
                      onSaved={setSaved}
                    />
                    <zavorth-modal-actions class="exec-approval-actions">
                      <button type="button" class="btn" onClick={() => finish(false)}>
                        {t("common.cancel")}
                      </button>
                      <button type="submit" class="btn primary" disabled={!saved()}>
                        {t("zavorthId.continue")}
                      </button>
                    </zavorth-modal-actions>
                  </RecoveryKitForm>
                )}
              </Match>
              <Match when={stepOfKind(step(), "linking")}>
                {(linking) => (
                  <div class="secret-reveal__body" role="status">
                    <p class="zavorth-id-linking__title">
                      {t("zavorthId.linkingTitle", {
                        name: zavorthNameFromHostname(linking().hostname),
                      })}
                    </p>
                    <div class="list zavorth-id-steps" role="list">
                      <For each={LINK_STEPS}>
                        {(id) => {
                          const current = () => linkStates()[id];
                          return (
                            <div
                              role="listitem"
                              class={`row zavorth-id-steps__item is-${current().state}`}
                            >
                              <span class={stepChip(current().state)} aria-hidden="true">
                                {stepMark(current().state)}
                              </span>
                              <div>
                                {t(`zavorthId.step_${id}`, {
                                  name: zavorthNameFromHostname(linking().hostname),
                                  host: linking().hostname,
                                })}
                                <Show when={stepMessage(current())}>
                                  <div class="muted">{stepMessage(current())}</div>
                                </Show>
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                )}
              </Match>
              <Match when={stepOfKind(step(), "done")}>
                {(done) => (
                  <>
                    <div class="secret-reveal__body">
                      <p>{t("zavorthId.doneBody", { host: done().hostname })}</p>
                      <Show when={linkStates().relay.state === "warning"}>
                        <p>{t("zavorthId.stepRelayOffline")}</p>
                      </Show>
                      <Show when={done().publication?.state !== "published"}>
                        <ZavorthIdErrorMessage error={publicationError(done().publication)} />
                      </Show>
                    </div>
                    <zavorth-modal-actions class="exec-approval-actions">
                      <button
                        type="button"
                        class="btn primary"
                        autofocus
                        onClick={() => finish(true)}
                      >
                        {t("zavorthId.done")}
                      </button>
                    </zavorth-modal-actions>
                  </>
                )}
              </Match>
              <Match when={stepOfKind(step(), "error")}>
                {(failed) => (
                  <>
                    <div class="callout danger" role="alert">
                      <ZavorthIdErrorMessage error={failed().message} />
                    </div>
                    <zavorth-modal-actions class="exec-approval-actions">
                      <button type="button" class="btn" autofocus onClick={() => finish(false)}>
                        {t("common.close")}
                      </button>
                    </zavorth-modal-actions>
                  </>
                )}
              </Match>
            </Switch>
          </div>
        </zavorth-modal-dialog>
      );
    });
  }).finally(() => ceremony.discard());
}
